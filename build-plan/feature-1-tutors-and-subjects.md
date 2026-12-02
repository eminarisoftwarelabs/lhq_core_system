# Feature 1: Tutors and subjects

Branch: `task-1-tutors-subjects` off `v2-develop`, PR back into `v2-develop`. Backend and frontend.

## Why

Today a `Subject` is a name with one tutor attached, and topics are typed in by hand. In v2 a subject is a catalog entry with a level (for example "IGCSE Physics") and the official Cambridge topic list. Many tutors can teach a subject, and one tutor can teach many. Each tutor also has working hours. Later features use these to match students to tutors and to work out each tutor's free time, so this feature only builds the data and the screens to manage it.

## Decisions (Eddie)

1. **Clean start.** All existing data is test data. No data migration and no backwards compatibility with old subjects, topics or tutor links. Reshape the models freely. Developers reset their local database after this PR (document the steps in the PR).
2. **Tutor edits, admin approves.** A tutor proposes changes to their own subjects and working hours. The change is pending and the current values stay in force until an admin approves it. Admin can reject with a reason. Admin can also edit any tutor directly with no approval.
3. **Privacy.** A tutor sees only their own subjects, hours and change requests, never other tutors'.
4. **Pay.** Keep one `hourly_rate` per tutor, as now. (To be confirmed with Wanangwa; do not build per-subject rates.)
5. **Days.** Weekdays are 0 = Monday ... 6 = Sunday. The old Monday to Friday cap no longer applies to working hours.

## Backend

### academics

1. **`Level`**: `name` (unique), `order`, `year_groups` (JSON list of `YEAR_GROUP_CHOICES` values it covers), `is_active`. Seeded levels: "Primary (Year 6)" [6], "Lower Secondary (Years 7 to 9)" [7, 8, 9], "IGCSE" [10, 11], "A Level" [12, 13].
2. **`Subject`**: `level` (FK, required), `name`, `code` (Cambridge syllabus code, blank allowed), `has_paper` (true where Core and Extended apply: IGCSE Mathematics, Biology, Chemistry, Physics, Combined Science), `is_active`. Unique together `level` + `name`. Remove `Subject.tutor`.
3. **`Topic`**: `subject` (FK), `chapter`, `number` (syllabus number, blank allowed), `name`, `extended_only` (bool), `order`. Ordered by chapter order then `order`.
4. **Seed command** `uv run python manage.py seed_cambridge_topics`:
   - Reads `backend/academics/data/cambridge_topics.json`. Create it from Wanangwa's `topics.js` (Eddie supplies it; ask if missing): strip the `window.TOPICS =` prefix, keep the object as JSON.
   - Shape: `{ level: { subject: { code, years, skills?, topics: [...] } } }`. The `topics` array mixes three kinds of entry:
     - `{"group": "Number"}` starts a new chapter; plain strings after it are topics in that chapter.
     - `"Counting and sequences"` is a topic in the current chapter.
     - `{"t": "Number", "sub": [{"n": "1.17", "t": "Exponential growth and decay", "ext": true}]}`: `t` is the chapter, each `sub` item is a topic, `n` is its number, `ext: true` means Extended only.
   - Map the level names in the file to the seeded Level names above.
   - Idempotent: running it twice creates nothing new.

Existing code that relies on `Subject.tutor` (tutor's own subjects in `academics/views.py`, `assessments/services.py`, `accounts/views.py`, serializers, `core/management/commands/seed_dummy_data.py`) must switch to `TutorSubject`. Grep for others. Update `seed_dummy_data` to work with the new models.

### accounts

5. **`TutorSubject`**: `tutor` (FK TutorProfile), `subject` (FK). Unique together.
6. **`WorkingHours`**: `tutor`, `weekday` (0 to 6), `start_time`, `end_time`. Start before end. No overlapping blocks for the same tutor and day. A day can have several blocks (08:00 to 12:00 and 14:00 to 17:00).
7. **`TutorChangeRequest`**: `tutor`, `kind` (`SUBJECTS` or `WORKING_HOURS`), `proposed` (JSON: a list of subject ids, or a list of `{weekday, start_time, end_time}`), `note` (from the tutor), `status` (`PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`), `created_at`, `reviewed_by`, `reviewed_at`, `reject_reason`.
   - Only one PENDING request per tutor per kind. A new submission replaces (cancels) the old pending one.
   - Validate `proposed` on submit with the same rules as a direct edit.
   - Approving applies the change in one transaction: replace the tutor's TutorSubjects or WorkingHours with the proposed set. Re-validate at approval time.
8. **Business rules** in `accounts/services.py`: `submit_change`, `approve_change`, `reject_change`, `cancel_change`, `set_tutor_subjects`, `set_working_hours`. Also `tutor_can_take_new_students(tutor)`: true when the tutor is active, `is_available`, and has at least one subject and one working-hours block.
9. **Notification:** add a small `Notification` model in `core` (`recipient`, `message`, `link`, `created_at`, `read_at`). Notify staff on a new change request, and the tutor when it is approved or rejected.

### API (update `fontend/BACKEND_API_BRIEF.md`)

- `GET /api/levels/`
- `GET /api/subjects/?level=<id>` with `level`, `level_name`, `code`, `has_paper`. Staff responses also include `tutors` (id, name). Tutor responses do not list other tutors.
- `GET /api/subjects/<id>/topics/` grouped by chapter.
- `GET/PUT /api/tutors/<id>/subjects/` and `GET/PUT /api/tutors/<id>/working-hours/`: staff only for PUT (direct edit, no approval). A tutor may GET their own.
- `POST /api/tutors/me/change-requests/` (tutor submits), `GET /api/tutors/me/change-requests/`, `POST .../<id>/cancel/`.
- `GET /api/change-requests/?status=PENDING` staff only, with current and proposed values side by side. `POST /api/change-requests/<id>/approve/`, `POST .../<id>/reject/` with a reason.
- `GET /api/notifications/`, `POST /api/notifications/<id>/read/`.

## Frontend

1. **Subjects page:** grouped by level, showing code, the Core/Extended flag, and (staff only) the tutors who teach it.
2. **Subject detail:** topics grouped by chapter, with an "Extended" badge on extended-only topics.
3. **Tutor profile (staff view of a tutor):** "Subjects taught" (multi-select grouped by level) and "Working hours" (rows of day, start, end; add and remove). Saves directly. If the tutor has a pending change request, show it with Approve and Reject.
4. **My profile (tutor):** the same two sections, but saving submits a change request. Show "Pending approval" with the proposed values and a Cancel button until it is reviewed, and the reject reason if rejected.
5. **Warning** on a tutor with no subjects or no working hours: "Won't be suggested for new students until subjects and working hours are set."
6. **Change requests page** (staff, under Users or Onboarding): pending requests with tutor, kind, current versus proposed (highlight differences), note, Approve and Reject.
7. **Notifications:** a bell in the header with the unread count, a dropdown of recent items linking to the relevant page.

## Also in this PR

Update `CLAUDE.md`: the staging line should say the backend host is not decided yet and to test locally, and the "Design source of truth" section should say each feature arrives as a brief and to stop and ask when a brief is unclear (remove the reference to the Claude Docs spec, which you cannot open).

## Out of scope

Timetable and sessions (the approval rule for timetable changes comes with that feature), per-subject pay, matching students to tutors.

## Done when

- `seed_cambridge_topics` loads all four levels with chapters, numbers and extended-only flags, and running it twice adds nothing.
- Admin can set any tutor's subjects and hours directly.
- A tutor's change stays pending, does not affect their live data until approved, and is applied exactly on approval; rejection leaves live data unchanged.
- A tutor cannot see or change another tutor's subjects, hours or requests (tests).
- Overlapping working hours are rejected with a clear message.
- Tests cover models, the seed command, services, permissions, endpoints and new components. `uv run python manage.py test`, `npm test`, `npm run lint` and `npm run build` all pass.
- The PR description lists the steps to reset a local database and seed it.
