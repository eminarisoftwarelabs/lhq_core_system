"""Service-level tests for Feature 2: sessions up front and rebalance,
clashes (tutor and student), logging, progress, changes, free time,
hours and reminders."""

from datetime import date, time, timedelta
from decimal import Decimal
from io import StringIO
from unittest import mock

from django.core.exceptions import PermissionDenied, ValidationError
from django.test import TestCase

from django.core.management import call_command
from django.db import IntegrityError, transaction

from academics.models import (
    Session,
    SessionAction,
    SessionChangeRequest,
    SessionChangeStatus,
    SessionStatus,
    StudentSubjectStatus,
    TimetableSlot,
)
from academics.scheduling import (
    availability,
    changes,
    clashes,
    hours,
    messages,
    progress,
    rebalance,
    reminders,
    session_log,
    state,
    student_subjects,
    times,
)
from accounts.models import Role
from core.models import Notification

from .scheduling_helpers import (
    MONDAY,
    THURSDAY,
    TUESDAY,
    WEDNESDAY,
    at,
    book,
    slot,
    student,
    subject_with_topics,
    tutor,
    user,
)


def held(session, actor, topic_ids=None):
    return session_log.log_session(session, actor, True, topic_ids=topic_ids or [])


def counting(ss, moment):
    return sum(1 for s in ss.sessions.all() if state.counts_towards_plan(s, moment))


def rebalance_all_quietly():
    call_command('rebalance_sessions', stdout=StringIO())


class UpFrontTests(TestCase):
    """All sessions exist from the moment the student subject is created;
    `rebalance` keeps the counting ones equal to planned_sessions."""

    def setUp(self):
        self.admin = user(Role.ADMIN)
        self.tutor = tutor()

    def test_24_planned_with_two_weekly_slots_creates_exactly_24_and_ends_on_the_24th(self):
        with at(MONDAY, time(9)):
            ss = book(self.admin, self.tutor, [slot(0, '16:00', '17:00'), slot(3, '15:00', '16:00')], planned=24)
            p = progress.progress(ss)
        rows = list(ss.sessions.order_by('date', 'start_time'))
        self.assertEqual(len(rows), 24)
        # Mon 16 Nov first, then Mondays and Thursdays: the 24th is Thu 4 Feb.
        self.assertEqual((rows[0].date, rows[-1].date), (MONDAY, date(2027, 2, 4)))
        self.assertEqual([r.date.weekday() for r in rows[:4]], [0, 3, 0, 3])
        self.assertTrue(all(r.status == SessionStatus.SCHEDULED and r.slot_id for r in rows))
        self.assertEqual(p['expected_end_date'], rows[-1].date)

    def test_rebalance_is_idempotent(self):
        with at(WEDNESDAY):
            ss = book(self.admin, self.tutor, planned=3)
            self.assertEqual(rebalance.rebalance(ss), [])
            self.assertEqual(rebalance.rebalance(ss), [])
        self.assertEqual(ss.sessions.count(), 3)

    def test_starts_from_the_start_date_when_it_is_later(self):
        with at(WEDNESDAY):
            ss = book(self.admin, self.tutor, start=date(2026, 12, 1), planned=2)
        self.assertEqual(list(ss.sessions.values_list('date', flat=True)), [date(2026, 12, 7), date(2026, 12, 14)])

    def test_never_creates_sessions_in_the_past(self):
        with at(MONDAY, time(16, 30)):  # Monday's 16:00 has already started
            ss = book(self.admin, self.tutor, planned=2)
        self.assertEqual(ss.sessions.first().date, date(2026, 11, 23))

    def test_not_held_adds_one_at_the_end_and_correcting_to_held_removes_it(self):
        with at(MONDAY, time(9)):
            ss = book(self.admin, self.tutor, planned=3)  # 16, 23, 30 Nov
        first = ss.sessions.first()
        with at(MONDAY, time(17, 30)):
            session_log.log_session(first, self.tutor.user, False, reason='Student was ill')
            self.assertEqual(ss.sessions.count(), 4)
            self.assertEqual(ss.sessions.last().date, date(2026, 12, 7))
            self.assertEqual(counting(ss, times.now()), 3)
            session_log.log_session(first, self.admin, True, admin_note='Actually happened, tutor mis-clicked')
        self.assertEqual(list(ss.sessions.values_list('date', flat=True)), [MONDAY, date(2026, 11, 23), date(2026, 11, 30)])

    def test_a_missed_log_gets_a_replacement_from_the_daily_command(self):
        with at(MONDAY, time(9)):
            ss = book(self.admin, self.tutor, planned=2)  # 16, 23 Nov
        with at(TUESDAY, time(16, 59)):
            rebalance_all_quietly()  # still inside the log window
        self.assertEqual(ss.sessions.count(), 2)
        with at(TUESDAY, time(17, 1)):
            rebalance_all_quietly()
            rebalance_all_quietly()
        self.assertEqual(list(ss.sessions.values_list('date', flat=True)), [MONDAY, date(2026, 11, 23), date(2026, 11, 30)])

    def test_admin_logging_a_missed_session_as_held_removes_the_replacement(self):
        with at(MONDAY, time(9)):
            ss = book(self.admin, self.tutor, planned=2)  # 16, 23 Nov
        missed = ss.sessions.get(date=MONDAY)
        with at(TUESDAY, time(18)):
            rebalance_all_quietly()
        self.assertEqual(ss.sessions.count(), 3)  # replacement on 30 Nov
        with at(WEDNESDAY):
            session_log.log_session(missed, self.admin, True, admin_note='Tutor showed the attendance sheet')
        self.assertEqual(list(ss.sessions.values_list('date', flat=True)), [MONDAY, date(2026, 11, 23)])
        event = missed.events.get()
        self.assertEqual((event.action, event.from_status, event.to_status, event.actor), (
            SessionAction.LOG, SessionStatus.SCHEDULED, SessionStatus.HELD, self.admin))
        self.assertEqual(event.note, 'Tutor showed the attendance sheet')
        self.assertEqual(hours.tutor_hours(self.tutor, date(2026, 11, 1))['sessions_held'], 1)

    def test_a_late_correction_with_nothing_left_to_remove_still_saves(self):
        with at(MONDAY, time(9)):
            ss = book(self.admin, self.tutor, planned=2)  # 16, 23 Nov
        missed = ss.sessions.get(date=MONDAY)
        with at(TUESDAY, time(18)):
            rebalance_all_quietly()  # replacement on 30 Nov
        with at(date(2026, 11, 30), time(18)):
            for s in ss.sessions.exclude(pk=missed.pk):
                session_log.log_session(s, self.admin, True, admin_note='Held')
        with at(date(2026, 12, 2)):
            session_log.log_session(missed, self.admin, True, admin_note='Held after all')
        self.assertEqual(ss.sessions.count(), 3)
        self.assertEqual(ss.sessions.filter(status=SessionStatus.HELD).count(), 3)

    def test_cancel_adds_one_at_the_end(self):
        with at(WEDNESDAY):
            ss = book(self.admin, self.tutor, planned=3)  # 23, 30 Nov, 7 Dec
            changes.cancel_session(ss.sessions.first(), self.admin, 'Public holiday')
        rows = list(ss.sessions.values_list('date', 'status'))
        self.assertEqual(rows[0], (date(2026, 11, 23), SessionStatus.CANCELLED))
        self.assertEqual(rows[-1], (date(2026, 12, 14), SessionStatus.SCHEDULED))
        self.assertEqual(ss.sessions.filter(status=SessionStatus.SCHEDULED).count(), 3)

    def test_replacement_skips_a_date_where_the_tutor_or_student_is_now_busy(self):
        pupil = student()
        with at(WEDNESDAY):
            ss = book(self.admin, self.tutor, planned=2, the_student=pupil)  # 23, 30 Nov
            # Booked later: the tutor on Mon 7 Dec, the student on Mon 14 Dec.
            book(self.admin, self.tutor, planned=1, start=date(2026, 12, 7))
            book(self.admin, tutor('Ms Phiri'), planned=1, start=date(2026, 12, 14), the_student=pupil)
            changes.cancel_session(ss.sessions.first(), self.admin, 'Holiday')
        self.assertEqual(ss.sessions.last().date, date(2026, 12, 21))

    def test_slot_change_rebuilds_the_pattern_but_keeps_logged_and_moved_sessions(self):
        with at(MONDAY, time(9)):
            ss = book(self.admin, self.tutor, planned=5)  # Mondays 16 Nov to 14 Dec
        rows = list(ss.sessions.all())
        with at(MONDAY, time(17, 30)):
            held(rows[0], self.tutor.user)
            changes.move_session(rows[2], self.admin, date(2026, 12, 1), '10:00', '11:00', 'School trip')
        the_slot = ss.slots.get()
        with at(TUESDAY):
            student_subjects.update_slot(the_slot, self.admin, {'weekday': 2, 'start_time': '10:00', 'end_time': '11:00'})
            self.assertEqual(counting(ss, times.now()), 5)
        after = list(ss.sessions.order_by('date', 'start_time'))
        self.assertEqual(len(after), 5)
        self.assertEqual((after[0].date, after[0].status), (MONDAY, SessionStatus.HELD))  # logged: kept
        moved = Session.objects.get(pk=rows[2].pk)
        self.assertEqual((moved.date, moved.slot_id), (date(2026, 12, 1), None))  # moved one-off: kept
        pattern = [s for s in after if s.slot_id and s.status == SessionStatus.SCHEDULED]
        self.assertEqual([s.date for s in pattern], [date(2026, 11, 18), date(2026, 11, 25), date(2026, 12, 2)])
        self.assertTrue(all(s.start_time == time(10) for s in pattern))

    def test_adding_a_slot_spreads_the_plan_over_both_days(self):
        with at(WEDNESDAY):
            ss = book(self.admin, self.tutor, planned=4)  # 4 Mondays from 23 Nov
            student_subjects.add_slot(ss, self.admin, slot(3, '16:00', '17:00'))
        self.assertEqual(
            list(ss.sessions.values_list('date', flat=True)),
            [THURSDAY, date(2026, 11, 23), date(2026, 11, 26), date(2026, 11, 30)],
        )

    def test_removing_a_slot_lays_the_rest_out_again(self):
        with at(WEDNESDAY):
            ss = book(self.admin, self.tutor, [slot(0, '16:00', '17:00'), slot(3, '16:00', '17:00')], planned=4)
            thursday = ss.slots.get(weekday=3)
            student_subjects.delete_slot(thursday, self.admin)
        self.assertEqual(
            list(ss.sessions.values_list('date', flat=True)),
            [date(2026, 11, 23), date(2026, 11, 30), date(2026, 12, 7), date(2026, 12, 14)],
        )

    def test_a_cancelled_day_is_not_refilled_by_a_slot_change(self):
        with at(WEDNESDAY):
            ss = book(self.admin, self.tutor, planned=2)  # 23, 30 Nov
            changes.cancel_session(ss.sessions.get(date=date(2026, 11, 30)), self.admin, 'Public holiday')
            student_subjects.update_slot(ss.slots.get(), self.admin, {'start_time': '17:00', 'end_time': '18:00'})
        live = list(ss.sessions.exclude(status=SessionStatus.CANCELLED).values_list('date', 'start_time'))
        self.assertEqual(live, [(date(2026, 11, 23), time(17)), (date(2026, 12, 7), time(17))])

    def test_add_sessions_adds_at_the_end(self):
        with at(WEDNESDAY):
            ss = book(self.admin, self.tutor, planned=2)  # 23, 30 Nov
            student_subjects.add_sessions(ss, 2, self.admin)
        ss.refresh_from_db()
        self.assertEqual(ss.planned_sessions, 4)
        self.assertEqual(ss.sessions.last().date, date(2026, 12, 14))
        self.assertEqual(ss.sessions.count(), 4)

    def test_confirm_end_removes_later_sessions_adds_none_past_it_and_ends_after_the_date(self):
        with at(WEDNESDAY):
            ss = book(self.admin, self.tutor, planned=10)
            student_subjects.confirm_end(ss, date(2026, 11, 30), self.admin)
            # A cancel would normally add one at the end; not past the end.
            changes.cancel_session(ss.sessions.first(), self.admin, 'Holiday')
        self.assertEqual(list(ss.sessions.values_list('date', flat=True)), [date(2026, 11, 23), date(2026, 11, 30)])
        with at(date(2026, 12, 1)):
            rebalance_all_quietly()
        ss.refresh_from_db()
        self.assertEqual(ss.status, StudentSubjectStatus.ENDED)

    def test_lowering_planned_trims_from_the_end(self):
        with at(WEDNESDAY):
            ss = book(self.admin, self.tutor, planned=4)
            student_subjects.update_student_subject(ss, self.admin, {'planned_sessions': 2})
        self.assertEqual(list(ss.sessions.values_list('date', flat=True)), [date(2026, 11, 23), date(2026, 11, 30)])

    def test_a_cancelled_session_does_not_block_a_new_one_at_the_same_time(self):
        with at(WEDNESDAY):
            ss = book(self.admin, self.tutor, planned=2)
            target = ss.sessions.first()
            changes.cancel_session(target, self.admin, 'Room flooded')
            # Rescheduling back into the cancelled slot's time is allowed.
            other = ss.sessions.get(date=date(2026, 11, 30))
            changes.move_session(other, self.admin, target.date, '16:00', '17:00', 'Room fixed after all')
        self.assertEqual(ss.sessions.filter(date=target.date).count(), 2)
        # The constraint itself still refuses two live sessions at one time.
        with self.assertRaises(IntegrityError), transaction.atomic():
            Session.objects.create(student_subject=ss, date=target.date, start_time=time(16), end_time=time(17))


class StudentSubjectRulesTests(TestCase):
    def setUp(self):
        self.admin = user(Role.ADMIN)
        self.tutor = tutor()

    def test_topics_default_to_all_of_the_subject(self):
        with at(WEDNESDAY):
            ss = book(self.admin, self.tutor)
        self.assertEqual(ss.topics.count(), 4)

    def test_tutor_must_teach_the_subject(self):
        other = tutor('Ms Phiri')
        subject = subject_with_topics(teachers=[other])
        with at(WEDNESDAY), self.assertRaises(ValidationError) as ctx:
            student_subjects.create_student_subject(
                self.admin, student=student(), subject=subject, tutor=self.tutor, planned_sessions=5, start_date=MONDAY
            )
        self.assertIn('does not teach', str(ctx.exception))

    def test_one_active_per_student_and_subject(self):
        pupil = student()
        subject = subject_with_topics(teachers=[self.tutor])
        with at(WEDNESDAY):
            book(self.admin, self.tutor, the_student=pupil, the_subject=subject)
            with self.assertRaises(ValidationError):
                book(self.admin, self.tutor, [slot(1, '09:00', '10:00')], the_student=pupil, the_subject=subject)

    def test_own_slots_may_not_overlap(self):
        with at(WEDNESDAY), self.assertRaises(ValidationError):
            book(self.admin, self.tutor, [slot(0, '16:00', '17:00'), slot(0, '16:30', '17:30')])

    def test_only_staff(self):
        with at(WEDNESDAY), self.assertRaises(PermissionDenied):
            book(self.tutor.user, self.tutor)

    def test_tutor_cannot_change_once_sessions_are_logged(self):
        with at(MONDAY, time(9)):
            ss = book(self.admin, self.tutor)
        with at(MONDAY, time(17, 30)):
            held(ss.sessions.first(), self.tutor.user)
        other = tutor('Ms Phiri')
        student_subjects.TutorSubject.objects.create(tutor=other, subject=ss.subject)
        with self.assertRaises(ValidationError) as ctx:
            student_subjects.update_student_subject(ss, self.admin, {'tutor': other})
        self.assertIn('create a new one', str(ctx.exception))

    def test_planned_cannot_go_below_held(self):
        with at(MONDAY, time(9)):
            ss = book(self.admin, self.tutor)
        with at(MONDAY, time(17, 30)):
            held(ss.sessions.first(), self.tutor.user)
            with self.assertRaises(ValidationError):
                student_subjects.update_student_subject(ss, self.admin, {'planned_sessions': 0})

    def test_cancelling_removes_future_sessions_only(self):
        with at(MONDAY, time(9)):
            ss = book(self.admin, self.tutor, planned=4)
        with at(MONDAY, time(17, 30)):
            held(ss.sessions.first(), self.tutor.user)
            student_subjects.update_student_subject(ss, self.admin, {'status': 'CANCELLED'})
        self.assertEqual([s.status for s in ss.sessions.all()], [SessionStatus.HELD])


class ClashTests(TestCase):
    def setUp(self):
        self.admin = user(Role.ADMIN)
        self.tutor = tutor('Mr Banda')
        self.physics = subject_with_topics('Physics', teachers=[self.tutor])
        with at(WEDNESDAY):
            self.first = book(self.admin, self.tutor, [slot(0, '16:00', '17:00')], the_subject=self.physics)

    def warnings_for(self, day, start, end, the_tutor=None, the_student=None):
        with at(WEDNESDAY):
            return clashes.session_warnings(
                the_tutor or self.tutor, the_student or student(), day, time.fromisoformat(start), time.fromisoformat(end)
            )

    def test_overlapping_weekly_slot_is_flagged_once_in_plain_words(self):
        with at(WEDNESDAY), self.assertRaises(clashes.BookingConflict) as ctx:
            book(self.admin, self.tutor, [slot(0, '16:30', '17:30')])
        self.assertEqual(len(ctx.exception.warnings), 1)
        warning = ctx.exception.warnings[0]
        self.assertEqual(warning.code, clashes.CLASH)
        # The first booking's ten Mondays: one warning naming the first.
        self.assertEqual(
            warning.message,
            'Mr Banda already teaches IGCSE Physics (' + self.first.student.full_name + ') '
            'on Monday 23 November 16:00 to 17:00 and on 9 more dates.',
        )
        self.assertEqual(len(warning.items), 10)

    def test_a_refused_booking_leaves_nothing_behind(self):
        before = Session.objects.count()
        with at(WEDNESDAY), self.assertRaises(clashes.BookingConflict):
            book(self.admin, self.tutor, [slot(0, '16:30', '17:30')])
        self.assertEqual(Session.objects.count(), before)
        self.assertEqual(self.first.student.student_subjects.count(), 1)

    def test_touching_edges_are_not_a_clash(self):
        with at(WEDNESDAY):
            book(self.admin, self.tutor, [slot(0, '17:00', '18:00')])

    def test_admin_can_override(self):
        with at(WEDNESDAY):
            ss = book(self.admin, self.tutor, [slot(0, '16:00', '17:00')], allow_clash=True)
        self.assertEqual(ss.sessions.count(), 10)

    def test_another_tutor_at_the_same_time_is_fine(self):
        with at(WEDNESDAY):
            book(self.admin, tutor('Ms Phiri'), [slot(0, '16:00', '17:00')])

    def test_outside_working_hours_is_a_warning(self):
        evening = tutor('Ms Evening', hours=((0, '14:00', '18:00'),))
        with at(WEDNESDAY), self.assertRaises(clashes.BookingConflict) as ctx:
            book(self.admin, evening, [slot(0, '17:30', '18:30')])
        self.assertEqual([w.code for w in ctx.exception.warnings], [clashes.OUTSIDE_WORKING_HOURS])
        with at(WEDNESDAY), self.assertRaises(clashes.BookingConflict) as ctx:
            book(self.admin, evening, [slot(2, '15:00', '16:00')])
        self.assertIn('has no working hours on Wednesday', ctx.exception.message)

    def test_dated_clash_with_a_session(self):
        found = self.warnings_for(date(2026, 11, 23), '16:30', '17:30')
        self.assertEqual([w.code for w in found], [clashes.CLASH])
        self.assertEqual(found[0].items[0].session.date, date(2026, 11, 23))

    def test_only_real_sessions_clash_not_the_weekly_slot_beyond_them(self):
        # The first booking's ten sessions end on Mon 25 Jan.
        self.assertEqual(self.warnings_for(date(2027, 3, 1), '16:00', '17:00'), [])

    def test_cancelled_session_frees_that_day(self):
        with at(WEDNESDAY):
            target = self.first.sessions.first()
            changes.cancel_session(target, self.admin, 'Holiday')
        self.assertEqual(self.warnings_for(target.date, '16:00', '17:00'), [])

    def test_ended_student_subject_frees_the_time_after_its_last_date(self):
        with at(WEDNESDAY):
            student_subjects.confirm_end(self.first, date(2026, 11, 23), self.admin)
        self.assertEqual(self.warnings_for(date(2026, 11, 30), '16:00', '17:00'), [])
        self.assertEqual(len(self.warnings_for(date(2026, 11, 23), '16:00', '17:00')), 1)
        with at(WEDNESDAY):
            book(self.admin, self.tutor, [slot(0, '16:00', '17:00')], start=date(2026, 11, 30))


class StudentClashTests(TestCase):
    """A student cannot be booked into two lessons at once without a
    warning, whoever teaches them."""

    def setUp(self):
        self.admin = user(Role.ADMIN)
        self.phiri = tutor('Mrs Phiri')
        self.banda = tutor('Mr Banda')
        self.thoko = student('Thoko')
        maths = subject_with_topics('Mathematics', teachers=[self.phiri])
        with at(WEDNESDAY):
            self.maths = book(self.admin, self.phiri, [slot(0, '16:00', '17:00')], planned=2, the_student=self.thoko, the_subject=maths)

    def test_booking_the_student_with_another_tutor_at_an_overlapping_time_warns(self):
        with at(WEDNESDAY), self.assertRaises(clashes.BookingConflict) as ctx:
            book(self.admin, self.banda, [slot(0, '16:30', '17:30')], the_student=self.thoko)
        self.assertEqual([w.code for w in ctx.exception.warnings], [clashes.STUDENT_CLASH])
        self.assertEqual(
            ctx.exception.warnings[0].message,
            'Thoko already has IGCSE Mathematics with Mrs Phiri on Monday 23 November 16:00 to 17:00 and on 1 more date.',
        )

    def test_staff_can_override(self):
        with at(WEDNESDAY):
            ss = book(self.admin, self.banda, [slot(0, '16:30', '17:30')], the_student=self.thoko, allow_clash=True)
        self.assertEqual(ss.sessions.count(), 10)

    def test_another_student_at_that_time_is_fine_and_touching_edges_are_not_a_clash(self):
        with at(WEDNESDAY):
            book(self.admin, self.banda, [slot(0, '16:00', '17:00')])
            book(self.admin, self.banda, [slot(0, '17:00', '18:00')], the_student=self.thoko)

    def test_staff_move_into_a_student_clash_warns(self):
        with at(WEDNESDAY):
            physics = book(self.admin, self.banda, [slot(1, '10:00', '11:00')], planned=1, the_student=self.thoko)
            target = physics.sessions.get()
            with self.assertRaises(clashes.BookingConflict) as ctx:
                changes.move_session(target, self.admin, date(2026, 11, 23), '16:00', '17:00', 'Swap')
            self.assertEqual(ctx.exception.warnings[0].code, clashes.STUDENT_CLASH)
            changes.move_session(target, self.admin, date(2026, 11, 23), '16:00', '17:00', 'Swap', allow_clash=True)

    def test_tutor_move_request_into_a_student_clash_is_refused(self):
        with at(WEDNESDAY):
            physics = book(self.admin, self.banda, [slot(1, '10:00', '11:00')], planned=1, the_student=self.thoko)
            with self.assertRaises(clashes.BookingConflict) as ctx:
                changes.request_session_change(
                    physics.sessions.get(), self.banda.user, 'MOVE', 'Exam', date(2026, 11, 23), '16:30', '17:30'
                )
        self.assertEqual(ctx.exception.warnings[0].code, clashes.STUDENT_CLASH)
        self.assertFalse(SessionChangeRequest.objects.exists())

    def test_one_session_that_is_both_the_tutors_and_the_students_is_reported_once(self):
        found = clashes.session_warnings(self.phiri, self.thoko, date(2026, 11, 23), time(16), time(17))
        self.assertEqual([w.code for w in found], [clashes.CLASH])


class LoggingTests(TestCase):
    """Done when: a tutor can log their own session within 24 hours of its
    end, cannot log another tutor's, cannot log before it starts, and is
    refused after 24 hours; admin can log it with a note."""

    def setUp(self):
        self.admin = user(Role.ADMIN)
        self.tutor = tutor()
        with at(MONDAY, time(9)):
            self.ss = book(self.admin, self.tutor)
        self.session = self.ss.sessions.first()  # Monday 16:00-17:00

    def test_tutor_logs_own_session_within_the_window(self):
        with at(TUESDAY, time(16, 59)):
            session_log.log_session(self.session, self.tutor.user, True, topic_ids=[self.ss.topics.first().pk])
        self.session.refresh_from_db()
        self.assertEqual(self.session.status, SessionStatus.HELD)
        self.assertEqual(self.session.topics_covered.count(), 1)
        event = self.session.events.get()
        self.assertEqual((event.action, event.from_status, event.to_status), (SessionAction.LOG, 'SCHEDULED', 'HELD'))

    def test_tutor_may_log_once_it_has_started(self):
        with at(MONDAY, time(16, 0)):
            held(self.session, self.tutor.user)

    def test_tutor_cannot_log_before_it_starts(self):
        with at(MONDAY, time(15, 59)), self.assertRaises(ValidationError) as ctx:
            held(self.session, self.tutor.user)
        self.assertIn(session_log.NOT_STARTED, str(ctx.exception))

    def test_tutor_refused_after_24_hours(self):
        with at(TUESDAY, time(17, 1)), self.assertRaises(ValidationError) as ctx:
            held(self.session, self.tutor.user)
        self.assertIn('The logging window closed 24 hours after the session. Ask admin to log it.', str(ctx.exception))

    def test_tutor_cannot_log_another_tutors_session(self):
        other = tutor('Ms Phiri')
        with at(MONDAY, time(17, 30)), self.assertRaises(PermissionDenied):
            held(self.session, other.user)

    def test_admin_logs_after_the_window_with_a_note(self):
        with at(date(2026, 11, 25)):
            with self.assertRaises(ValidationError) as ctx:
                held(self.session, self.admin)
            self.assertIn('admin_note', ctx.exception.message_dict)
            session_log.log_session(self.session, self.admin, True, admin_note='Confirmed with parent')
        self.session.refresh_from_db()
        self.assertEqual((self.session.status, self.session.admin_note), (SessionStatus.HELD, 'Confirmed with parent'))

    def test_admin_correction_is_recorded(self):
        with at(MONDAY, time(17, 30)):
            held(self.session, self.tutor.user)
            session_log.log_session(self.session, self.admin, False, reason='No show', admin_note='Parent says no')
        actions = list(self.session.events.values_list('action', 'from_status', 'to_status'))
        self.assertEqual(actions, [('LOG', 'SCHEDULED', 'HELD'), ('CORRECT', 'HELD', 'NOT_HELD')])

    def test_tutor_cannot_relog(self):
        with at(MONDAY, time(17, 30)):
            held(self.session, self.tutor.user)
            with self.assertRaises(ValidationError) as ctx:
                session_log.log_session(self.session, self.tutor.user, False, reason='oops')
        self.assertIn(session_log.ALREADY_LOGGED, str(ctx.exception))

    def test_not_held_needs_a_reason(self):
        with at(MONDAY, time(17, 30)), self.assertRaises(ValidationError) as ctx:
            session_log.log_session(self.session, self.tutor.user, False)
        self.assertIn('reason', ctx.exception.message_dict)

    def test_topics_must_be_the_students(self):
        stranger = subject_with_topics().topics.first()
        with at(MONDAY, time(17, 30)), self.assertRaises(ValidationError):
            held(self.session, self.tutor.user, [stranger.pk])

    def test_the_session_row_is_locked(self):
        with at(MONDAY, time(17, 30)), mock.patch.object(
            Session.objects, 'select_for_update', wraps=Session.objects.select_for_update
        ) as lock:
            held(self.session, self.tutor.user)
        lock.assert_called()

    def test_plan_topics_tutor_or_staff_only_while_scheduled(self):
        topic = self.ss.topics.first()
        session_log.set_plan(self.session, self.tutor.user, [topic.pk])
        self.assertEqual(list(self.session.planned_topics.all()), [topic])
        with self.assertRaises(PermissionDenied):
            session_log.set_plan(self.session, tutor('Ms Phiri').user, [])
        with at(MONDAY, time(17, 30)):
            held(self.session, self.tutor.user)
        with self.assertRaises(ValidationError):
            session_log.set_plan(self.session, self.admin, [])


class ProgressTests(TestCase):
    """Done when: sessions remaining, topics covered and the expected end
    date update after each log, and a Not held pushes the end date back."""

    def setUp(self):
        self.admin = user(Role.ADMIN)
        self.tutor = tutor()
        with at(MONDAY, time(9)):
            # Mondays and Thursdays, 4 planned: 16, 19, 23, 26 Nov.
            self.ss = book(self.admin, self.tutor, [slot(0, '16:00', '17:00'), slot(3, '16:00', '17:00')], planned=4)
        self.topics = list(self.ss.topics.all())

    def prog(self, day, clock=time(18)):
        with at(day, clock):
            return progress.progress(self.ss)

    def test_starting_point(self):
        p = self.prog(MONDAY, time(9))
        self.assertEqual((p['held'], p['remaining'], p['topics_covered'], p['topics_total']), (0, 4, 0, 4))
        self.assertEqual(p['expected_end_date'], date(2026, 11, 26))
        self.assertFalse(p['needs_end_confirmation'])

    def test_held_updates_remaining_topics_and_hours(self):
        with at(MONDAY, time(17, 30)):
            held(self.ss.sessions.first(), self.tutor.user, [self.topics[0].pk, self.topics[1].pk])
        p = self.prog(MONDAY)
        self.assertEqual((p['held'], p['remaining'], p['topics_covered'], p['held_hours']), (1, 3, 2, 1.0))
        self.assertEqual(p['expected_end_date'], date(2026, 11, 26))

    def test_not_held_pushes_the_end_date_back(self):
        with at(MONDAY, time(17, 30)):
            session_log.log_session(self.ss.sessions.first(), self.tutor.user, False, reason='Ill')
        p = self.prog(MONDAY)
        self.assertEqual((p['held'], p['remaining'], p['not_held']), (0, 4, 1))
        self.assertEqual(p['expected_end_date'], date(2026, 11, 30))

    def test_end_date_is_the_last_session_after_raising_the_plan(self):
        with at(MONDAY, time(9)):
            student_subjects.update_student_subject(self.ss, self.admin, {'planned_sessions': 20})
        self.ss.refresh_from_db()
        p = self.prog(MONDAY, time(9))
        # 20 sessions twice a week from Mon 16 Nov: the 20th is Thu 21 Jan.
        self.assertEqual(p['expected_end_date'], date(2027, 1, 21))
        self.assertEqual(self.ss.sessions.count(), 20)

    def test_a_moved_last_session_sets_the_end_date(self):
        with at(MONDAY, time(9)):
            last = self.ss.sessions.order_by('-date').first()  # Thu 26
            changes.move_session(last, self.admin, date(2026, 11, 27), '10:00', '11:00', 'Clash at school')
        p = self.prog(MONDAY, time(9))
        self.assertEqual(p['expected_end_date'], date(2026, 11, 27))

    def test_end_prompt_when_sessions_run_out(self):
        with at(date(2026, 11, 26), time(17, 30)):
            for session in self.ss.sessions.order_by('date'):
                session_log.log_session(session, self.admin, True, admin_note='bulk')
        p = self.prog(date(2026, 11, 26))
        self.assertEqual(p['remaining'], 0)
        self.assertTrue(p['needs_end_confirmation'])
        self.assertEqual(p['end_reason'], 'SESSIONS_USED')
        self.assertEqual(p['expected_end_date'], date(2026, 11, 26))

    def test_end_prompt_when_all_topics_are_covered(self):
        with at(MONDAY, time(17, 30)):
            held(self.ss.sessions.first(), self.tutor.user, [t.pk for t in self.topics])
        p = self.prog(MONDAY)
        self.assertTrue(p['needs_end_confirmation'])
        self.assertEqual(p['end_reason'], 'TOPICS_COVERED')

    def test_confirming_clears_the_prompt_and_frees_the_time_after(self):
        with at(MONDAY, time(17, 30)):
            held(self.ss.sessions.first(), self.tutor.user, [t.pk for t in self.topics])
            student_subjects.confirm_end(self.ss, MONDAY, self.admin)
        self.ss.refresh_from_db()
        self.assertEqual(self.ss.status, StudentSubjectStatus.ACTIVE)  # until Monday is over
        p = self.prog(MONDAY)
        self.assertFalse(p['needs_end_confirmation'])
        self.assertEqual(p['expected_end_date'], MONDAY)
        self.assertEqual(list(self.ss.sessions.values_list('status', flat=True)), [SessionStatus.HELD])
        with at(MONDAY, time(18)):
            free = availability.free_slots(self.tutor, date(2026, 11, 23))
        self.assertEqual(free[0]['free'], [{'start_time': '08:00', 'end_time': '20:00'}])

    def test_confirm_end_cannot_be_before_a_held_session(self):
        with at(MONDAY, time(17, 30)):
            held(self.ss.sessions.first(), self.tutor.user)
            with self.assertRaises(ValidationError):
                student_subjects.confirm_end(self.ss, date(2026, 11, 15), self.admin)

    def test_add_sessions_reopens(self):
        with at(MONDAY, time(17, 30)):
            student_subjects.confirm_end(self.ss, MONDAY, self.admin)
            student_subjects.add_sessions(self.ss, 2, self.admin)
        self.ss.refresh_from_db()
        self.assertEqual((self.ss.planned_sessions, self.ss.confirmed_end_date), (6, None))
        self.assertEqual(self.ss.sessions.filter(status=SessionStatus.SCHEDULED).count(), 6)
        self.assertEqual(self.ss.sessions.count(), 6)


class ChangeTests(TestCase):
    """Done when: a tutor's move request changes nothing until approved;
    after approval the session shows at its new time, and a clashing move
    is flagged."""

    def setUp(self):
        self.admin = user(Role.ADMIN)
        self.tutor = tutor()
        with at(WEDNESDAY):
            self.ss = book(self.admin, self.tutor, planned=3)
        self.session = self.ss.sessions.first()  # Mon 23 Nov 16:00

    def request_move(self, day=date(2026, 11, 24), start='10:00', end='11:00'):
        return changes.request_session_change(
            self.session, self.tutor.user, 'MOVE', 'Exam at school', day, start, end
        )

    def test_request_changes_nothing_until_approved(self):
        with at(WEDNESDAY):
            change = self.request_move()
        self.session.refresh_from_db()
        self.assertEqual((self.session.status, self.session.date), (SessionStatus.SCHEDULED, date(2026, 11, 23)))
        self.assertEqual(change.status, SessionChangeStatus.PENDING)
        note = Notification.objects.get(recipient=self.admin)
        self.assertEqual(note.link, f'/timetable/requests/{change.pk}')
        self.assertRegex(note.message, r"^Mr Banda asked to move Student \d+'s IGCSE Subject \d+ on Mon 23 Nov\. Tap to review\.$")

        with at(WEDNESDAY):
            changes.approve_session_change(change, self.admin)
        self.session.refresh_from_db()
        self.assertEqual(
            (self.session.status, self.session.date, self.session.start_time, self.session.slot_id),
            (SessionStatus.SCHEDULED, date(2026, 11, 24), time(10), None),
        )
        change.refresh_from_db()
        self.assertEqual(change.status, SessionChangeStatus.APPROVED)
        approved = Notification.objects.filter(recipient=self.tutor.user).latest('id')
        self.assertEqual(approved.link, f'/timetable/requests/{change.pk}')
        # The date asked about, not the new one.
        self.assertRegex(approved.message, r"^Your request to move .+ on Mon 23 Nov was approved\.$")
        # Same row, no copy: still exactly 3 sessions.
        self.assertEqual(self.ss.sessions.count(), 3)

    def test_clashing_move_is_flagged_for_the_tutor(self):
        with at(WEDNESDAY):
            book(self.admin, self.tutor, [slot(1, '10:00', '11:00')])
            with self.assertRaises(clashes.BookingConflict):
                self.request_move()

    def test_clash_at_approval_is_flagged_and_admin_can_override(self):
        with at(WEDNESDAY):
            change = self.request_move()
            book(self.admin, self.tutor, [slot(1, '10:30', '11:30')])
            with self.assertRaises(clashes.BookingConflict):
                changes.approve_session_change(change, self.admin)
            change.refresh_from_db()
            self.assertEqual(change.status, SessionChangeStatus.PENDING)
            changes.approve_session_change(change, self.admin, allow_clash=True)
        change.refresh_from_db()
        self.assertEqual(change.status, SessionChangeStatus.APPROVED)

    def test_rejection_keeps_the_session_and_sends_a_short_message(self):
        reason = 'We cannot find a room that day. ' * 20
        with at(WEDNESDAY):
            change = self.request_move()
            changes.reject_session_change(change, self.admin, reason)
        change.refresh_from_db()
        self.assertEqual((change.status, change.reject_reason), (SessionChangeStatus.REJECTED, reason.strip()))
        self.session.refresh_from_db()
        self.assertEqual(self.session.status, SessionStatus.SCHEDULED)
        note = Notification.objects.filter(recipient=self.tutor.user).latest('id')
        self.assertEqual(note.link, f'/timetable/requests/{change.pk}')
        self.assertRegex(note.message, r"^Your request to move .+ on Mon 23 Nov was not approved\. Tap to see why\.$")

    def test_approving_with_a_note_stores_it_logs_it_and_says_so(self):
        with at(WEDNESDAY):
            change = self.request_move()
            changes.approve_session_change(change, self.admin, note='  Give 48 hours notice.  ')
        change.refresh_from_db()
        self.assertEqual(change.approval_note, 'Give 48 hours notice.')
        self.assertEqual(
            self.session.events.get().note,
            'Moved from Mon 23 Nov 16:00 to 17:00 to Tue 24 Nov 10:00 to 11:00. Exam at school. '
            'Admin note: Give 48 hours notice.',
        )
        sent = Notification.objects.filter(recipient=self.tutor.user).get()
        self.assertRegex(
            sent.message,
            r"^Your request to move .+ on Mon 23 Nov was approved, with a note from admin\. Tap to read it\.$",
        )
        self.assertEqual(sent.link, f'/timetable/requests/{change.pk}')

    def test_approving_a_cancel_with_a_note_logs_it(self):
        with at(WEDNESDAY):
            change = changes.request_session_change(self.session, self.tutor.user, 'CANCEL', 'Family event.')
            changes.approve_session_change(change, self.admin, note='OK this once')
        self.assertEqual(self.session.events.get().note, 'Family event. Admin note: OK this once')

    def test_approving_without_a_note_is_as_before(self):
        with at(WEDNESDAY):
            change = changes.request_session_change(self.session, self.tutor.user, 'CANCEL', 'Family event')
            changes.approve_session_change(change, self.admin, note='  ')
        change.refresh_from_db()
        self.assertEqual(change.approval_note, '')
        self.assertEqual(self.session.events.get().note, 'Family event')
        self.assertTrue(Notification.objects.filter(recipient=self.tutor.user).get().message.endswith('was approved.'))

    def test_direct_move_and_cancel_link_to_the_session(self):
        with at(WEDNESDAY):
            changes.move_session(self.session, self.admin, date(2026, 11, 24), '10:00', '11:00', 'Room')
            changes.cancel_session(self.session, self.admin, 'Holiday')
        links = set(Notification.objects.filter(recipient=self.tutor.user).values_list('link', flat=True))
        self.assertEqual(links, {f'/timetable?session={self.session.pk}'})

    def test_one_pending_request_per_session(self):
        with at(WEDNESDAY):
            self.request_move()
            with self.assertRaises(ValidationError):
                changes.request_session_change(self.session, self.tutor.user, 'CANCEL', 'Ill')

    def test_only_own_future_sessions(self):
        with at(WEDNESDAY), self.assertRaises(PermissionDenied):
            changes.request_session_change(self.session, tutor('Ms Phiri').user, 'CANCEL', 'x')
        with at(date(2026, 11, 23), time(16, 30)), self.assertRaises(ValidationError):
            changes.request_session_change(self.session, self.tutor.user, 'CANCEL', 'Late notice')

    def test_cancel_request_then_approval_adds_one_at_the_end(self):
        with at(WEDNESDAY):
            change = changes.request_session_change(self.session, self.tutor.user, 'CANCEL', 'Family event')
            changes.approve_session_change(change, self.admin)
        self.session.refresh_from_db()
        self.assertEqual(self.session.status, SessionStatus.CANCELLED)
        self.assertEqual(self.ss.sessions.filter(status=SessionStatus.SCHEDULED).count(), 3)

    def test_withdraw(self):
        with at(WEDNESDAY):
            change = self.request_move()
            changes.withdraw_session_change(change, self.tutor.user)
        change.refresh_from_db()
        self.assertEqual(change.status, SessionChangeStatus.CANCELLED)

    def test_move_to_another_date_edits_the_same_row_and_records_history(self):
        with at(WEDNESDAY):
            moved, _ = changes.move_session(self.session, self.admin, date(2026, 11, 25), '09:00', '10:00', 'Room')
        self.assertEqual(moved.pk, self.session.pk)
        self.session.refresh_from_db()
        self.assertEqual((self.session.date, self.session.start_time, self.session.end_time), (date(2026, 11, 25), time(9), time(10)))
        self.assertIsNone(self.session.slot_id)
        event = self.session.events.get()
        self.assertEqual(event.action, SessionAction.MOVE)
        self.assertEqual(event.note, 'Moved from Mon 23 Nov 16:00 to 17:00 to Wed 25 Nov 09:00 to 10:00. Room')
        self.assertEqual(self.ss.sessions.count(), 3)
        self.assertEqual(
            Notification.objects.filter(recipient=self.tutor.user).latest('id').message,
            'Your Mon 23 Nov 16:00 to 17:00 session was moved to Wed 25 Nov 09:00 to 10:00.',
        )

    def test_move_to_the_same_date_and_start_with_a_new_end_time_works(self):
        # The old design kept a cancelled copy holding this exact time: a 500.
        with at(WEDNESDAY):
            changes.move_session(self.session, self.admin, self.session.date, '16:00', '17:30', 'Longer lesson')
        self.session.refresh_from_db()
        self.assertEqual((self.session.date, self.session.start_time, self.session.end_time), (date(2026, 11, 23), time(16), time(17, 30)))
        self.assertEqual(self.ss.sessions.count(), 3)

    def test_move_onto_another_live_session_of_the_same_subject_is_refused_plainly(self):
        other = self.ss.sessions.get(date=date(2026, 11, 30))
        with at(WEDNESDAY), self.assertRaises(ValidationError) as ctx:
            changes.move_session(self.session, self.admin, other.date, '16:00', '17:00', 'x', allow_clash=True)
        self.assertIn('already has a session of this subject at that time', str(ctx.exception))

    def test_logging_withdraws_a_pending_request(self):
        with at(WEDNESDAY):
            change = changes.request_session_change(self.session, self.tutor.user, 'CANCEL', 'x')
        with at(date(2026, 11, 23), time(17, 30)):
            held(self.session, self.tutor.user)
        change.refresh_from_db()
        self.assertEqual(change.status, SessionChangeStatus.CANCELLED)
        self.assertFalse(SessionChangeRequest.objects.filter(status=SessionChangeStatus.PENDING).exists())


class FreeSlotTests(TestCase):
    def setUp(self):
        self.admin = user(Role.ADMIN)

    def free(self, the_tutor, weekday=0):
        with at(WEDNESDAY):
            return availability.free_slots(the_tutor, date(2026, 11, 23))[weekday]['free']

    def test_no_sessions_is_all_working_hours(self):
        t = tutor(hours=((0, '14:00', '17:00'),))
        self.assertEqual(self.free(t), [{'start_time': '14:00', 'end_time': '17:00'}])
        self.assertEqual(self.free(t, 1), [])

    def test_session_at_the_edges(self):
        t = tutor(hours=((0, '14:00', '17:00'),))
        with at(WEDNESDAY):
            book(self.admin, t, [slot(0, '14:00', '15:00'), slot(0, '16:00', '17:00')])
        self.assertEqual(self.free(t), [{'start_time': '15:00', 'end_time': '16:00'}])

    def test_back_to_back(self):
        t = tutor(hours=((0, '14:00', '17:00'),))
        with at(WEDNESDAY):
            book(self.admin, t, [slot(0, '14:00', '15:00'), slot(0, '15:00', '16:00')])
        self.assertEqual(self.free(t), [{'start_time': '16:00', 'end_time': '17:00'}])

    def test_split_working_hours(self):
        t = tutor(hours=((0, '08:00', '12:00'), (0, '14:00', '17:00')))
        with at(WEDNESDAY):
            book(self.admin, t, [slot(0, '10:00', '11:00')])
        self.assertEqual(
            self.free(t),
            [
                {'start_time': '08:00', 'end_time': '10:00'},
                {'start_time': '11:00', 'end_time': '12:00'},
                {'start_time': '14:00', 'end_time': '17:00'},
            ],
        )

    def test_session_partly_outside_working_hours(self):
        t = tutor(hours=((0, '14:00', '17:00'),))
        with at(WEDNESDAY):
            book(self.admin, t, [slot(0, '13:00', '14:30')], allow_clash=True)
        self.assertEqual(self.free(t), [{'start_time': '14:30', 'end_time': '17:00'}])

    def test_cancelled_session_frees_its_time(self):
        t = tutor(hours=((0, '14:00', '17:00'),))
        with at(WEDNESDAY):
            ss = book(self.admin, t, [slot(0, '15:00', '16:00')])
            changes.cancel_session(ss.sessions.first(), self.admin, 'Holiday')
        self.assertEqual(self.free(t), [{'start_time': '14:00', 'end_time': '17:00'}])


class MoveOptionsTests(TestCase):
    """Free times offered when moving a session (Part 2)."""

    NOV23 = date(2026, 11, 23)

    def setUp(self):
        self.admin = user(Role.ADMIN)
        self.tutor = tutor(hours=((0, '14:00', '18:00'),))
        self.pupil = student('Thoko')
        with at(WEDNESDAY):
            self.ss = book(self.admin, self.tutor, planned=3, the_student=self.pupil)  # 23, 30 Nov, 7 Dec 16:00
        self.session = self.ss.sessions.get(date=self.NOV23)

    def options(self, first=None, last=None, moment=(WEDNESDAY, time(12))):
        with at(*moment):
            return availability.move_options(self.session, first or self.NOV23, last or self.NOV23 + timedelta(days=6))

    def starts(self, result, day=None):
        day = day or self.NOV23
        return [t['start'] for d in result['days'] if d['date'] == day for t in d['times']]

    def test_only_inside_working_hours_with_the_sessions_length_and_not_its_current_time(self):
        result = self.options()
        self.assertEqual(result['length_minutes'], 60)
        self.assertEqual([d['date'] for d in result['days']], [self.NOV23])  # no hours on other days
        self.assertEqual(self.starts(result), ['14:00', '14:30', '15:00', '15:30', '16:30', '17:00'])
        self.assertEqual(result['days'][0]['times'][0], {'start': '14:00', 'end': '15:00'})

    def test_tutor_busy_is_left_out_and_back_to_back_is_offered(self):
        with at(WEDNESDAY):
            book(self.admin, self.tutor, [slot(0, '14:00', '15:00')], planned=1)
        self.assertEqual(self.starts(self.options()), ['15:00', '15:30', '16:30', '17:00'])

    def test_student_busy_with_another_tutor_is_left_out(self):
        other = tutor('Mrs Phiri', hours=((0, '08:00', '20:00'),))
        with at(WEDNESDAY):
            book(self.admin, other, [slot(0, '17:00', '18:00')], planned=1, the_student=self.pupil)
        self.assertEqual(self.starts(self.options()), ['14:00', '14:30', '15:00', '15:30'])

    def test_cancelled_lessons_do_not_block(self):
        with at(WEDNESDAY):
            ss = book(self.admin, self.tutor, [slot(0, '14:00', '15:00')], planned=1)
            changes.cancel_session(ss.sessions.get(date=self.NOV23), self.admin, 'Holiday')
        self.assertIn('14:00', self.starts(self.options()))

    def test_past_times_are_left_out(self):
        result = self.options(moment=(self.NOV23, time(15, 10)))
        self.assertEqual(self.starts(result), ['15:30', '16:30', '17:00'])

    def test_days_after_the_confirmed_end_are_left_out(self):
        self.ss.confirmed_end_date = date(2026, 11, 30)
        self.ss.save(update_fields=['confirmed_end_date'])
        result = self.options(last=date(2026, 12, 13))
        self.assertEqual([d['date'] for d in result['days']], [self.NOV23, date(2026, 11, 30)])
        # 30 Nov 16:00 is another session of this subject.
        self.assertEqual(self.starts(result, date(2026, 11, 30)), ['14:00', '14:30', '15:00', '17:00'])

    def test_split_working_hours_offer_both_blocks_and_nothing_across_the_gap(self):
        self.tutor.working_hours.all().delete()
        for start, end in (('08:00', '12:00'), ('14:00', '18:00')):
            self.tutor.working_hours.create(weekday=0, start_time=start, end_time=end)
        starts = self.starts(self.options())
        self.assertEqual(starts[:7], ['08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00'])
        self.assertEqual(starts[7], '14:00')
        self.assertFalse({'11:30', '12:00', '12:30', '13:00', '13:30'} & set(starts))

    def test_no_working_hours_gives_a_note(self):
        self.tutor.working_hours.all().delete()
        result = self.options()
        self.assertEqual((result['days'], result['note']), ([], availability.NO_HOURS_NOTE))

    def test_start_times_are_on_step_boundaries(self):
        free = [times.Interval(time(14, 10), time(16, 0))]
        self.assertEqual(availability.start_times(free, 60, 30), [(time(14, 30), time(15, 30)), (time(15, 0), time(16, 0))])
        self.assertEqual(availability.start_times(free, 120, 30), [])


class CheckMoveTests(TestCase):
    def setUp(self):
        self.admin = user(Role.ADMIN)
        self.tutor = tutor()
        with at(WEDNESDAY):
            self.ss = book(self.admin, self.tutor, planned=2)  # 23, 30 Nov 16:00
            self.blocker = book(self.admin, self.tutor, [slot(1, '10:00', '11:00')], planned=1)  # Tue 24 Nov
        self.session = self.ss.sessions.first()

    def check(self, actor, day, start, end):
        with at(WEDNESDAY):
            return changes.check_move(self.session, actor, day, start, end)

    def test_free_time_is_ok(self):
        self.assertEqual(self.check(self.admin, date(2026, 11, 24), '14:00', '15:00'), {'ok': True, 'warnings': [], 'can_override': False})

    def test_same_warnings_as_a_real_move_and_nothing_changes(self):
        result = self.check(self.admin, date(2026, 11, 24), '10:30', '11:30')
        self.assertEqual((result['ok'], result['can_override']), (False, True))
        self.assertEqual(self.session.events.count(), 0)
        self.session.refresh_from_db()
        self.assertEqual(self.session.date, date(2026, 11, 23))
        with at(WEDNESDAY), self.assertRaises(clashes.BookingConflict) as ctx:
            changes.move_session(self.session, self.admin, date(2026, 11, 24), '10:30', '11:30', 'Room')
        self.assertEqual(result['warnings'], ctx.exception.as_dict())

    def test_past_time_is_a_warning_and_a_real_move_needs_book_anyway(self):
        result = self.check(self.admin, date(2026, 11, 17), '10:00', '11:00')
        self.assertEqual([w['code'] for w in result['warnings']], [clashes.PAST_TIME])
        with at(WEDNESDAY):
            with self.assertRaises(clashes.BookingConflict):
                changes.move_session(self.session, self.admin, date(2026, 11, 17), '10:00', '11:00', 'Late entry')
            changes.move_session(self.session, self.admin, date(2026, 11, 17), '10:00', '11:00', 'Late entry', allow_clash=True)

    def test_tutor_gets_warnings_but_can_never_override(self):
        result = self.check(self.tutor.user, date(2026, 11, 24), '10:30', '11:30')
        self.assertEqual((result['ok'], result['can_override']), (False, False))

    def test_impossible_times_cannot_be_overridden(self):
        result = self.check(self.admin, date(2026, 11, 23), '16:00', '17:00')
        self.assertEqual(result['warnings'][0]['code'], clashes.NOT_POSSIBLE)
        self.assertFalse(result['can_override'])
        result = self.check(self.admin, date(2026, 11, 30), '16:00', '17:30')
        self.assertEqual(result['warnings'][0]['message'], changes.OWN_TIME_TAKEN)

    def test_another_tutor_and_logged_sessions_are_refused(self):
        with at(WEDNESDAY), self.assertRaises(PermissionDenied):
            changes.check_move(self.session, tutor('Ms Phiri').user, date(2026, 11, 24), '14:00', '15:00')
        with at(date(2026, 11, 23), time(17)):
            held(self.session, self.tutor.user)
            with self.assertRaises(ValidationError):
                changes.check_move(self.session, self.admin, date(2026, 11, 24), '14:00', '15:00')


class HoursTests(TestCase):
    def setUp(self):
        self.admin = user(Role.ADMIN)

    def test_monthly_held_hours_and_estimate(self):
        t = tutor(rate='6000.00')
        with at(date(2026, 10, 26), time(9)):
            # Mondays 16:00-17:30 (1.5h): Oct 26, Nov 2, 9, 16, 23, 30.
            ss = book(self.admin, t, [slot(0, '16:00', '17:30')], planned=10, start=date(2026, 10, 26))
        with at(date(2026, 12, 1)):
            for session in ss.sessions.filter(date__lte=date(2026, 11, 30)).order_by('date'):
                if session.date == date(2026, 11, 9):
                    session_log.log_session(session, self.admin, False, reason='Ill', admin_note='x')
                else:
                    session_log.log_session(session, self.admin, True, admin_note='x')
            result = hours.tutor_hours(t, date(2026, 11, 1))
        # November: 2, 16, 23, 30 held (9th not held) = 4 x 90 min = 6h.
        self.assertEqual(result['sessions_held'], 4)
        self.assertEqual(result['minutes'], 360)
        self.assertEqual(result['hours'], Decimal('6.00'))
        self.assertEqual(result['estimated_amount'], Decimal('36000.00'))
        self.assertTrue(result['is_estimate'])
        october = hours.tutor_hours(t, date(2026, 10, 1))
        self.assertEqual((october['sessions_held'], october['estimated_amount']), (1, Decimal('9000.00')))

    def test_no_rate_means_no_estimate(self):
        t = tutor(rate=None)
        self.assertIsNone(hours.tutor_hours(t, date(2026, 11, 1))['estimated_amount'])

    def test_odd_minutes_round_to_the_cent(self):
        t = tutor(rate='1000.00')
        with at(MONDAY, time(9)):
            ss = book(self.admin, t, [slot(0, '16:00', '16:20')])
        with at(MONDAY, time(17)):
            held(ss.sessions.first(), t.user)
            result = hours.tutor_hours(t, date(2026, 11, 1))
        self.assertEqual((result['hours'], result['estimated_amount']), (Decimal('0.33'), Decimal('333.33')))


class ReminderTests(TestCase):
    def setUp(self):
        self.admin = user(Role.ADMIN)
        self.tutor = tutor()
        with at(MONDAY, time(9)):
            self.ss = book(self.admin, self.tutor, [slot(0, '14:00', '15:00'), slot(0, '16:00', '17:00')])

    def test_lists_unlogged_sessions_once_a_day(self):
        with at(MONDAY, time(20)):
            self.assertEqual(reminders.remind_unlogged_sessions(), 1)
            self.assertEqual(reminders.remind_unlogged_sessions(), 0)
        note = Notification.objects.get(recipient=self.tutor.user)
        self.assertEqual(
            note.message, 'You have 2 unlogged sessions: Mon 16 Nov 14:00, Mon 16 Nov 16:00. Log each within 24 hours of its end.'
        )

    def test_logged_and_missed_sessions_are_not_listed(self):
        with at(MONDAY, time(20)):
            held(self.ss.sessions.first(), self.tutor.user)
            reminders.remind_unlogged_sessions()
        self.assertIn('1 unlogged session:', Notification.objects.get().message)
        with at(date(2026, 11, 18), time(20)):
            self.assertEqual(reminders.remind_unlogged_sessions(), 0)


class MessageLengthTests(TestCase):
    """Every notification fits 255 characters by design, even with the
    longest names the database allows."""

    def test_longest_inputs_fit(self):
        admin = user(Role.ADMIN)
        long_name = 'N' * 255
        t = tutor(long_name)
        subject = subject_with_topics('S' * 100, teachers=[t])
        with at(WEDNESDAY):
            ss = book(admin, t, the_subject=subject, the_student=student('P' * 120), planned=30)
        sessions = list(ss.sessions.all())
        texts = [
            messages.change_requested(t, sessions[0], 'MOVE'),
            messages.change_requested(t, sessions[0], 'CANCEL'),
            messages.change_approved(sessions[0], 'CANCEL'),
            messages.change_approved(sessions[0], 'CANCEL', with_note=True),
            messages.change_rejected(sessions[0], 'CANCEL'),
            messages.change_rejected(sessions[0], 'MOVE'),
            messages.session_moved(messages.when_range(sessions[0]), sessions[1]),
            messages.session_cancelled(sessions[0]),
            messages.unlogged_reminder(sessions * 10),
        ]
        for text in texts:
            self.assertLessEqual(len(text), 255, text)
        # All 30 planned sessions exist up front: 300 listed, 4 shown.
        self.assertIn('and 296 more', texts[-1])
        with at(WEDNESDAY), self.assertRaises(clashes.BookingConflict) as ctx:
            book(admin, t, the_subject=subject)
        self.assertLess(len(ctx.exception.message), 400)

    def test_slot_rows_are_kept_on_their_table(self):
        # Sanity: the old one-slot-per-subject table is gone.
        self.assertEqual(TimetableSlot._meta.db_table, 'academics_timetableslot')
        self.assertIn('student_subject', [f.name for f in TimetableSlot._meta.fields])
