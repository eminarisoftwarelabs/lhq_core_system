"""Keeping a student subject's sessions equal to its plan.

Every session of a student subject is created up front from its weekly
slots. After that there is one rule, `rebalance`: the number of sessions
that *count* must equal `planned_sessions`.

A session counts if it is HELD, or SCHEDULED and still loggable (not
locked: see state.counts_towards_plan). NOT_HELD, CANCELLED and locked
(missed log) sessions do not count, so each of those makes room for one
replacement after the current last session; a correction back to Held
removes one from the end again.

- Too few: add sessions on the weekly pattern after the latest session
  (never in the past, never after a confirmed end).
- Too many: delete the latest SCHEDULED future sessions with no log
  history.

Idempotent: run it as often as you like. It locks the student subject
row, so two callers at once run one after the other."""

from datetime import timedelta

from django.db import transaction
from django.db.models import Exists, OuterRef, Q

from academics.models import Session, SessionLogEvent, SessionStatus, StudentSubject, StudentSubjectStatus

from . import state, times

# How far ahead the pattern is walked looking for free dates. The largest
# plan (1000 sessions, one slot a week) fits in 20 years, and the limit
# guarantees the walk ends even if every date is taken.
WALK_LIMIT = timedelta(days=366 * 20)


def future_q(moment):
    """Sessions that start after `moment`."""
    return Q(date__gt=moment.date()) | Q(date=moment.date(), start_time__gt=moment.time())


def without_history(qs):
    """Sessions in `qs` that have never been logged, corrected, moved or
    cancelled (no SessionLogEvent). Only these may be deleted."""
    return qs.filter(~Exists(SessionLogEvent.objects.filter(session=OuterRef('pk'))))


def close_ended(moment=None):
    """ACTIVE student subjects whose confirmed last date has passed become
    ENDED. Returns how many changed."""
    moment = moment or times.now()
    return StudentSubject.objects.filter(
        status=StudentSubjectStatus.ACTIVE, confirmed_end_date__lt=moment.date()
    ).update(status=StudentSubjectStatus.ENDED)


def clear_pattern(ss, moment=None):
    """Deletes the future SCHEDULED sessions that still come from a weekly
    slot and have no log history, so `rebalance(ss, rebuild=True)` can
    lay the pattern out again. Moved one-offs (slot null) and anything
    logged, cancelled or in the past stay. Returns how many went."""
    moment = moment or times.now()
    qs = ss.sessions.filter(future_q(moment), status=SessionStatus.SCHEDULED, slot__isnull=False)
    return without_history(qs).delete()[0]


@transaction.atomic
def rebalance(ss, moment=None, rebuild=False, avoid_clashes=True):
    """Makes the counting sessions of `ss` equal its planned_sessions and
    returns the sessions it created (saved), so the caller can clash-check
    them.

    rebuild=False (the default) adds after the latest session: the place
    of a lesson that did not count moves to the end.
    rebuild=True fills the pattern from today (or the start date) around
    the sessions that are kept; used after clear_pattern when the slots or
    the start date change.

    avoid_clashes=True skips a pattern date where the tutor or the student
    already has another lesson at that time. Automatic top-ups (Not held,
    cancel, missed log) use it so a replacement never double-books anyone.
    Staff changes to the pattern pass False and get the created sessions
    clash-checked instead (409, Book anyway)."""
    moment = moment or times.now()
    ss = StudentSubject.objects.select_for_update().filter(pk=ss.pk).first()
    if ss is None or ss.status != StudentSubjectStatus.ACTIVE:
        return []

    sessions = list(ss.sessions.all())
    counting = sum(1 for s in sessions if state.counts_towards_plan(s, moment))
    missing = ss.planned_sessions - counting
    if missing < 0:
        _remove_from_end(ss, -missing, moment)
        return []
    if missing == 0:
        return []
    return _add(ss, sessions, missing, moment, rebuild, avoid_clashes)


def _remove_from_end(ss, count, moment):
    qs = ss.sessions.filter(future_q(moment), status=SessionStatus.SCHEDULED)
    extra = without_history(qs).order_by('-date', '-start_time', '-id').values_list('pk', flat=True)[:count]
    Session.objects.filter(pk__in=list(extra)).delete()


def _add(ss, sessions, count, moment, rebuild, avoid_clashes):
    slots = sorted(ss.slots.all(), key=lambda s: s.start_time)
    if not slots:
        return []

    first_day = max(ss.start_date, moment.date())
    # Candidates must start after this moment.
    after = moment
    if not rebuild and sessions:
        latest = max(sessions, key=lambda s: (s.date, s.start_time))
        after = max(after, times.session_start(latest))
        first_day = max(first_day, latest.date)
    last_day = first_day + WALK_LIMIT
    if ss.confirmed_end_date is not None:
        last_day = min(last_day, ss.confirmed_end_date)

    # Own sessions a candidate may not collide with: any non-cancelled one
    # overlapping it, and any session (cancelled included) already holding
    # that slot on that date - a lesson cancelled in advance means "no
    # lesson that day", even if the slot's time has since changed.
    own_by_day = {}
    taken_slot_days = set()
    for s in sessions:
        if s.status != SessionStatus.CANCELLED:
            own_by_day.setdefault(s.date, []).append(s)
        if s.slot_id:
            taken_slot_days.add((s.slot_id, s.date))

    busy = _others_busy(ss, first_day) if avoid_clashes else {}

    by_weekday = {}
    for slot in slots:
        by_weekday.setdefault(slot.weekday, []).append(slot)

    new = []
    for day in times.daterange(first_day, last_day):
        for slot in by_weekday.get(day.weekday(), []):
            if times.at(day, slot.start_time) <= after:
                continue
            if (slot.pk, day) in taken_slot_days:
                continue
            if any(times.overlaps(o.start_time, o.end_time, slot.start_time, slot.end_time) for o in own_by_day.get(day, ())):
                continue
            if any(times.overlaps(a, b, slot.start_time, slot.end_time) for a, b in busy.get(day, ())):
                continue
            new.append(
                Session(student_subject=ss, slot=slot, date=day, start_time=slot.start_time, end_time=slot.end_time)
            )
            if len(new) == count:
                break
        if len(new) == count:
            break

    # bulk_create returns primary keys on Postgres (and SQLite 3.35+).
    return Session.objects.bulk_create(new)


def _others_busy(ss, from_date):
    """{date: [(start, end)]} of every other non-cancelled session of this
    tutor or this student from `from_date` on."""
    rows = (
        Session.objects.filter(Q(student_subject__tutor_id=ss.tutor_id) | Q(student_subject__student_id=ss.student_id))
        .filter(date__gte=from_date)
        .exclude(student_subject=ss)
        .exclude(status=SessionStatus.CANCELLED)
        .values_list('date', 'start_time', 'end_time')
    )
    busy = {}
    for day, start, end in rows:
        busy.setdefault(day, []).append((start, end))
    return busy


def rebalance_all(moment=None):
    """The daily job: close student subjects whose confirmed end has
    passed, then rebalance every ACTIVE one (this is what replaces a
    session whose log window closed). Returns (closed, created)."""
    moment = moment or times.now()
    closed = close_ended(moment)
    created = 0
    for ss in StudentSubject.objects.filter(status=StudentSubjectStatus.ACTIVE).order_by('pk'):
        created += len(rebalance(ss, moment))
    return closed, created
