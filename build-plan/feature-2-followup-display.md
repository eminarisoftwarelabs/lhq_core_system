# Feature 2 follow-up: how students and subjects are displayed

Work on the local Feature 2 branch (`task-2-timetable-sessions`), which is not pushed yet. These changes go into the same Feature 2 PR. Backend and frontend.

## Why

A student subject (one student, one subject, one tutor) is stored once and should be shown where it is useful: on the student's page and on the subject's page. A separate list of every student subject adds nothing. Admin tracks students by the month they enrolled, because session counts run from enrolment.

## Decisions (Eddie)

1. Remove the "Student subjects" sidebar item and its list page. Student subjects are created and managed only from the student's page. The backend model, API and services stay: only the standalone page goes.
2. The Students tab groups students by the month they enrolled, newest month first. Names only. Clicking a name opens the student page.
3. The enrolment month comes from the date the student enrolled (record created), not from any session or subject start date.
4. The subject page shows the subject's tutors, the students under each tutor, and their weekly times. It uses the existing subject roster, switched to read student subjects.
5. The Subjects tab shows thumbnails (cards) by default, with a switch to a list view.
6. Permissions stay as they are (`accounts/permissions.py` already matches the agreed roles). Admin, Owner and System Admin can all manage this data. Tutors see only their own data.
7. Lesson plans stay removed (Eddie approved this during the Feature 2 build). Do not bring them back.
8. The old v1 `enrollments` app stays for now. Billing, enquiries, overview and assessments still depend on it. It is retired later, when onboarding and billing are built. Do not remove or change it here.

## Backend

1. **`Student.enrolled_on`** (DateField). Set to today automatically on create. Staff can edit it (for students entered after the fact). Migration: existing rows get today's date (all current data is test data).
2. **Students list API**: include `enrolled_on`; support `ordering=-enrolled_on` (default), and keep the existing search. Grouping by month is done on the frontend from `enrolled_on`.
3. **Subject roster** (`GET /api/subjects/<id>/students/`, `clients.views.SubjectRosterView`): switch its source from v1 enrolments to ACTIVE student subjects for that subject.
   - Keep the existing response shape (a list of students) so `SubjectRoster.jsx` and `StudentAssessmentPage.jsx` keep working. Add, per item: `tutor` (`{id, name}`), `student_subject_id`, `mode` and `slots` (`[{weekday, start_time, end_time}]`). One item per student subject.
   - Staff see every student on the subject. A tutor sees only their own students on that subject (404 if they don't teach it, as now).
   - Update its tests, including a tutor not seeing another tutor's students.
4. Subjects list API: add `tutor_count` and `active_student_count` per subject (used by the thumbnail view; annotate in one query, no N+1).
5. Keep `/api/student-subjects/` and everything behind it (the create page and the student page use it).
6. Update `fontend/BACKEND_API_BRIEF.md`.

## Frontend

1. **Sidebar**: remove "Student subjects" (`navigation.js`), its route in `App.jsx`, `StudentSubjectsListPage.jsx` and its test. Keep `StudentSubjectCreatePage` and reach it from the student page's "Add subject" button.
2. **Students tab**:
   - Month headings, newest first ("November 2026", "October 2026", ...). Only months that have students. No future months.
   - Under each heading, a plain list of student names (link to the student page). Nothing else on the row.
   - Keep the existing search box. While searching, show matching names, still under their month headings.
   - Works with pagination or loads enough to fill whole months; a month must never be split across pages with a misleading count.
3. **Student page**, in this order:
   1. Header: name, student number, year group, school, phone, enrolled on.
   2. Subjects: one card per student subject with tutor, weekly times, mode, progress ("18 of 24 sessions, 9 of 12 topics"), expected end date, and the confirm end or add sessions prompt when due. "Add subject" button here (staff).
   3. Upcoming sessions: the next few across all their subjects.
   4. Guardians (as now).
   5. Session history: past sessions with status, collapsed by default.
   - Leave the old v1 Enrollments section as it is for now (decision pending).
4. **Subject page roster** (`SubjectRoster.jsx`): group the roster by tutor. Staff see a heading per tutor who teaches the subject (from the subject's tutor list), with that tutor's students, weekly times and mode underneath; a tutor with no students shows "No students yet". A tutor sees only their own students. Student names link to the student page.
5. **Subjects tab view switch**:
   - A toggle at the top: Thumbnails (default) and List.
   - Thumbnails: a grid of cards, grouped by level. Each card: subject name, level, Cambridge code, number of tutors, number of active students (counts for staff only). Clicking a card opens the subject page.
   - List: as it is today (grouped by level).
   - Remember the chosen view per browser (localStorage, wrapped in try/catch, falling back to Thumbnails).
   - Responsive: cards wrap to fewer columns on narrow screens.
   - Tutors get the same toggle; their "Mine" filter keeps working in both views.

## Housekeeping

- Add `.DS_Store` and `.claude/settings.local.json` to `.gitignore`. Do not commit them.

## Out of scope

Extra filters on Students or Subjects, lesson plans, removing v1 enrolments, billing, onboarding, dashboard alerts.

## Done when

- "Student subjects" is gone from the sidebar and its page no longer exists; adding and managing student subjects still works from the student page.
- Students tab shows students under their enrolment month, newest first, names only; clicking opens the student page.
- A new student gets `enrolled_on` = today; staff can change it and the student moves to the right month.
- Student page shows the sections above in order.
- A student subject created from the student page appears on that subject's roster under its tutor (test). A tutor sees only their own students there (test). The assessment page still loads its students.
- Subjects tab opens in Thumbnails, switches to List, and remembers the choice.
- `uv run python manage.py test`, `npm test`, `npm run lint` and `npm run build` all pass. List any manual steps (migration).
