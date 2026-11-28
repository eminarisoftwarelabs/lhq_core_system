"""Double-booking and working-hours checks.

Every session is created up front, so clashes are checked against real
sessions only: every session that is not CANCELLED.

- Tutor clash (CLASH): the tutor already teaches at an overlapping time.
- Student clash (STUDENT_CLASH): the student already has another lesson
  (any subject, any tutor) at an overlapping time.
- OUTSIDE_WORKING_HOURS: the time is not inside one of the tutor's
  working-hour blocks that day.
- PAST_TIME (moves only): the new time has already started.

Touching edges (one ends 16:00, the next starts 16:00) are not a clash.
All of these are warnings, not hard errors: the view answers 409 with them,
staff may resend with allow_clash, a tutor may not."""

from dataclasses import dataclass, field

from django.db.models import Q

from academics.models import Session, SessionStatus

from . import times

CLASH = 'CLASH'
STUDENT_CLASH = 'STUDENT_CLASH'
OUTSIDE_WORKING_HOURS = 'OUTSIDE_WORKING_HOURS'
PAST_TIME = 'PAST_TIME'
# Not a warning staff can book through: the move cannot be made at all
# (the session's current time, or another session of the same subject
# already starts then). Only check_move reports it; a real move says it
# as a 400.
NOT_POSSIBLE = 'NOT_POSSIBLE'

PAST_MESSAGE = 'The new time must be in the future.'

# Names in messages are cut to this so every message stays well inside
# the 255 character notification limit.
NAME_LIMIT = 60


def short(text, limit=NAME_LIMIT):
    text = (text or '').strip()
    return text if len(text) <= limit else text[: limit - 1].rstrip() + '…'


def tutor_name(tutor):
    return short(tutor.user.full_name or tutor.user.email)


def student_name(student):
    return short(student.full_name)


def subject_name(subject):
    return short(subject.display_name)


@dataclass
class Busy:
    """An existing session that is in the way."""

    session: object

    @property
    def start(self):
        return self.session.start_time

    @property
    def end(self):
        return self.session.end_time

    @property
    def date(self):
        return self.session.date

    @property
    def student_subject(self):
        return self.session.student_subject

    def as_dict(self):
        ss = self.student_subject
        return {
            'session': self.session.pk,
            'student_subject': ss.pk,
            'student_name': ss.student.full_name,
            'subject_name': ss.subject.display_name,
            'tutor_name': ss.tutor.user.full_name,
            'date': self.date.isoformat(),
            'weekday': self.date.weekday(),
            'start_time': times.fmt_time(self.start),
            'end_time': times.fmt_time(self.end),
        }


@dataclass
class Warning:
    code: str
    message: str
    items: list = field(default_factory=list)

    def as_dict(self):
        return {'code': self.code, 'message': self.message, 'items': [i.as_dict() for i in self.items]}


class BookingConflict(Exception):
    """Raised when a booking clashes or falls outside working hours and
    the caller did not allow it."""

    def __init__(self, warnings):
        self.warnings = warnings
        super().__init__(' '.join(w.message for w in warnings))

    @property
    def message(self):
        return ' '.join(w.message for w in self.warnings)

    def as_dict(self):
        return [w.as_dict() for w in self.warnings]


# -- who is busy when -------------------------------------------------------------


def _with_names(qs):
    return qs.select_related('student_subject__student', 'student_subject__subject__level', 'student_subject__tutor__user')


def busy_on(tutor, day):
    """The tutor's non-cancelled sessions on `day`, sorted, as Busy items."""
    sessions = _with_names(Session.objects.filter(student_subject__tutor=tutor, date=day)).exclude(
        status=SessionStatus.CANCELLED
    )
    return [Busy(s) for s in sorted(sessions, key=lambda s: (s.start_time, s.end_time))]


def find_clashes(tutor, student, proposals, exclude_ids=(), exclude_student_subject=None, check_student=True):
    """For each proposed (date, start, end): the existing sessions in the
    way. Returns (tutor_clashes, student_clashes), two lists of
    (proposal, Busy). A session that is both the tutor's and the
    student's is reported once, as a tutor clash.

    One query however many proposals (a whole plan of sessions)."""
    proposals = list(proposals)
    if not proposals:
        return [], []
    days = {p[0] for p in proposals}
    who = Q(student_subject__tutor=tutor)
    if check_student:
        who |= Q(student_subject__student=student)
    qs = (
        _with_names(Session.objects.filter(who, date__in=days))
        .exclude(status=SessionStatus.CANCELLED)
        .exclude(pk__in=list(exclude_ids))
    )
    if exclude_student_subject is not None:
        qs = qs.exclude(student_subject=exclude_student_subject)

    by_day = {}
    for s in qs:
        by_day.setdefault(s.date, []).append(s)

    tutor_hits, student_hits = [], []
    for proposal in sorted(proposals):
        day, start, end = proposal
        for s in sorted(by_day.get(day, ()), key=lambda s: (s.start_time, s.pk)):
            if not times.overlaps(s.start_time, s.end_time, start, end):
                continue
            if s.student_subject.tutor_id == tutor.pk:
                tutor_hits.append((proposal, Busy(s)))
            elif check_student and s.student_subject.student_id == student.pk:
                student_hits.append((proposal, Busy(s)))
    return tutor_hits, student_hits


def outside_working_hours(tutor, weekday, start, end):
    blocks = [
        times.Interval(h.start_time, h.end_time) for h in tutor.working_hours.all() if h.weekday == weekday
    ]
    return not times.within_any(blocks, start, end), bool(blocks)


# -- messages -------------------------------------------------------------------------


def _more(count):
    if count <= 0:
        return ''
    return f' and on {count} more date{"" if count == 1 else "s"}'


def _tutor_message(tutor, item, more):
    ss = item.student_subject
    return (
        f'{tutor_name(tutor)} already teaches {subject_name(ss.subject)} ({student_name(ss.student)}) '
        f'on {times.fmt_long_date(item.date)} {times.fmt_range(item.start, item.end)}{_more(more)}.'
    )


def _student_message(student, item, more):
    ss = item.student_subject
    return (
        f'{student_name(student)} already has {subject_name(ss.subject)} with {tutor_name(ss.tutor)} '
        f'on {times.fmt_long_date(item.date)} {times.fmt_range(item.start, item.end)}{_more(more)}.'
    )


def _hours_message(tutor, weekday, start, end, has_hours_that_day):
    day = times.WEEKDAY_NAMES[weekday]
    if not has_hours_that_day:
        return f'{tutor_name(tutor)} has no working hours on {day}.'
    return f'{day} {times.fmt_range(start, end)} is outside {tutor_name(tutor)}\'s working hours.'


def _grouped(code, hits, describe):
    """One warning per clashing weekly lesson rather than one per date: a
    weekly slot that clashes with another weekly lesson says so once,
    naming the first date and how many more."""
    groups = {}
    for _proposal, item in hits:
        s = item.session
        key = (s.student_subject_id, s.date.weekday(), s.start_time, s.end_time)
        groups.setdefault(key, []).append(item)
    return [Warning(code, describe(items[0], len(items) - 1), items) for items in groups.values()]


def clash_warnings(tutor, student, proposals, exclude_ids=(), exclude_student_subject=None, check_student=True):
    tutor_hits, student_hits = find_clashes(
        tutor, student, proposals, exclude_ids, exclude_student_subject, check_student
    )
    return _grouped(CLASH, tutor_hits, lambda item, more: _tutor_message(tutor, item, more)) + _grouped(
        STUDENT_CLASH, student_hits, lambda item, more: _student_message(student, item, more)
    )


def hours_warnings(tutor, patterns):
    """`patterns`: (weekday, start, end) tuples; one warning each that
    falls outside the tutor's working hours."""
    warnings = []
    for weekday, start, end in sorted(set(patterns)):
        outside, has_hours = outside_working_hours(tutor, weekday, start, end)
        if outside:
            warnings.append(Warning(OUTSIDE_WORKING_HOURS, _hours_message(tutor, weekday, start, end, has_hours)))
    return warnings


def sessions_warnings(tutor, student, sessions, exclude_student_subject=None, check_student=True):
    """Clashes for sessions that were just created (or are about to get a
    new tutor), checked against everyone else's sessions."""
    proposals = [(s.date, s.start_time, s.end_time) for s in sessions]
    return clash_warnings(
        tutor,
        student,
        proposals,
        exclude_ids=[s.pk for s in sessions],
        exclude_student_subject=exclude_student_subject,
        check_student=check_student,
    )


def session_warnings(tutor, student, day, start, end, exclude_session=None, moment=None):
    """Warnings for one session at `day` `start`-`end` (a move). With
    `moment`, a time that has already started is a PAST_TIME warning."""
    exclude = [exclude_session.pk] if exclude_session is not None else []
    warnings = []
    if moment is not None and times.at(day, start) <= moment:
        warnings.append(Warning(PAST_TIME, PAST_MESSAGE))
    return (
        warnings
        + clash_warnings(tutor, student, [(day, start, end)], exclude_ids=exclude)
        + hours_warnings(tutor, [(day.weekday(), start, end)])
    )


def enforce(warnings, allow):
    """Raise BookingConflict unless there is nothing to warn about or the
    caller explicitly allowed it."""
    if warnings and not allow:
        raise BookingConflict(warnings)
    return warnings
