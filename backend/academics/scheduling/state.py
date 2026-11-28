"""Derived session states. Only SCHEDULED, HELD, NOT_HELD and CANCELLED
are stored; the rest are worked out from the clock:

- UNLOGGED: SCHEDULED, ended, and still inside the 24 hour log window.
- MISSED:   SCHEDULED, and the window has closed. Counts as Not held (no
            pay, not used) until an admin logs it.

A move edits the session in place, so it has no status of its own; the
API's was_moved (the session has a MOVE event) marks it."""

from django.db.models import Q

from academics.models import SessionStatus

from . import times

UPCOMING = 'SCHEDULED'
UNLOGGED = 'UNLOGGED'
MISSED = 'MISSED'

DISPLAY_STATUSES = [UPCOMING, UNLOGGED, MISSED, SessionStatus.HELD, SessionStatus.NOT_HELD, SessionStatus.CANCELLED]


def is_locked(session, moment=None):
    """SCHEDULED with the tutor's log window closed."""
    moment = moment or times.now()
    return session.status == SessionStatus.SCHEDULED and moment > times.log_deadline(session)


def is_unlogged(session, moment=None):
    moment = moment or times.now()
    return (
        session.status == SessionStatus.SCHEDULED
        and times.session_end(session) <= moment <= times.log_deadline(session)
    )


def has_started(session, moment=None):
    return (moment or times.now()) >= times.session_start(session)


def counts_towards_plan(session, moment=None):
    """Whether this session uses up, or is still expected to use up, one of
    the student subject's planned sessions: Held, or Scheduled and still
    loggable. Not held, missed and cancelled sessions do not."""
    if session.status == SessionStatus.HELD:
        return True
    return session.status == SessionStatus.SCHEDULED and not is_locked(session, moment)


def display_status(session, moment=None):
    """One of DISPLAY_STATUSES."""
    moment = moment or times.now()
    if session.status != SessionStatus.SCHEDULED:
        return session.status
    if moment < times.session_end(session):
        return UPCOMING
    return MISSED if moment > times.log_deadline(session) else UNLOGGED


# -- the same states as database filters -----------------------------------------

STATE_FILTERS = ('unlogged', 'missed')


def _ended_by(moment):
    """Sessions whose end is at or before `moment`."""
    return Q(date__lt=moment.date()) | Q(date=moment.date(), end_time__lte=moment.time())


def unlogged_q(moment=None):
    """SCHEDULED, ended, and still inside the log window (end + 24 hours
    is at or after `moment`). Matches display_status UNLOGGED."""
    moment = moment or times.now()
    cutoff = moment - times.LOG_WINDOW
    return (
        Q(status=SessionStatus.SCHEDULED)
        & _ended_by(moment)
        & (Q(date__gt=cutoff.date()) | Q(date=cutoff.date(), end_time__gte=cutoff.time()))
    )


def missed_q(moment=None):
    """SCHEDULED with the log window closed (end + 24 hours is before
    `moment`). Matches display_status MISSED."""
    moment = moment or times.now()
    cutoff = moment - times.LOG_WINDOW
    return Q(status=SessionStatus.SCHEDULED) & (
        Q(date__lt=cutoff.date()) | Q(date=cutoff.date(), end_time__lt=cutoff.time())
    )


def state_q(name, moment=None):
    """The filter for `name` in STATE_FILTERS."""
    return unlogged_q(moment) if name == 'unlogged' else missed_q(moment)
