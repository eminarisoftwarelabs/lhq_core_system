# Feature 2 rework: create all sessions up front, edit moves in place, student clash check

Commit to the existing branch `task-2-timetable-sessions` and push. The open PR updates by itself. Do not create a new branch or a new PR.

## Why

Session generation uses a rolling four week window: a daily command, generation before reads, an "owed" budget with trimming, cancelled marker rows for moves, and a projected end date. A student subject always has a fixed number of planned sessions, so this is more machinery than the problem needs. It also causes a bug: moving a session to the same date and start time with a different end time returns a 500 (the cancelled original still holds the `unique_session_time` slot).

Simple is the goal: easier to debug and maintain.

## Decisions (Eddie)

Unchanged from the Feature 2 brief: what tutors and admin can do, the 24 hour logging window, the approval flow for move and cancel requests, clash warnings with "Book anyway" for staff, progress and end confirmation. Only the design underneath changes, plus one addition:

1. **All sessions are created up front.** When a student subject is created, all its planned sessions are created at once from the weekly slots.
2. **Changes adjust at the end.** A lesson that does not count (Not held, cancelled, missed log) gets one replacement session added after the current last one. Extra sessions are removed from the end.
3. **A move edits the session in place** (date, start, end). No cancelled copy, no new row.
4. **Expected end date is the date of the last counting session.** No projection.
5. **New: student clash check.** A student cannot be booked into two lessons at the same time without a warning, just like a tutor.

## Design

### The one rule: `rebalance(student_subject)`

A session **counts** if it is HELD, or SCHEDULED and not yet locked (locked = SCHEDULED and ended more than 24 hours ago). NOT_HELD, CANCELLED and locked sessions do not count.

`rebalance(ss)` makes the number of counting sessions equal `planned_sessions`:
- **Too few:** add sessions on the weekly pattern after the latest session of this student subject (never in the past, never after `confirmed_end_date` if set).
- **Too many:** delete the latest SCHEDULED sessions that are in the future and have no log history.
- Lock the student subject row (`select_for_update`) while doing it. Idempotent.

Call `rebalance` after: creating a student subject, changing its slots, logging or correcting a session, cancelling a session, `add_sessions`, `confirm_end`. This replaces `generate_sessions`, `regenerate`, the budget and `_trim`.

### Events

| Event | What happens |
|---|---|
| Student subject created | Create sessions from the slots starting at `start_date` until `planned_sessions` exist (via `rebalance`). Clash check every created date. |
| Logged Held | Nothing else. |
| Logged Not held | `rebalance` adds one at the end. |
| Admin corrects Not held to Held | `rebalance` removes one from the end. |
| Missed log (locked) | The daily command calls `rebalance`, which adds one at the end. |
| Moved (admin direct or approved request) | Update `date`, `start_time`, `end_time` of the same row. Set `slot` to null (marks it as a one-off so slot changes leave it alone). Clash check the new time. Write a SessionLogEvent "Moved from X to Y. Reason". Works for same-day time changes, which fixes the 500. |
| Cancelled in advance | Status CANCELLED with reason, then `rebalance` adds one at the end. |
| Weekly slot added, changed or removed | Delete future SCHEDULED sessions that still have a `slot` and no log history, then `rebalance` recreates them on the new pattern. Moved one-offs (`slot` null) and anything logged stay. |
| `add_sessions(n)` | `planned_sessions += n`, then `rebalance`. |
| `confirm_end(date)` | Set the date, delete SCHEDULED sessions after it, no `rebalance` beyond it. |

### Models and migration (one migration)

- Remove `Session.moved_from`. The move is recorded in SessionLogEvent; the API exposes `was_moved` (true if the session has a MOVE event) so the timetable can still colour it.
- Change `unique_session_time` to apply only to non-cancelled sessions (`condition=~Q(status='CANCELLED')`), so a cancelled lesson never blocks a new one at that time.

### Clashes (`scheduling/clashes.py`)

- Check against **real sessions only** (non-cancelled). Remove the "reserved weekly slots without a session" logic; with every session created up front it is not needed.
- For a new or changed weekly slot: work out the dates it would produce and check each against existing sessions.
- **Tutor clash** (exists): the tutor already teaches at an overlapping time.
- **Student clash** (new): the same student already has another lesson (any subject, any tutor) at an overlapping time. Message, for example: "Thoko already has IGCSE Mathematics with Mrs Phiri on Monday 30 November 16:00 to 17:00." Code `STUDENT_CLASH`.
- Same behaviour for both: HTTP 409 with the clashing items and a plain message; staff can resend with `allow_clash: true`; tutors cannot override (their move requests are refused). Touching edges are not a clash. `OUTSIDE_WORKING_HOURS` unchanged.
- Show student clashes in the existing ConflictNotice next to tutor clashes.

### Progress (`scheduling/progress.py`)

- Held count, sessions remaining (planned minus held), held hours, topics covered: unchanged.
- Expected end date: the date of the last counting session. Delete the forward-walking projection.
- `needs_end_confirmation`: unchanged.

### Commands

- Replace `generate_sessions` with `rebalance_sessions`: runs `rebalance` for every ACTIVE student subject (picks up missed logs) and closes student subjects whose confirmed end has passed. Safe to run daily. Update CLAUDE.md and the README commands.
- `remind_unlogged_sessions`: unchanged.
- Remove generation before timetable reads.

### Clean up

Delete code that only existed for the rolling window (budget, `_trim`, `regenerate`, reserved-slot clash logic, lazy generation, `moved_from` handling). Update `seed_dummy_data`, `fontend/BACKEND_API_BRIEF.md` and the frontend where it used `moved_from`.

## Tests

Keep the behaviour tests from Feature 2 that still apply and add:
- Creating a student subject with 24 planned sessions and two weekly slots creates exactly 24 sessions; expected end date is the 24th.
- Not held adds one at the end; correcting it to Held removes it again.
- A locked (missed log) session gets a replacement after `rebalance_sessions`.
- Cancel adds one at the end.
- Move to the same date and start time with a new end time works (the old 500).
- Move to another date edits the same row, writes a MOVE event, sets `was_moved`.
- Changing a slot rebuilds future pattern sessions but keeps logged and moved ones; the total still counts to planned.
- `add_sessions` and `confirm_end`.
- Student clash: booking a student into an overlapping lesson with another tutor returns 409 `STUDENT_CLASH`; staff override works; a tutor's move request into a student clash is refused.
- A cancelled session does not block a new session at the same time.

## Done when

- The behaviour in the Feature 2 brief still holds (its tests pass, adjusted only where they tested the old design).
- The tests above pass.
- `generate_sessions`, `moved_from` and the rolling window code are gone.
- `uv run python manage.py test`, `npm test`, `npm run lint` and `npm run build` all pass.
- Committed to `task-2-timetable-sessions` and pushed. The PR description gets a short "Rework" note and the manual steps (migrate, then `rebalance_sessions`, or reset the database and reseed).
