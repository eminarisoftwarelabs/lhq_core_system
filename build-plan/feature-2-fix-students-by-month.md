# Fix: Students tab hierarchy and demo data by month

Same local branch (`task-2-timetable-sessions`). Small follow-up to `feature-2-followup-display.md`.

## Problem

1. On the Students tab the month heading is small grey text (14px, `--text-secondary`) and the names are larger and darker, so the names read as the main thing. The month must be the first thing the eye lands on, and the names clearly sit under it.
2. All demo students show under November. The existing rows got `enrolled_on` = migration day, and `seed_dummy_data` uses `get_or_create`, so the spread in `_seed_clients` never reaches rows that already exist.

## Frontend (`StudentsListPage.jsx`, `index.css`)

1. **Remove the "STUDENTS 7" title row count.** The page header already says Students. Keep the search box at the top of the card.
2. **Month heading is primary:**
   - Larger and bold (about 20px, weight 700), primary text colour (`--text-primary`), not secondary.
   - A thin divider or accent line under the heading (use an existing token, for example the brand accent or `--border`), so each month reads as a section.
   - The count becomes small muted text after the month: "7 students" (singular "1 student"), not a bare number.
3. **Names are secondary:**
   - Regular weight (400), normal body size, slightly indented under the heading.
   - Lighter row dividers than now.
4. **Spacing:** clearly more space between months than between names, so each month is a visible block.
5. Tokens only, no hardcoded colours. Keep dark mode, the contrast tests in `src/styles/*.test.js` and mobile layout passing. Update `StudentsListPage.test.jsx` (no title count; "7 students" text; headings are real headings in order).

## Seed data (`core/management/commands/seed_dummy_data.py`)

1. Spread demo students over **November, October, September and August**, about 3 to 4 per month.
2. Add enough new demo families and children (Malawian names, same shape as `PARENTS_AND_CHILDREN`, with subjects and learning mode) to reach that. Give a few of them student subjects too, so their student pages are not empty.
3. Set each demo child's enrolment month explicitly in its data (for example `'enrolled_months_ago': 2`, with a fixed day in that month, never in the future), rather than the running 17 day counter.
4. **Fix existing rows:** on every run, set `enrolled_on` for demo students to their seeded value (update, not only on create), so rerunning the command corrects the database without a reset. This only applies to the demo names in the seed file, never to other students.
5. Precious Zulu and Isaac Kanyenda (created through the enquiry flow) get an enrolment date in a past month as well.
6. Keep the command idempotent. Update `core/tests.py` for the new students and check that a second run changes nothing.

## Done when

- The Students tab shows November, October, September, August as bold section headings, newest first, each followed by its students' names, with "N students" in muted text.
- No count badge next to the card title.
- `uv run python manage.py seed_dummy_data` on the current database moves the demo students into the right months.
- `uv run python manage.py test`, `npm test`, `npm run lint` and `npm run build` all pass.
