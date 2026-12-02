# Feature 2: Timetable, sessions and session logging

Branch: `task-2-timetable-sessions` off `v2-develop`, PR back into `v2-develop`. Backend and frontend.

## Why

The master timetable is the single source of truth for who teaches whom, when. Tutors log every session, and those logs drive tutor hours (pay), sessions used (billing, later) and each student's progress through their subject. A tutor's free time is their working hours (Feature 1) minus their booked sessions, which later features use to match new students.

## Decisions (Eddie)

1. **Student subject.** The core record is one student taking one subject with one tutor: weekly session time(s), planned number of sessions, the student's topics, start date, and an end that is worked out from sessions remaining.
2. **Sessions link to real student records** (`clients.Student`) and show on the student's page. Until onboarding is built, admin creates students and student subjects by hand.
3. **Tutors log every session manually.** After a session ends it is Unlogged. The tutor marks it Held (optionally ticking topics covered) or Not held (reason required).
4. **24 hour window.** A tutor can log a session only until 24 hours after its end time. After that the system refuses, and the session counts as Not held (no pay, does not count as used). Admin can log or correct any session at any time, with a reason, and the change is recorded.
5. **End of a student subject.** Sessions remaining = planned sessions minus Held sessions. Expected end date = projected from remaining sessions and the weekly schedule, recalculated whenever a session is logged or the schedule changes. When remaining reaches zero, or all the student's topics are ticked, admin is prompted to confirm the last session date or add more sessions. The time only becomes free after the confirmed last session.
6. **One-off changes.** A single session can be moved (to another date and time) or cancelled in advance, with a reason. Tutors request it and admin approves; admin can change directly. The timetable updates when approved. Moves go through clash checks.
7. **Lesson plans are out of scope.** Leave the existing LessonPlan model, endpoints and screens untouched. They are revisited later.
8. **Tutors see only their own** sessions, students' subjects and requests.

## Backend

### Settings

- Set `TIME_ZONE = 'Africa/Blantyre'`. Session dates, end times and the 24 hour window are judged in local time.

### Models (academics, unless noted)

1. **`StudentSubject`**: `student` (FK clients.Student), `subject` (FK), `tutor` (FK TutorProfile), `topics` (M2M Topic; defaults to all the subject's topics on creation, admin can untick), `planned_sessions` (positive int), `session_minutes` (default 60), `mode` (`IN_PERSON`, `ONLINE`), `start_date`, `confirmed_end_date` (null until admin confirms), `status` (`ACTIVE`, `ENDED`, `CANCELLED`), `created_by`, `created_at`.
   - The tutor must teach the subject (TutorSubject). Unique: one ACTIVE row per student and subject.
2. **`TimetableSlot`** is rebuilt as the weekly pattern of a student subject: `student_subject` (FK), `weekday` (0 = Monday ... 6 = Sunday), `start_time`, `end_time`. A student subject can have several slots a week (for example Monday and Thursday). The tutor comes from the student subject. Replace the old OneToOne-per-subject model (clean start, no data to keep). Tutor and subject are read through `student_subject`.
3. **`Session`**: one dated occurrence. `student_subject`, `slot` (FK, null for a one-off), `date`, `start_time`, `end_time`, `status` (`SCHEDULED`, `HELD`, `NOT_HELD`, `CANCELLED`), `not_held_reason`, `topics_covered` (M2M Topic, limited to the student subject's topics), `logged_by`, `logged_at`, `moved_from` (self FK, null), `admin_note` (required when admin logs or corrects).
   - "Unlogged" is not stored: it is SCHEDULED with an end time in the past. "Locked" is not stored: it is SCHEDULED with an end time more than 24 hours ago, and is reported as Not held (missed log).
   - Unique: student_subject, date, start_time.
4. **Generation.** `generate_sessions(until)` creates SCHEDULED sessions from each active student subject's slots, from `start_date` (or today) up to `until`, idempotently. Stop generating once the projected sessions would exceed `planned_sessions` minus Held, or after `confirmed_end_date`. Run it when a student subject or slot is created or changed (regenerate future SCHEDULED sessions only; never touch past or logged ones), from a management command `generate_sessions` (default: four weeks ahead, safe to run daily), and lazily before timetable reads.
5. **`SessionLogEvent`**: history row for every log, correction, move and cancel: session, actor, from status, to status, reason or note, created_at.
6. **`SessionChangeRequest`** (tutor asks, admin approves): session, kind (`MOVE`, `CANCEL`), `new_date`, `new_start_time`, `new_end_time` (for moves), reason, status (`PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`), reviewed_by, reviewed_at, reject_reason. One pending request per session. Reuse the Feature 1 approval patterns and notifications.

### Services (`academics/services.py` or a new `sessions` module; business rules there, not in views)

- `find_clashes(tutor, date, start, end, exclude_session=None)`: overlapping sessions for that tutor on that date (not CANCELLED). Touching edges are not a clash. Also `find_slot_clashes(tutor, weekday, start, end, exclude_slot=None)` for weekly patterns.
- Creating or changing a slot or session that clashes returns HTTP 409 with the clashing items and a plain message (for example "Mr Banda already teaches IGCSE Physics on Monday 16:00 to 17:00"). Admin may resend with `allow_clash: true`. A time outside the tutor's working hours is the same kind of warning (`OUTSIDE_WORKING_HOURS`).
- `log_session(session, actor, held, reason, topic_ids)`: tutors only for their own sessions, only after the session's start time, and only until 24 hours after its end; otherwise refuse with a clear message ("The logging window closed 24 hours after the session. Ask admin to log it."). Admin may log any session at any time, with `admin_note` required. Not held needs a reason. Lock the session row (`select_for_update`) so two submits can't both apply.
- `progress(student_subject)`: held count, sessions remaining, held hours, topics covered of total (distinct topics ticked across Held sessions), expected end date (walk forward through the weekly slots from today, skipping already scheduled future sessions correctly, until remaining sessions are placed), and `needs_end_confirmation` (remaining is zero or all topics covered, and no confirmed end date).
- `confirm_end(student_subject, last_date, actor)` and `add_sessions(student_subject, count, actor)`, admin only.
- `request_session_change`, `approve_session_change`, `reject_session_change`, plus direct admin `move_session` and `cancel_session`. A move cancels the original occurrence (status CANCELLED, reason) and creates a one-off session at the new time with `moved_from` set. Clash-check moves.
- `free_slots(tutor, week_start)`: working hours minus that week's non-cancelled sessions, per weekday, merged. Unit-tested (no sessions, edges, back to back, split working hours, a session partly outside working hours).
- `tutor_hours(tutor, month)`: Held sessions and hours for the month, and an estimated amount at the tutor's `hourly_rate` (labelled an estimate; per-subject rates are not built).

### API (update `fontend/BACKEND_API_BRIEF.md`)

- `GET/POST /api/student-subjects/`, `GET/PATCH /api/student-subjects/<id>/` (staff write; tutors read their own). Includes slots and `progress`.
- `POST /api/student-subjects/<id>/slots/`, `PATCH/DELETE /api/slots/<id>/` (staff).
- `POST /api/student-subjects/<id>/confirm-end/`, `POST /api/student-subjects/<id>/add-sessions/` (staff).
- `GET /api/sessions/?from=&to=&tutor=&student=` (staff all; tutors own only).
- `POST /api/sessions/<id>/log/` `{held, reason?, topic_ids?, admin_note?}`.
- `POST /api/sessions/<id>/move/`, `/cancel/` (staff direct), `POST /api/sessions/<id>/change-requests/` (tutor), `GET /api/session-change-requests/?status=PENDING`, `POST .../<id>/approve/`, `.../<id>/reject/` (staff).
- `GET /api/tutors/<id>/free-slots/?week=YYYY-MM-DD`, `GET /api/tutors/<id>/hours/?month=YYYY-MM` (staff, or the tutor for themselves).
- `GET /api/students/<id>/subjects/` for the student page.

## Frontend

1. **Master timetable** (staff): a week view Monday to Sunday with week navigation. Filter by tutor, subject, student. Each session shows student, subject, time and a status colour (scheduled, held, not held, unlogged, cancelled, moved). Clicking opens the session.
2. **Session panel**: details, log actions, move and cancel (staff), history from SessionLogEvent. Clash warnings in plain words with "Cancel" and "Book anyway".
3. **Tutor dashboard**: today's sessions, and an "Unlogged" list with a countdown to each one's 24 hour deadline. Logging: Held or Not held, reason for Not held, tick topics covered (the student's topics, already-covered ones shown as done).
4. **Tutor timetable**: their own week with free time shaded. Request move or cancel on a future session (reason required); pending requests shown on the session.
5. **Student subjects** (staff): create one from a student's page or a list. Pick student, subject (grouped by level), tutor (only tutors who teach it), planned sessions, session length, mode, start date, weekly slots, and the topics (all ticked by default).
6. **Student page**: a section per subject with tutor, schedule, progress ("18 of 24 sessions, 9 of 12 topics"), expected end date, and a prompt to confirm the end or add sessions when due.
7. **Session change requests** (staff): pending list with current versus requested time, Approve and Reject.
8. **Tutor hours** (staff on a tutor's page, and the tutor on their own): held hours this month and the estimated amount.
9. **Reminder**: a notification to each tutor at the end of the day listing their unlogged sessions (management command `remind_unlogged_sessions`, safe to run daily; scheduling it on the server comes later).
10. Logging buttons and all submit buttons disable while a request is in flight.

## Fixes from the Feature 1 review (include in this PR)

1. **Double submit.** `submit_change` in `accounts/services.py` can raise an IntegrityError (shown as a server error) if a tutor submits twice at the same moment. Lock the tutor's row (`TutorProfile.objects.select_for_update().get(pk=...)`) at the start of `submit_change` so the second request waits and is then handled normally. Add a test. Also disable the submit buttons while saving on the profile screens.
2. **Cut-off notification text.** `notify()` cuts messages at 255 characters, so long rejection reasons are cut mid-sentence. Make rejection notifications short and complete, for example "Your working hours change was not approved. See My Profile for the reason.", and show the full reason on My Profile (already stored). Apply the same pattern to session change rejections. Keep all notification messages under 255 characters by design, not by cutting.

## Out of scope

Lesson plans, onboarding and matching students to tutors, billing and invoices, holidays and bulk closures, group capacity, sending email or WhatsApp.

## Done when

- Admin can create a student subject with two weekly slots, and future sessions appear on the master timetable and the student's page.
- A double booking for a tutor is flagged, and admin can override it.
- A tutor can log their own session within 24 hours of its end, cannot log another tutor's, cannot log before it starts, and is refused after 24 hours; admin can log it with a note (tests for each).
- Sessions remaining, topics covered and expected end date update after each log, and a Not held session pushes the end date back (tests).
- When sessions run out or all topics are covered, the end confirmation prompt appears; confirming frees the time after the last date.
- A tutor's move request changes nothing until approved; after approval the session shows at its new time, and a clashing move is flagged.
- Monthly held hours and the estimate are correct (tests).
- Feature 1 fixes are in, with tests.
- `uv run python manage.py test`, `npm test`, `npm run lint` and `npm run build` all pass. The PR lists any manual steps (database reset, running `generate_sessions`).
