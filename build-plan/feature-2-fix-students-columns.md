# Fix: Students tab columns, collapsed older months, more demo data

Same local branch (`task-2-timetable-sessions`). Follows `feature-2-fix-students-by-month.md`, which is done. Keep the current look of month headings (bold, gold line, muted "N students") and names.

## Why

The list only grows downwards. With 20 to 30 students a month over a year it becomes a very long scroll while most of the width stays empty.

## Frontend (`StudentsListPage.jsx`, `index.css`)

1. **Names in columns inside each month.**
   - Use a CSS grid with auto-fill columns (minimum column width about 220px), so a wide screen gets 3 to 4 columns, a tablet 2, a phone 1. No fixed column count.
   - Fill order: across then down, alphabetical by name within the month.
   - Keep each name a link to the student page. Long names wrap, never overflow.
   - Row dividers: keep them subtle; in the grid, a thin bottom border per name cell is fine.
2. **Collapse older months.**
   - The current month and the previous month are open by default. Older months are closed and show only the heading and "N students".
   - Clicking the heading (a real button, with a chevron that rotates) opens or closes that month. Keyboard and screen reader friendly (`aria-expanded`, `aria-controls`).
   - Open or closed state is kept while on the page; it does not need to be remembered between visits.
   - If only one or two months exist, they are all open.
3. **Search.** While a search is typed, every month that has a match opens automatically and months with no match are hidden. Clearing the search returns to the default (current and previous month open).
4. Tokens only, no hardcoded colours. Keep dark mode, contrast tests (`src/styles/*.test.js`) and mobile layout passing.
5. Update `StudentsListPage.test.jsx`: older months start closed and open on click; current and previous open; search opens matching months; names are in name order within a month.

## Seed data (`core/management/commands/seed_dummy_data.py`)

Add more demo students (Malawian names, same shape as the existing families, with year group, school, subjects and learning mode) so the layout can be tested:

| Month | Students |
|---|---|
| November 2026 (current) | about 24 |
| October 2026 | about 18 |
| September 2026 | about 10 |
| August 2026 | about 6 |
| July 2026 | about 4 |
| June 2026 | about 3 |

- Mix single children and families with two or three children.
- Give roughly one in three of the new students a student subject (spread across the existing demo tutors, `allow_clash=True` as now), so some student pages have content.
- Keep the explicit `enrolled_months_ago` per child, a fixed day in that month, never in the future, and keep updating `enrolled_on` for demo students on every run.
- Keep the command idempotent; update `core/tests.py` counts and the second-run check.

## Done when

- On a wide screen, November shows its names in 3 or 4 columns; on a phone, one column.
- November and October are open; September and older are closed with their counts, and open on click.
- Searching a name opens the month it is in.
- `uv run python manage.py seed_dummy_data` adds the new students into the right months on the current database.
- `uv run python manage.py test`, `npm test`, `npm run lint` and `npm run build` all pass.
