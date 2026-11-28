"""One-off changes to a single session: move it to another date and time,
or cancel it in advance.

Staff change a session directly (move_session, cancel_session). A tutor
asks (request_session_change) and nothing changes until staff approve;
approving runs the same direct change. A move edits the session in
place (date, start, end) after a clash check, makes it a one-off
(slot null, so later slot changes leave it alone) and records where it
came from in a MOVE SessionLogEvent."""

from datetime import time

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.db.models import Q
from django.db.models.functions import Coalesce
from django.utils import timezone

from academics.models import (
    Session,
    SessionAction,
    SessionChangeKind,
    SessionChangeRequest,
    SessionChangeStatus,
    SessionLogEvent,
    SessionStatus,
)
from core.services import notify

from . import clashes, messages, rebalance, state, times
from .session_log import is_own
from .student_subjects import parse_time, require_staff


def cancel_pending_requests(session, keep=None):
    """A session that was logged, moved or cancelled has nothing left to
    ask for: withdraw its pending request (except `keep`)."""
    qs = SessionChangeRequest.objects.filter(session=session, status=SessionChangeStatus.PENDING)
    if keep is not None:
        qs = qs.exclude(pk=keep.pk)
    return qs.update(status=SessionChangeStatus.CANCELLED)


def _lock(session):
    return (
        Session.objects.select_for_update()
        .select_related('student_subject__tutor__user', 'student_subject__student', 'student_subject__subject__level')
        .get(pk=session.pk)
    )


def _reason(reason, field='reason'):
    reason = (reason or '').strip()
    if not reason:
        raise ValidationError({field: ['Give a reason.']})
    return reason


def parse_new_time(new_date, new_start, new_end):
    if new_date is None:
        raise ValidationError({'new_date': ['Pick the new date.']})
    start = parse_time(new_start, 'new_start_time')
    end = parse_time(new_end, 'new_end_time')
    if start >= end:
        raise ValidationError({'new_end_time': ['Must be after the start time.']})
    return new_date, start, end


def _with_admin_note(text, admin_note):
    """`text` (a history note) with the note admin added on approval."""
    if not admin_note:
        return text
    stop = '' if text.endswith(('.', '!', '?')) else '.'
    return f'{text}{stop} Admin note: {admin_note}'


def _tutor_user(session):
    return session.student_subject.tutor.user


SAME_TIME = 'That is the session\'s current time.'
OWN_TIME_TAKEN = 'This student already has a session of this subject at that time.'


def _impossible(session, day, start, end):
    """Why the session cannot be moved to `day` `start`-`end` at all (not
    a warning staff can book through), or None.

    The student subject may not have two live sessions starting at the
    same moment (the unique_session_time constraint); say so plainly
    instead of failing on it."""
    if (day, start, end) == (session.date, session.start_time, session.end_time):
        return SAME_TIME
    taken = (
        Session.objects.filter(student_subject=session.student_subject, date=day, start_time=start)
        .exclude(status=SessionStatus.CANCELLED)
        .exclude(pk=session.pk)
    )
    return OWN_TIME_TAKEN if taken.exists() else None


def _require_possible(session, day, start, end):
    problem = _impossible(session, day, start, end)
    if problem:
        raise ValidationError({'new_date': [problem]})


def move_warnings(session, day, start, end, moment=None):
    """Everything to warn about moving `session` to `day` `start`-`end`:
    the new time is past, a tutor clash, a student clash, outside working
    hours. The same list a real move answers 409 with."""
    ss = session.student_subject
    return clashes.session_warnings(
        ss.tutor, ss.student, day, start, end, exclude_session=session, moment=moment or times.now()
    )


def _require_scheduled(session, verb):
    if session.status != SessionStatus.SCHEDULED:
        raise ValidationError({'detail': [f'Only a scheduled session can be {verb}.']})


# -- staff, directly ---------------------------------------------------------------------


@transaction.atomic
def move_session(
    session, actor, new_date, new_start, new_end, reason, allow_clash=False, keep_request=None, tell_tutor=True, admin_note=''
):
    """Moves the session to the new time, in place. Returns (session,
    warnings overridden). `admin_note` (an approval's note) is added to
    the history entry."""
    require_staff(actor)
    session = _lock(session)
    _require_scheduled(session, 'moved')
    reason = _reason(reason)
    new_date, start, end = parse_new_time(new_date, new_start, new_end)
    ss = session.student_subject
    _require_possible(session, new_date, start, end)
    warnings = clashes.enforce(move_warnings(session, new_date, start, end), allow_clash)

    was = messages.when_range(session)
    session.date, session.start_time, session.end_time = new_date, start, end
    session.slot = None
    session.save(update_fields=['date', 'start_time', 'end_time', 'slot'])
    SessionLogEvent.objects.create(
        session=session,
        action=SessionAction.MOVE,
        actor=actor,
        from_status=SessionStatus.SCHEDULED,
        to_status=SessionStatus.SCHEDULED,
        note=_with_admin_note(f'Moved from {was} to {messages.when_range(session)}. {reason}', admin_note),
    )
    cancel_pending_requests(session, keep=keep_request)
    if tell_tutor and _tutor_user(session).pk != actor.pk:
        notify([_tutor_user(session)], messages.session_moved(was, session), messages.session_link(session))
    # A move into the past (booked anyway) may leave it unloggable; keep
    # the plan whole.
    rebalance.rebalance(ss)
    return session, warnings


@transaction.atomic
def cancel_session(session, actor, reason, keep_request=None, tell_tutor=True, admin_note=''):
    require_staff(actor)
    session = _lock(session)
    _require_scheduled(session, 'cancelled')
    reason = _reason(reason)
    session.status = SessionStatus.CANCELLED
    session.save(update_fields=['status'])
    SessionLogEvent.objects.create(
        session=session,
        action=SessionAction.CANCEL,
        actor=actor,
        from_status=SessionStatus.SCHEDULED,
        to_status=SessionStatus.CANCELLED,
        note=_with_admin_note(reason, admin_note),
    )
    cancel_pending_requests(session, keep=keep_request)
    if tell_tutor and _tutor_user(session).pk != actor.pk:
        notify([_tutor_user(session)], messages.session_cancelled(session), messages.session_link(session))
    # A cancelled session does not use up the plan: one more is added at
    # the end.
    rebalance.rebalance(session.student_subject)
    return session


def require_movable(session, moment=None):
    """Suggestions and checks are only for a session that can still be
    moved: SCHEDULED and not started."""
    if session.status != SessionStatus.SCHEDULED or state.has_started(session, moment or times.now()):
        raise ValidationError({'detail': ['Only a scheduled session that has not started yet can be moved.']})


def check_move(session, actor, new_date, new_start, new_end):
    """Dry run of a move to `new_date` `new_start`-`new_end`, for the live
    check while picking a time by hand. Saves nothing.

    Returns {'ok', 'warnings', 'can_override'}: the warnings a real move
    would answer 409 with (or a NOT_POSSIBLE one when it would be refused
    outright); can_override when staff could book through all of them.
    Tutors never can (their request refuses any clash)."""
    if not (actor.is_staff_level or is_own(session, actor)):
        raise PermissionDenied('You can only move your own sessions.')
    moment = times.now()
    require_movable(session, moment)
    day, start, end = parse_new_time(new_date, new_start, new_end)
    problem = _impossible(session, day, start, end)
    if problem:
        warnings = [clashes.Warning(clashes.NOT_POSSIBLE, problem)]
    else:
        warnings = move_warnings(session, day, start, end, moment)
    return {
        'ok': not warnings,
        'warnings': [w.as_dict() for w in warnings],
        'can_override': bool(warnings) and actor.is_staff_level and not problem,
    }


# -- tutor asks, staff decide ------------------------------------------------------------------


@transaction.atomic
def request_session_change(session, actor, kind, reason, new_date=None, new_start=None, new_end=None):
    """The session's tutor asks to move or cancel it. Nothing on the
    timetable changes until staff approve. A move that clashes is refused
    here (tutors cannot override a clash; staff can at approval)."""
    from accounts.services import reviewers_for

    if not is_own(session, actor):
        raise PermissionDenied('You can only ask to change your own sessions.')
    session = _lock(session)
    if kind not in SessionChangeKind.values:
        raise ValidationError({'kind': ['Must be MOVE or CANCEL.']})
    moment = times.now()
    if session.status != SessionStatus.SCHEDULED or state.has_started(session, moment):
        raise ValidationError({'detail': ['You can only ask to change a session that has not started yet.']})
    reason = _reason(reason)
    if SessionChangeRequest.objects.filter(session=session, status=SessionChangeStatus.PENDING).exists():
        raise ValidationError({'detail': ['There is already a pending request for this session.']})

    fields = {}
    if kind == SessionChangeKind.MOVE:
        day, start, end = parse_new_time(new_date, new_start, new_end)
        _require_possible(session, day, start, end)
        if times.at(day, start) <= moment:
            raise ValidationError({'new_date': [clashes.PAST_MESSAGE]})
        # Tutors cannot override a clash, theirs or the student's.
        clashes.enforce(move_warnings(session, day, start, end, moment), allow=False)
        fields = {'new_date': day, 'new_start_time': start, 'new_end_time': end}

    change = SessionChangeRequest.objects.create(
        session=session, kind=kind, reason=reason, requested_by=actor, **fields
    )
    tutor = session.student_subject.tutor
    notify(reviewers_for(tutor), messages.change_requested(tutor, session, kind), messages.request_link(change))
    return change


def pending_or_decided_since(qs, day):
    """The requests in `qs` still pending, or approved or rejected on or
    after `day` (local time), latest activity first. Withdrawn ones are
    left out."""
    decided = Q(
        status__in=[SessionChangeStatus.APPROVED, SessionChangeStatus.REJECTED],
        reviewed_at__gte=times.at(day, time.min),
    )
    return qs.filter(Q(status=SessionChangeStatus.PENDING) | decided).order_by(
        Coalesce('reviewed_at', 'created_at').desc(), '-id'
    )


def _lock_pending(change):
    locked = (
        SessionChangeRequest.objects.select_for_update()
        .select_related('session__student_subject__tutor__user')
        .get(pk=change.pk)
    )
    if locked.status != SessionChangeStatus.PENDING:
        raise ValidationError({'detail': [f'This request is already {locked.get_status_display().lower()}.']})
    return locked


def _reviewed(change, actor, status, reject_reason='', approval_note=''):
    change.status = status
    change.reviewed_by = actor
    change.reviewed_at = timezone.now()
    change.reject_reason = reject_reason
    change.approval_note = approval_note
    change.save(update_fields=['status', 'reviewed_by', 'reviewed_at', 'reject_reason', 'approval_note'])


@transaction.atomic
def approve_session_change(change, actor, allow_clash=False, note=''):
    """Applies the request. A move is clash-checked again now (the
    timetable may have changed since the tutor asked). `note` is an
    optional message to the tutor."""
    require_staff(actor)
    note = (note or '').strip()
    change = _lock_pending(change)
    session = change.session
    if session.status != SessionStatus.SCHEDULED:
        raise ValidationError({'detail': ['This session is no longer scheduled, so the request cannot be applied.']})
    if change.kind == SessionChangeKind.MOVE:
        move_session(
            session,
            actor,
            change.new_date,
            change.new_start_time,
            change.new_end_time,
            change.reason,
            allow_clash=allow_clash,
            keep_request=change,
            tell_tutor=False,
            admin_note=note,
        )
    else:
        cancel_session(session, actor, change.reason, keep_request=change, tell_tutor=False, admin_note=note)
    _reviewed(change, actor, SessionChangeStatus.APPROVED, approval_note=note)
    message = messages.change_approved(session, change.kind, with_note=bool(note))
    notify([_tutor_user(session)], message, messages.request_link(change))
    return change


@transaction.atomic
def reject_session_change(change, actor, reason):
    """Live data is untouched. The tutor is told briefly; the full reason
    is shown on the request's page (and on the session)."""
    require_staff(actor)
    reason = _reason(reason)
    change = _lock_pending(change)
    _reviewed(change, actor, SessionChangeStatus.REJECTED, reason)
    notify([_tutor_user(change.session)], messages.change_rejected(change.session, change.kind), messages.request_link(change))
    return change


@transaction.atomic
def withdraw_session_change(change, actor):
    """The tutor takes back their own pending request."""
    if not is_own(change.session, actor):
        raise PermissionDenied('You can only withdraw your own requests.')
    change = _lock_pending(change)
    change.status = SessionChangeStatus.CANCELLED
    change.save(update_fields=['status'])
    return change
