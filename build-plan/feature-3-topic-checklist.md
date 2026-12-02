# Feature 3: Topic checklist link and new tuition cards

Branch: `feature-3-topic-checklist` off `v2-develop`, PR back into `v2-develop`. Backend and frontend.

## Why

Onboarding starts when a parent or student fills in LHQ's topic checklist. Today it is a separate page in Wanangwa's tool that builds a WhatsApp message with an import link; if the parent never presses Send, LHQ gets nothing. In v2 the checklist is a public page of our app. Submitting saves it straight into the system as a **tuition card with status New**, and staff are notified.

This feature builds the public form and a read only view of New cards for staff. Feature 4 adds review (edit, Approve, Reject). Later features add tutor suggestions, requests and negotiation, then billing. Payment is what enrols a student.

Onboarding flow, for context:

1. Parent submits the checklist: a tuition card with status New (this feature).
2. Admin reviews and approves it: parent and student records are created or linked, the student is **not enrolled** (Feature 4).
3. Each subject goes through tutor suggestion, request, negotiation and confirmation (later features).
4. Quote, invoice, first payment: the student is enrolled and student subjects and sessions are created (billing).

## Reference

Wanangwa's `checklist.html`, `card.js` and `topics.js` (Eddie places them in `build-plan/reference/`; ask if missing) are the design reference for the steps, wording and mobile layout. Match his steps and wording where they make sense. Do **not** copy his storage, link encoding or WhatsApp sending; our form posts to the API.

## Decisions (Eddie)

1. **Topics: copy his checklist.** For each subject: what to cover is Some topics, The whole course, or Not sure yet. For Some topics: chapters open to show their topics, with "All of [chapter]" plus single topics; subjects without chapters are a flat tick list. Extended only topics are hidden when the paper is Core. The parent may also type extra topics not on the list, and add a short note per subject.
2. **Parent details.** Parent name, phone and relationship are required; email is optional.
3. **Availability.** Days (Monday to Sunday, at least one), one time window (from, to), place (At LHQ, Online, Either) and free text notes for exceptions.
4. **Submit saves straight into the system.** No WhatsApp step. Staff get an in-app notification. The parent sees a thank you screen.
5. **Catalog subjects only.** No typed in subjects. The subject list shows only active subjects for the chosen year's level.
6. **Years 5 to 13.** Year 5 uses the Primary (Year 6) subjects and topics, as his tool does.
7. **One public link for everyone,** protected by a hidden bot check and a submission limit. No per family links.
8. **The submission is the tuition card,** with status New. Nothing else (parent, student) is created in this feature.
9. **Records at approval, enrolment at payment** (Feature 4 onwards, for context only): approval creates or links the parent and student as not enrolled; the first payment enrols the student.

## Design

Simple beats clever. If anything here adds moving parts you think are unnecessary, or a decision is unclear, stop and ask before changing it.

### Backend: new app `onboarding`

1. **`TuitionCard`**
   - `status`: `NEW`, `APPROVED`, `REJECTED`. Default `NEW`. Only NEW is used in this feature.
   - `number`: blank in this feature. Feature 4 assigns `TC-0001` style numbers at approval, so rejected spam doesn't use up numbers.
   - Parent: `parent_name` (max 120), `parent_phone` (max 30), `parent_email` (blank allowed), `parent_relationship` (use the existing Guardianship relationship choices in `clients`).
   - Student: `student_name` (max 120), `year_group` (from `YEAR_GROUP_CHOICES`), `school` (max 150, blank), `exam_series` (max 40, blank).
   - Availability: `days` (JSON list of weekday numbers 0 to 6, 0 = Monday), `time_from`, `time_to`, `place` (`AT_LHQ`, `ONLINE`, `EITHER`), `notes` (max 1000, blank).
   - `parent` (FK clients.Parent, null) and `student` (FK clients.Student, null): empty in this feature, set by Feature 4.
   - `submitted_at`, `source_ip_hash` (salted hash of the IP, for rate limiting and abuse review; never store the raw IP).
   - Plain model fields, not a JSON payload, so Feature 4 can edit them directly.
2. **`CardSubject`**: `card` (FK), `subject` (FK academics.Subject), `paper` (`CORE`, `EXTENDED`, `NOT_SURE`, or blank when the subject has no paper), `cover` (`SELECTED`, `FULL`, `UNSURE`), `topics` (M2M academics.Topic), `custom_topics` (JSON list of strings, max 10, each max 120), `latest_grade` (A*, A to G, U, or blank), `grade_basis` (blank or one of: End of term results, Mid-term results, Mock exam, Class test, School report, Checkpoint results, My own estimate), `grade_month` (date, first of the month, null), `note` (max 500, blank). Unique together card and subject.
   - "All of a chapter" is stored as all that chapter's topics (only the Core ones when the paper is Core). The detail page shows "Whole chapter" when every allowed topic of a chapter is ticked.
3. **Year 5.** Check `YEAR_GROUP_CHOICES` includes Year 5 and add it if missing. Add 5 to the Primary level's `year_groups` in the seed data (and a data migration for existing databases), so Year 5 sees the Primary subjects. Stop and ask if adding Year 5 affects anything else.

### Public API (no login)

4. **`GET /api/public/checklist/catalog/`**: year groups offered (5 to 13), active levels with their `year_groups`, active subjects per level (id, name, code, has_paper), topics per subject (id, chapter, number, name, extended_only, order). Nothing else: no tutors, students, prices. Cache it.
5. **`POST /api/public/checklist/`**:
   - Its own permission class allowing only POST. No GET, list or detail on any public route.
   - Valid submission: always `201 {"status": "received"}`. Validation errors: `400` with field errors. Never reveal whether a student or parent already exists.
   - **Validation** (strict types, lengths, allowed values): required parent name, phone and relationship; student name and year (5 to 13); 1 to 10 subjects, no duplicates; each subject active and its level covering the year; paper only when the subject `has_paper`; topics belong to that subject; extended only topics rejected when paper is Core; when cover is SELECTED, at least one topic or custom topic; topics and custom topics ignored (cleared) when cover is FULL or UNSURE; at least one day; time window required with from before to; phone allows digits, spaces and a leading +, 9 to 15 digits; grade basis and month only with a grade.
   - **Bot check:** a hidden `website` field that must be empty, and `started_at` (when the page opened) at least 5 seconds before submit. Bots get the same 201 response but nothing is saved (log it).
   - **Rate limit:** DRF throttling scoped to this view, 5 submissions per hour per IP hash. Return 429.
   - **Size cap:** reject bodies over 20 KB.
   - Save the card and its subjects in one transaction.
6. **Staff notification:** on each saved card, notify Admin, Owner and System Admin users with the existing `core` Notification (`notify()`): "New topic checklist: {student name} ({year})", linking to the card. Keep it under 255 characters by design.

### Staff API (staff only; tutors have no access)

7. `GET /api/tuition-cards/?status=NEW` (list: id, status, student name, year, subjects count, parent name and phone, submitted_at) and `GET /api/tuition-cards/<id>/` (everything, with subjects, topics grouped by chapter, custom topics). Read only in this feature. Use the existing staff permission from `accounts/permissions.py`. Update `BACKEND_API_BRIEF.md`.

## Frontend

1. **Public page `/checklist`**: no login, no sidebar, LHQ branding, mobile first (large tap targets, bottom sheets for choices, like his checklist). Steps:
   1. **Parent:** name, phone, relationship, email (optional).
   2. **Student:** name, year (Year 5 to Year 13), exam series (the next four Cambridge series from today, plus "School exams only" and "Not sure"), school.
   3. **Subjects:** a multi select of subjects for the chosen year. Under each chosen subject: paper (only when `has_paper`), latest grade (optional), and when a grade is chosen, when (month, last 18 months) and where it came from.
   4. **Topics:** one section per subject, one open at a time. What to cover; for Some topics the chapter and topic checklist, "All of [chapter]", Extended badge, Core hides extended topics; typed extra topics; note.
   5. **When and where:** day buttons Mo to Su, time from and to, place.
   6. **Anything else:** notes, a review of everything, then **Submit**.
   - Changing the year keeps subjects that still exist at the new level and drops the others (confirm if topics were ticked).
   - Clear inline errors that scroll to the first problem.
   - Keep a draft in `localStorage` (wrapped in try/catch) so a refresh doesn't lose answers; clear it after a successful submit.
   - Thank you screen: "Thank you. LHQ will contact you shortly to confirm your tutor and times." Same for every submission. A "Start a new checklist" button.
   - Submit button disabled while sending.
2. **Staff: Tuition cards** (sidebar, under an Onboarding heading): list of cards with a **New** status badge (theme tokens, readable in light and dark), student, year, subjects count, parent phone, submitted time, newest first.
3. **Staff: Tuition card detail**, read only: parent, student, availability, notes, and a section per subject with paper, grade (with month and basis), what to cover, topics grouped by chapter ("Whole chapter" where all are ticked), custom topics and note. No actions yet.
4. The notification bell item opens the card.

## Security checklist (test each)

- Public endpoints accept only their documented methods; GET on `/api/public/checklist/` is 405.
- No public endpoint returns student, parent, tutor, timetable or billing data.
- Unknown subject or topic ids, a subject from the wrong level, extended topics with Core, more than 10 subjects, duplicates and oversize bodies are rejected.
- The rate limit returns 429 after 5 posts in an hour from the same IP.
- Honeypot and too fast submissions return 201 and save nothing.
- Tutors and anonymous users cannot reach the staff tuition card endpoints.

## Out of scope

Review, editing, Approve and Reject (Feature 4). Creating parents or students. Typed in subjects. Tutor suggestions and requests. Card PDF and sharing. Sending email or WhatsApp. The old v1 `enquiries` and `enrollments` apps stay untouched.

## Done when

- A parent can fill in the checklist on a phone for a Year 10 student with three subjects (one Core, with topics ticked; one Whole course; one Not sure), submit, and see the thank you screen.
- The card appears in the staff Tuition cards list as New, the detail page shows exactly what was submitted, and staff got a notification.
- A Year 5 student sees the Primary subjects.
- All security tests pass.
- `uv run python manage.py test`, `npm test`, `npm run lint` and `npm run build` all pass. The PR lists any manual steps (migrations, reseeding).
