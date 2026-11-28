"""Notification texts for the timetable. Each is built only from bounded
pieces (short dates, HH:MM times, names cut to 60 characters), so every
message fits the 255 character limit by design. Long free text such as a
rejection reason is never put in a notification; the link opens the page
that shows it in full."""

from . import times
from .clashes import student_name, subject_name, tutor_name

TUTOR_DASHBOARD_LINK = '/'

# At most this many session times are listed in a reminder.
REMINDER_LIST_LIMIT = 4


def request_link(change):
    """The page showing one move or cancel request and its answer."""
    return f'/timetable/requests/{change.pk}'


def session_link(session):
    """The timetable with this session's panel open, on its week."""
    return f'/timetable?session={session.pk}'


def when(session):
    return f'{times.fmt_date(session.date)} {times.fmt_time(session.start_time)}'


def when_range(session):
    """"Mon 23 Nov 16:00 to 17:00" - for history notes."""
    return f'{times.fmt_date(session.date)} {times.fmt_range(session.start_time, session.end_time)}'


def _verb(kind):
    return 'move' if kind == 'MOVE' else 'cancel'


def _lesson(session):
    """"Thoko's IGCSE Physics on Mon 30 Nov"."""
    ss = session.student_subject
    return f"{student_name(ss.student)}'s {subject_name(ss.subject)} on {times.fmt_date(session.date)}"


def change_requested(tutor, session, kind):
    return f'{tutor_name(tutor)} asked to {_verb(kind)} {_lesson(session)}. Tap to review.'


def change_approved(session, kind, with_note=False):
    approved = f'Your request to {_verb(kind)} {_lesson(session)} was approved'
    # The note itself can be any length; the request's page shows it.
    return f'{approved}, with a note from admin. Tap to read it.' if with_note else f'{approved}.'


def change_rejected(session, kind):
    return f'Your request to {_verb(kind)} {_lesson(session)} was not approved. Tap to see why.'


def session_moved(was, session):
    """`was`: when_range(session) before the move. Ranges, not start
    times, so a change of end time alone still reads as a change."""
    return f'Your {was} session was moved to {when_range(session)}.'


def session_cancelled(session):
    return f'Your {when(session)} session was cancelled.'


def unlogged_reminder(sessions):
    """`sessions` sorted by date and time."""
    count = len(sessions)
    shown = [when(s) for s in sessions[:REMINDER_LIST_LIMIT]]
    listed = ', '.join(shown)
    if count > REMINDER_LIST_LIMIT:
        listed += f' and {count - REMINDER_LIST_LIMIT} more'
    noun = 'session' if count == 1 else 'sessions'
    return (
        f'You have {count} unlogged {noun}: {listed}. '
        'Log each within 24 hours of its end.'
    )
