# Feature 2 add-on: timetable view options (day view, hour range)

Commit to the existing branch `task-2-timetable-sessions` and push. The open PR updates by itself. No new branch or PR. Frontend only.

## Why

The timetable always shows a full week from 07:00 to 21:00, so on most days there is a lot of empty space above the first lesson and after the last. Users want to focus.

## Decisions (Eddie)

1. **Default stays exactly as now:** week view, 07:00 to 21:00.
2. Option to **show only from where the sessions begin** (and end where they finish).
3. Option to **show only one day.**
4. Option to **show morning only or afternoon only.**

## Design (`TimetablePage.jsx`, `SessionWeekGrid.jsx`, `lib/timetableGrid.js`, `index.css`)

### Controls

Two small segmented controls in the timetable toolbar, next to the existing week navigation:

1. **View:** `Week` (default) | `Day`
2. **Hours:** `All day` (default) | `Fit to lessons` | `Morning` | `Afternoon`

Both work together (for example Day + Morning). On phones they collapse into one "View options" dropdown.

### View: Day

- Shows one day as a single wide column, so session blocks have room for student, subject, tutor and status.
- Previous and Next move one day at a time; "Today" jumps to today. The date label reads "Tuesday 1 December 2026".
- Switching from Week to Day opens today if it is in the visible week, otherwise the Monday of that week. Switching back to Week shows the week containing that day.
- Filters (tutor, subject, student), the unlogged and missed buttons, and the session panel work the same.

### Hours

- **All day:** 07:00 to 21:00, as now (still stretching if a lesson falls outside, as now).
- **Fit to lessons:** the grid starts at the whole hour at or before the earliest lesson visible (in the shown week or day, after filters) and ends at the whole hour at or after the latest lesson's end. If nothing is visible, fall back to All day and show "No lessons in this period."
- **Morning:** 07:00 to 12:00.
- **Afternoon:** 12:00 to 21:00.
- A lesson that crosses 12:00 (for example 11:30 to 12:30) shows in both Morning and Afternoon, cut at the edge of the grid with a small marker that it continues.
- Cancelled sessions follow the same rules as now.
- Put the window calculation in `lib/timetableGrid.js` next to the existing whole-hour window logic, one function, unit tested.

### State

- Keep the choices in the page URL (for example `?view=day&date=2026-12-01&hours=fit`), so Back, refresh and shared links keep them. No URL parameters means the default (week, all day).
- The session deep link `/timetable?session=<id>` still works and opens that session's week or day.

### Rules

- Tokens only, no hardcoded colours. Dark mode, contrast tests (`src/styles/*.test.js`) and mobile layout keep passing.
- Controls are keyboard and screen reader friendly (radio group semantics or `aria-pressed`).

## Tests

- `lib/timetableGrid.js`: fit window for a single lesson, lessons across several days, a lesson ending on the half hour, no lessons (falls back), morning and afternoon windows, a lesson crossing 12:00.
- Page: default is week and all day with no URL parameters; switching to Day shows one day and day navigation works; Fit to lessons starts the grid at the first lesson's hour; Morning hides an afternoon-only lesson; the choices survive a reload via the URL; `?session=<id>` still opens the right session.

## Done when

- Opening the timetable looks exactly as it does now.
- Users can switch to one day, fit the hours to the lessons, or show only morning or afternoon, in any combination.
- `npm test`, `npm run lint` and `npm run build` all pass (and `uv run python manage.py test`, unchanged).
- Committed to `task-2-timetable-sessions` and pushed.
