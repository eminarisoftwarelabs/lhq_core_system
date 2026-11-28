"""How far a student subject has got, and when it is expected to end.
Everything here is computed on read; nothing is stored."""

from academics.models import SessionStatus, StudentSubjectStatus

from . import state, times


def expected_end_date(ss, sessions, moment):
    """The confirmed end once there is one; otherwise the date of the last
    counting session (Held, or Scheduled and still loggable). Every
    session exists up front, so there is nothing to project. None when
    nothing counts (no slots, or every session was cancelled)."""
    if ss.confirmed_end_date is not None:
        return ss.confirmed_end_date
    counting = [s.date for s in sessions if state.counts_towards_plan(s, moment)]
    return max(counting) if counting else None


def progress(ss, moment=None):
    """{held, not_held, planned, remaining, held_minutes, held_hours,
    topics_covered, topics_total, covered_topic_ids, expected_end_date,
    needs_end_confirmation, unlogged}.

    Reads ss.sessions / ss.topics through .all() so a caller's
    prefetch is used when there is one."""
    moment = moment or times.now()
    sessions = list(ss.sessions.all())
    topic_ids = {t.pk for t in ss.topics.all()}

    held = [s for s in sessions if s.status == SessionStatus.HELD]
    not_held = [
        s for s in sessions if s.status == SessionStatus.NOT_HELD or state.is_locked(s, moment)
    ]
    remaining = max(ss.planned_sessions - len(held), 0)
    covered = set()
    for s in held:
        covered.update(t.pk for t in s.topics_covered.all())
    covered &= topic_ids
    held_minutes = sum(times.minutes_between(s.start_time, s.end_time) for s in held)

    all_topics_done = bool(topic_ids) and covered == topic_ids
    return {
        'planned': ss.planned_sessions,
        'held': len(held),
        'not_held': len(not_held),
        'remaining': remaining,
        'unlogged': sum(1 for s in sessions if state.is_unlogged(s, moment)),
        'held_minutes': held_minutes,
        'held_hours': round(held_minutes / 60, 2),
        'topics_covered': len(covered),
        'topics_total': len(topic_ids),
        'covered_topic_ids': sorted(covered),
        'expected_end_date': expected_end_date(ss, sessions, moment),
        'needs_end_confirmation': (
            ss.status == StudentSubjectStatus.ACTIVE
            and ss.confirmed_end_date is None
            and (remaining == 0 or all_topics_done)
        ),
        'end_reason': ('SESSIONS_USED' if remaining == 0 else 'TOPICS_COVERED' if all_topics_done else None),
    }
