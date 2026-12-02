# Feature 2 rework and additions (one build)

Build all three parts in this order, in one go, on the existing branch `task-2-timetable-sessions`. Commit (one commit per part is fine) and push. The open PR updates by itself. Do not create a new branch or a new PR.

Part 2 relies on the clash checks reworked in Part 1. Part 3 is independent. Run the full test suite and build after each part; all must pass at the end.

In the PR description, add a short "Rework" note covering the three parts and the manual steps (migrate, then `rebalance_sessions`, or reset the database and reseed).

## Part 1: Simplify sessions (create all up front, edit moves in place, student clash check)

### Why

Session generation uses a rolling four week window: a daily command, generation before reads, an "owed" budget with trimming, cancelled marker rows for moves, and a projected end date. A student subject always has a fixed number of planned sessions, so this is more machinery than the problem needs. It also causes a bug: moving a session to the same date and start time with a different end time returns a 500 (the cancelled original still holds the `unique_session_time` slot).

Simple is the goal: easier to debug and maintain.

### Decisions (Eddie)

Unchanged from the Feature 2 brief: what tutors and admin can do, the 24 hour logging window, the approval flow for move and cancel requests, clash warnings with "Book anyway" for staff, progress and end confirmation. Only the design underneath changes, plus one addition:

1. **All sessions are created up front.** When a student subject is created, all its planned sessions are created at once from the weekly slots.
2. **Changes adjust at the end.** A lesson that does not count (Not held, cancelled, missed log) gets one replacement session added after the current last one. Extra sessions are removed from the end.
3. **A move edits the session in place** (date, start, end). No cancelled copy, no new row.
4. **Expected end date is the date of the last counting session.** No projection.
5. **New: student clash check.** A student cannot be booked into two lessons at the same time without a warning, just like a tutor.

### Design

#### The one rule: `rebalance(student_subject)`

A session **counts** if it is HELD, or SCHEDULED and not yet locked (locked = SCHEDULED and ended more than 24 hours ago). NOT_HELD, CANCELLED and locked sessions do not count.

`rebalance(ss)` makes the number of counting sessions equal `planned_sessions`:
- **Too few:** add sessions on the weekly pattern after the latest session of this student subject (never in the past, never after `confirmed_end_date` if set).
- **Too many:** delete the latest SCHEDULED sessions that are in the future and have no log history.
- Lock the student subject row (`select_for_update`) while doing it. Idempotent.

Call `rebalance` after: creating a student subject, changing its slots, logging or correcting a session, cancelling a session, `add_sessions`, `confirm_end`. This replaces `generate_sessions`, `regenerate`, the budget and `_trim`.

#### Events

| Event | What happens |
|---|---|
| Student subject created | Create sessions from the slots starting at `start_date` until `planned_sessions` exist (via `rebalance`). Clash check every created date. |
| Logged Held | Nothing else. |
| Logged Not held | `rebalance` adds one at the end. |
| Admin corrects Not held to Held | `rebalance` removes one from the end. |
| Missed log (locked) | The daily command calls `rebalance`, which adds one at the end. |
| Admin logs a missed log session as Held (tutor gave evidence) | Admin note required. It now counts, so `rebalance` removes the replacement from the end. Counts in tutor hours. |
| Moved (admin direct or approved request) | Update `date`, `start_time`, `end_time` of the same row. Set `slot` to null (marks it as a one-off so slot changes leave it alone). Clash check the new time. Write a SessionLogEvent "Moved from X to Y. Reason". Works for same-day time changes, which fixes the 500. |
| Cancelled in advance | Status CANCELLED with reason, then `rebalance` adds one at the end. |
| Weekly slot added, changed or removed | Delete future SCHEDULED sessions that still have a `slot` and no log history, then `rebalance` recreates them on the new pattern. Moved one-offs (`slot` null) and anything logged stay. |
| `add_sessions(n)` | `planned_sessions += n`, then `rebalance`. |
| `confirm_end(date)` | Set the date, delete SCHEDULED sessions after it, no `rebalance` beyond it. |

#### Models and migration (one migration)

- Remove `Session.moved_from`. The move is recorded in SessionLogEvent; the API exposes `was_moved` (true if the session has a MOVE event) so the timetable can still colour it.
- Change `unique_session_time` to apply only to non-cancelled sessions (`condition=~Q(status='CANCELLED')`), so a cancelled lesson never blocks a new one at that time.

#### Clashes (`scheduling/clashes.py`)

- Check against **real sessions only** (non-cancelled). Remove the "reserved weekly slots without a session" logic; with every session created up front it is not needed.
- For a new or changed weekly slot: work out the dates it would produce and check each against existing sessions.
- **Tutor clash** (exists): the tutor already teaches at an overlapping time.
- **Student clash** (new): the same student already has another lesson (any subject, any tutor) at an overlapping time. Message, for example: "Thoko already has IGCSE Mathematics with Mrs Phiri on Monday 30 November 16:00 to 17:00." Code `STUDENT_CLASH`.
- Same behaviour for both: HTTP 409 with the clashing items and a plain message; staff can resend with `allow_clash: true`; tutors cannot override (their move requests are refused). Touching edges are not a clash. `OUTSIDE_WORKING_HOURS` unchanged.
- Show student clashes in the existing ConflictNotice next to tutor clashes.

#### Progress (`scheduling/progress.py`)

- Held count, sessions remaining (planned minus held), held hours, topics covered: unchanged.
- Expected end date: the date of the last counting session. Delete the forward-walking projection.
- `needs_end_confirmation`: unchanged.

#### Commands

- Replace `generate_sessions` with `rebalance_sessions`: runs `rebalance` for every ACTIVE student subject (picks up missed logs) and closes student subjects whose confirmed end has passed. Safe to run daily. Update CLAUDE.md and the README commands.
- `remind_unlogged_sessions`: unchanged.
- Remove generation before timetable reads.

#### Clean up

Delete code that only existed for the rolling window (budget, `_trim`, `regenerate`, reserved-slot clash logic, lazy generation, `moved_from` handling). Update `seed_dummy_data`, `fontend/BACKEND_API_BRIEF.md` and the frontend where it used `moved_from`.

### Tests

Keep the behaviour tests from Feature 2 that still apply and add:
- Creating a student subject with 24 planned sessions and two weekly slots creates exactly 24 sessions; expected end date is the 24th.
- Not held adds one at the end; correcting it to Held removes it again.
- A locked (missed log) session gets a replacement after `rebalance_sessions`.
- Admin then logs that locked session as Held (with a note): the replacement at the end is removed, the session counts in the tutor's held hours, and a SessionLogEvent records the correction.
- If every remaining session is already in the past or logged (nothing left to remove), the correction still saves and nothing else is deleted.
- Cancel adds one at the end.
- Move to the same date and start time with a new end time works (the old 500).
- Move to another date edits the same row, writes a MOVE event, sets `was_moved`.
- Changing a slot rebuilds future pattern sessions but keeps logged and moved ones; the total still counts to planned.
- `add_sessions` and `confirm_end`.
- Student clash: booking a student into an overlapping lesson with another tutor returns 409 `STUDENT_CLASH`; staff override works; a tutor's move request into a student clash is refused.
- A cancelled session does not block a new session at the same time.

### Done when

- The behaviour in the Feature 2 brief still holds (its tests pass, adjusted only where they tested the old design).
- The tests above pass.
- `generate_sessions`, `moved_from` and the rolling window code are gone.
- `uv run python manage.py test`, `npm test`, `npm run lint` and `npm run build` all pass.

## Part 2: Suggest free times when moving a session

### Why

Moving a session today means guessing a date and time, then getting a clash warning back. The move screen should instead offer times that already work for both the tutor and the student.

### Decisions (Eddie)

1. When moving a session, the screen lists free times, grouped by day, for the next two weeks, with an option to see further ahead.
2. A time is offered only if it is inside the tutor's working hours, the tutor has no other lesson then, the student has no other lesson then, and it is in the future.
3. Each offered time has the same length as the session being moved.
4. Picking a time by hand stays possible, with the clash check shown live before submitting.
5. Same flow for admin (moves directly) and tutors (sends a request for approval). A reason is still required.

### Design

#### Backend (`academics/scheduling/`, business rules in services, not views)

1. **`move_options(session, date_from, date_to, step_minutes=30)`** in a small new function next to `availability.py`:
   - Length = the session's current length (`end_time - start_time`).
   - For each day from `date_from` to `date_to`: take the tutor's working hours that day, remove the tutor's non-cancelled sessions and the student's non-cancelled sessions (all subjects, all tutors), ignoring the session being moved.
   - In what is left, offer start times on `step_minutes` boundaries (for example 14:00, 14:30) where the whole lesson fits. Touching edges are fine (a lesson may start when another ends).
   - Drop times that start before now, and days after the student subject's `confirmed_end_date` if one is set.
   - Drop the session's current time.
   - Reuse the existing free time logic (`free_slots`) rather than writing a second one; extend it so it can also subtract the student's lessons.
2. **`GET /api/sessions/<id>/move-options/?from=YYYY-MM-DD&to=YYYY-MM-DD`**
   - Default `from` = today, `to` = from + 13 days. Maximum range 28 days (400 if more).
   - Response: `{"length_minutes": 60, "days": [{"date": "2026-12-01", "times": [{"start": "14:00", "end": "15:00"}, ...]}, ...]}`. Days with no free time are left out.
   - Staff: any scheduled session. Tutor: only their own scheduled sessions (404 otherwise, same convention as now). 400 if the session is not SCHEDULED or has already started.
   - If the tutor has no working hours set, return empty `days` and `"note": "No working hours set for this tutor."`
3. **`POST /api/sessions/<id>/check-move/`** `{new_date, new_start_time, new_end_time}`: a dry run of the move checks. Saves nothing. Returns `200 {"ok": true}` or `200 {"ok": false, "warnings": [...]}` using the same warning items and messages as the 409 from a real move (tutor clash, student clash, outside working hours, past time). Same permissions as above.
4. Update `fontend/BACKEND_API_BRIEF.md`.

#### Frontend (move dialog in `SessionPanel` and the tutor's request dialog)

1. Opening Move shows **Suggested times**: day headings ("Tue 1 Dec") with the free start times as selectable buttons ("14:00", "15:30"). The lesson length is shown once at the top ("60 minute lesson").
2. Selecting a time highlights it and shows "Move to Tue 1 Dec, 14:00 to 15:00". The reason field and submit button sit below.
3. **Show next week** loads the following 7 days (stop at 28 days ahead).
4. Empty state: "No free times in the next two weeks." with Show next week and Pick another time.
5. **Pick another time** reveals the existing date and time inputs. After a short pause in typing (about 400ms), call `check-move` and show any warnings inline in plain words, before submit. Submitting with warnings: staff get the usual "Book anyway"; tutors cannot submit a clashing time.
6. Submit uses the existing endpoints: admin `POST /api/sessions/<id>/move/`, tutor `POST /api/sessions/<id>/change-requests/`. The submit button disables while saving.
7. Keyboard and screen reader friendly: time buttons are real buttons in a group per day, selected state via `aria-pressed`.
8. Tokens only, no hardcoded colours. Dark mode, contrast tests and mobile layout keep passing. Each new component gets a `.test.jsx`.

### Tests

Backend:
- Offers only times inside working hours, with the session's length.
- Leaves out times when the tutor has another lesson, and when the student has another lesson with a different tutor.
- Back to back with another lesson is offered (touching edges).
- Leaves out past times, the session's current time, and days after `confirmed_end_date`.
- Split working hours (for example 08:00 to 12:00 and 14:00 to 18:00) give times in both blocks, none across the gap.
- Tutor can get options for their own session only; another tutor's gets 404.
- Range over 28 days is refused.
- `check-move` returns the same warnings as a real move and changes nothing in the database.

Frontend:
- Suggested times render grouped by day; selecting one fills the summary; submit sends the right date and times.
- Show next week loads more days.
- Pick another time shows live warnings from `check-move`; tutors cannot submit a clashing time.

### Done when

- Moving a session shows clash free suggestions for the next two weeks, and choosing one moves (admin) or requests the move (tutor) without any clash warning.
- Picking a time by hand shows warnings before submit.
- `uv run python manage.py test`, `npm test`, `npm run lint` and `npm run build` all pass.

### Later (not now)

When onboarding stores each student's availability (days, time window, notes), suggestions should also stay inside it.

## Part 3: Clickable unlogged count and clearer unlogged sessions

### Why

The timetable toolbar shows "1 unlogged", but it is plain text: you cannot see which session it is. And unlogged sessions on the grid only get a light amber tint and left border, which is easy to miss next to scheduled (blue) sessions.

### Decisions (Eddie)

1. The "N unlogged" count is a button. Clicking it shows which sessions are unlogged, and clicking one opens that session.
2. Unlogged sessions stand out on the timetable in their own, stronger colour.

### Design

#### Backend

1. `GET /api/sessions/` gains a filter `state=unlogged` (and `state=missed`): SCHEDULED sessions whose end time has passed, within the 24 hour window (unlogged) or past it (missed). Same scoping as now (staff all, tutors own only). Business rule lives with the existing state helpers (`scheduling/state.py`), not in the view.
2. Update `fontend/BACKEND_API_BRIEF.md`.

#### Frontend (`TimetablePage.jsx`, `index.css`)

1. **The count covers all unlogged sessions, not just the week on screen** (a session from last Sunday can still be unlogged on Monday). Fetch it with `state=unlogged`, respecting the tutor filter if one is set.
2. **"N unlogged" becomes a button** (keep the amber warning look, add a chevron). Clicking opens a small dropdown panel listing each unlogged session:
   - Student, subject, tutor (staff only), day and time.
   - Time left to log, for example "Closes in 5 h" (same countdown wording as the tutor dashboard).
   - Clicking a row opens that session in the existing SessionPanel (navigating the grid to its week if needed), where it can be logged.
   - Closes on Escape, on clicking outside, and after choosing a row. Keyboard and screen reader friendly (`aria-expanded`, a real list of buttons).
3. **Staff also see "N missed"** next to it (red, same button and panel behaviour), for sessions past the 24 hour window that admin may need to correct. Tutors do not see this button.
4. **Unlogged blocks on the grid are clearly different from scheduled ones:**
   - Stronger amber fill (about 22% tint of `--status-unlogged` instead of 10%) and a full amber border, not only the left edge.
   - A small clock icon and the word "Unlogged" on the block (hidden in the compact block layout if there is no room, but the colour stays).
   - The legend swatch matches.
   - Missed sessions keep their red tone.
5. Tokens only (`--status-unlogged`, `--status-missed`), no hardcoded colours. Dark mode, contrast tests (`src/styles/*.test.js`) and mobile layout keep passing.

### Tests

- Backend: `state=unlogged` returns only ended SCHEDULED sessions within 24 hours; `state=missed` only those past it; a tutor gets only their own.
- Frontend: the count is a button; clicking lists the unlogged sessions; clicking a row opens the session panel for that session (including one from the previous week); "N missed" shows for staff only; an unlogged block has the unlogged class, icon and label.

### Done when

- Clicking "N unlogged" shows which sessions they are, and one click opens a session ready to log.
- Unlogged sessions are easy to tell apart from scheduled ones at a glance, in light and dark mode.
- `uv run python manage.py test`, `npm test`, `npm run lint` and `npm run build` all pass.
