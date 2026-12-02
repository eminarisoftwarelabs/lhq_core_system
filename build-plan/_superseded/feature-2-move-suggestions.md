# Feature 2 addition: suggest free times when moving a session

Build this **after** `feature-2-simplify-sessions.md` is done (it relies on the reworked clash checks). Commit to the existing branch `task-2-timetable-sessions` and push. The open PR updates by itself. No new branch or PR.

## Why

Moving a session today means guessing a date and time, then getting a clash warning back. The move screen should instead offer times that already work for both the tutor and the student.

## Decisions (Eddie)

1. When moving a session, the screen lists free times, grouped by day, for the next two weeks, with an option to see further ahead.
2. A time is offered only if it is inside the tutor's working hours, the tutor has no other lesson then, the student has no other lesson then, and it is in the future.
3. Each offered time has the same length as the session being moved.
4. Picking a time by hand stays possible, with the clash check shown live before submitting.
5. Same flow for admin (moves directly) and tutors (sends a request for approval). A reason is still required.

## Design

### Backend (`academics/scheduling/`, business rules in services, not views)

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

### Frontend (move dialog in `SessionPanel` and the tutor's request dialog)

1. Opening Move shows **Suggested times**: day headings ("Tue 1 Dec") with the free start times as selectable buttons ("14:00", "15:30"). The lesson length is shown once at the top ("60 minute lesson").
2. Selecting a time highlights it and shows "Move to Tue 1 Dec, 14:00 to 15:00". The reason field and submit button sit below.
3. **Show next week** loads the following 7 days (stop at 28 days ahead).
4. Empty state: "No free times in the next two weeks." with Show next week and Pick another time.
5. **Pick another time** reveals the existing date and time inputs. After a short pause in typing (about 400ms), call `check-move` and show any warnings inline in plain words, before submit. Submitting with warnings: staff get the usual "Book anyway"; tutors cannot submit a clashing time.
6. Submit uses the existing endpoints: admin `POST /api/sessions/<id>/move/`, tutor `POST /api/sessions/<id>/change-requests/`. The submit button disables while saving.
7. Keyboard and screen reader friendly: time buttons are real buttons in a group per day, selected state via `aria-pressed`.
8. Tokens only, no hardcoded colours. Dark mode, contrast tests and mobile layout keep passing. Each new component gets a `.test.jsx`.

## Tests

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

## Done when

- Moving a session shows clash free suggestions for the next two weeks, and choosing one moves (admin) or requests the move (tutor) without any clash warning.
- Picking a time by hand shows warnings before submit.
- `uv run python manage.py test`, `npm test`, `npm run lint` and `npm run build` all pass.
- Committed to `task-2-timetable-sessions` and pushed.

## Later (not now)

When onboarding stores each student's availability (days, time window, notes), suggestions should also stay inside it.
