"""Free time: working hours minus booked time, per day.

`free_slots` is a tutor's week (busy = the tutor's own lessons).
`move_options` is the free start times for moving one session: the
tutor's working hours minus the tutor's lessons AND the student's
lessons (any subject, any tutor), ignoring the session being moved."""

from datetime import time, timedelta

from django.db.models import Q

from academics.models import Session, SessionStatus

from . import clashes, times

NO_HOURS_NOTE = 'No working hours set for this tutor.'


def free_time(hours, day, busy):
    """Pure: (working, busy, free) Interval lists for `day`, from the
    tutor's WorkingHours rows `hours` and `busy` (start, end) pairs."""
    working = times.merge(times.Interval(h.start_time, h.end_time) for h in hours if h.weekday == day.weekday())
    busy = times.merge(times.Interval(a, b) for a, b in busy)
    return working, busy, times.subtract(working, busy)


def free_slots(tutor, week_start):
    """For each day of the week starting at `week_start` (a Monday):
    {weekday, date, working: [...], busy: [...], free: [...]}, each list
    of {start_time, end_time} ("HH:MM"), merged and sorted.

    Busy time is every session that is not cancelled (clashes.busy_on).
    Busy time partly outside working hours only takes away the part
    inside them."""
    hours = list(tutor.working_hours.all())
    days = []
    for offset in range(7):
        day = week_start + timedelta(days=offset)
        working, busy, free = free_time(hours, day, [(b.start, b.end) for b in clashes.busy_on(tutor, day)])
        days.append(
            {'weekday': day.weekday(), 'date': day, 'working': _out(working), 'busy': _out(busy), 'free': _out(free)}
        )
    return days


def _out(intervals):
    return [{'start_time': times.fmt_time(i.start), 'end_time': times.fmt_time(i.end)} for i in intervals]


def _minutes(clock):
    return clock.hour * 60 + clock.minute


def _clock(minutes):
    return time(minutes // 60, minutes % 60)


def start_times(free, length, step):
    """Pure: (start, end) pairs on `step`-minute boundaries where a lesson
    of `length` minutes fits wholly inside one free interval."""
    found = []
    for block in free:
        lo, hi = _minutes(block.start), _minutes(block.end)
        start = -(-lo // step) * step  # first boundary at or after lo
        while start + length <= hi:
            found.append((_clock(start), _clock(start + length)))
            start += step
    return found


def move_options(session, date_from, date_to, step_minutes=30, moment=None):
    """Free times to move `session` to, from `date_from` to `date_to`
    inclusive. Each has the session's length, lies inside the tutor's
    working hours, overlaps none of the tutor's or the student's other
    non-cancelled lessons (touching edges are fine), starts after
    `moment`, is not after the confirmed end date and is not the
    session's current time.

    Returns {'length_minutes', 'days': [{'date', 'times': [{'start',
    'end'}]}]} with empty days left out, plus 'note' when the tutor has
    no working hours at all."""
    moment = moment or times.now()
    ss = session.student_subject
    tutor = ss.tutor
    length = times.minutes_between(session.start_time, session.end_time)
    hours = list(tutor.working_hours.all())
    result = {'length_minutes': length, 'days': []}
    if not hours:
        result['note'] = NO_HOURS_NOTE
        return result

    last = date_to
    if ss.confirmed_end_date is not None:
        last = min(last, ss.confirmed_end_date)
    first = max(date_from, moment.date())
    if last < first:
        return result

    rows = (
        Session.objects.filter(Q(student_subject__tutor=tutor) | Q(student_subject__student=ss.student))
        .filter(date__gte=first, date__lte=last)
        .exclude(status=SessionStatus.CANCELLED)
        .exclude(pk=session.pk)
        .values_list('date', 'start_time', 'end_time')
    )
    busy_by_day = {}
    for day, start, end in rows:
        busy_by_day.setdefault(day, []).append((start, end))

    for day in times.daterange(first, last):
        _working, _busy, free = free_time(hours, day, busy_by_day.get(day, ()))
        offered = [
            {'start': times.fmt_time(a), 'end': times.fmt_time(b)}
            for a, b in start_times(free, length, step_minutes)
            if times.at(day, a) > moment and (day, a, b) != (session.date, session.start_time, session.end_time)
        ]
        if offered:
            result['days'].append({'date': day, 'times': offered})
    return result
