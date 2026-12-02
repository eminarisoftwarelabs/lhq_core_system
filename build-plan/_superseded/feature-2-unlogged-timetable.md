# Feature 2 addition: clickable unlogged count and clearer unlogged sessions on the timetable

Small change. Can be built before or after the other open Feature 2 briefs. Commit to the existing branch `task-2-timetable-sessions` and push. No new branch or PR.

## Why

The timetable toolbar shows "1 unlogged", but it is plain text: you cannot see which session it is. And unlogged sessions on the grid only get a light amber tint and left border, which is easy to miss next to scheduled (blue) sessions.

## Decisions (Eddie)

1. The "N unlogged" count is a button. Clicking it shows which sessions are unlogged, and clicking one opens that session.
2. Unlogged sessions stand out on the timetable in their own, stronger colour.

## Design

### Backend

1. `GET /api/sessions/` gains a filter `state=unlogged` (and `state=missed`): SCHEDULED sessions whose end time has passed, within the 24 hour window (unlogged) or past it (missed). Same scoping as now (staff all, tutors own only). Business rule lives with the existing state helpers (`scheduling/state.py`), not in the view.
2. Update `fontend/BACKEND_API_BRIEF.md`.

### Frontend (`TimetablePage.jsx`, `index.css`)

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

## Tests

- Backend: `state=unlogged` returns only ended SCHEDULED sessions within 24 hours; `state=missed` only those past it; a tutor gets only their own.
- Frontend: the count is a button; clicking lists the unlogged sessions; clicking a row opens the session panel for that session (including one from the previous week); "N missed" shows for staff only; an unlogged block has the unlogged class, icon and label.

## Done when

- Clicking "N unlogged" shows which sessions they are, and one click opens a session ready to log.
- Unlogged sessions are easy to tell apart from scheduled ones at a glance, in light and dark mode.
- `uv run python manage.py test`, `npm test`, `npm run lint` and `npm run build` all pass.
- Committed to `task-2-timetable-sessions` and pushed.
