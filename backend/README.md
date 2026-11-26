# LHQ Backend

API-only Django backend. No server-rendered business views — everything
outside `/admin/` is JSON over Django REST Framework, meant to be consumed
by the separate frontend app (`../fontend`).

## Stack

- Django + Django REST Framework
- `djangorestframework-simplejwt` for auth (JWT access/refresh, no sessions/cookies)
- `django-cors-headers` for cross-origin requests from the frontend dev server
- `drf-spectacular` for OpenAPI schema + docs
- `python-decouple` for env-based settings
- SQLite for local dev, Postgres-ready via env vars (`psycopg2-binary`)

## Setup

```bash
cp .env.example .env
uv run python manage.py migrate
uv run python manage.py seed_cambridge_topics   # Cambridge subject catalog + topics, idempotent
uv run python manage.py seed_dummy_data         # optional demo data, idempotent
uv run python manage.py createsuperuser         # optional, for /admin/
uv run python manage.py runserver
```

Daily jobs (idempotent, safe to run more than once; not scheduled on a
server yet):

```bash
uv run python manage.py rebalance_sessions         # replace missed-log sessions at the end, end confirmed-ended subjects
uv run python manage.py remind_unlogged_sessions   # end of day: tell each tutor what they haven't logged
```

All dates and times are Lilongwe time (`TIME_ZONE = 'Africa/Blantyre'`).

`seed_cambridge_topics` reads `academics/data/cambridge_topics.json`. To
build that file from Wanangwa's `topics.js`:

```bash
uv run python manage.py seed_cambridge_topics --from-js /path/to/topics.js
```

## Endpoints

- `GET /api/health/` — liveness check, no auth required
- `POST /api/auth/login/` — `{email, password}` → `{access, refresh, user}`
- `POST /api/auth/logout/` — `{refresh}`, requires `Authorization: Bearer <access>`, blacklists the refresh token
- `POST /api/auth/token/refresh/` — `{refresh}` → `{access, refresh}` (rotates the refresh token)
- `POST /api/auth/setup-password/` — new-hire password setup, token from the onboarding email
- `GET /api/me/`, `/api/users/` — require `Authorization: Bearer <access>`
- `GET /api/students/{id}/assessments/` — a student's assessment record (tutors' academic and behavioural comments), newest first; `?category=ACADEMIC|BEHAVIOURAL`, `?subject=<id>`. Staff: any student. Tutor: only a student they currently teach, else 404
- `POST /api/students/{id}/assessments/` — `{subject, category, comment}`; only a tutor who teaches `subject`, and only for a student actively enrolled in it. Append-only: no edit or delete
- `GET /api/overview/` — company overview for the Owner dashboard: counts, money, six-month enrollment trend, onboarding funnel; `?period=this_month|last_month|this_year`. Owner and SYS_ADMIN only (403 for Admin and Tutor)
- `GET /api/levels/`, `GET /api/subjects/`, `GET /api/subjects/{id}/topics/` — the subject catalog by level and its syllabus by chapter. Staff responses list each subject's tutors; tutor responses do not
- `GET|PUT /api/tutors/{id}/subjects/`, `GET|PUT /api/tutors/{id}/working-hours/` — a tutor's live subjects and hours. PUT is staff only and applies immediately
- `GET|POST /api/tutors/me/change-requests/`, `POST .../{id}/cancel/` — a tutor proposes new subjects or hours; nothing changes until approved
- `GET /api/change-requests/?status=PENDING`, `POST /api/change-requests/{id}/approve/`, `.../reject/` — staff review queue
- `GET /api/notifications/`, `POST /api/notifications/{id}/read/` — the caller's in-app notifications
- `GET|POST /api/student-subjects/`, `GET|PATCH .../{id}/`, `POST .../{id}/slots/`, `PATCH|DELETE /api/slots/{id}/`, `POST .../{id}/confirm-end/`, `.../add-sessions/`, `GET /api/students/{id}/subjects/` — a student taking a subject with a tutor, its weekly slots and progress (staff write)
- `GET /api/sessions/?from=&to=`, `GET /api/sessions/{id}/`, `POST .../log/`, `PUT .../plan/`, `POST .../move/`, `.../cancel/`, `.../change-requests/` — dated sessions: logging (24 hour window for tutors), topic plans, moves and cancels
- `GET /api/session-change-requests/`, `POST .../{id}/approve/`, `.../reject/`, `.../withdraw/` — tutors ask, staff decide
- `GET /api/tutors/{id}/free-slots/?week=`, `GET /api/tutors/{id}/hours/?month=` — free time, monthly held hours and estimated pay
- Full request and response shapes: `../fontend/BACKEND_API_BRIEF.md`, "Tutors and subjects" and "Timetable and sessions"
- `GET /api/schema/` — OpenAPI 3 schema
- `GET /api/docs/` — Swagger UI
- `GET /api/redoc/` — ReDoc
- `/admin/` — Django admin (the one HTML surface in this project)

## Auth

JWT, not sessions: `POST /api/auth/login/` returns a short-lived access
token (15 min) and a refresh token (7 days). Send the access token as
`Authorization: Bearer <token>` on every request; when it expires, exchange
the refresh token at `/api/auth/token/refresh/` for a new pair (refresh
tokens rotate on every use, and the old one is blacklisted —
`rest_framework_simplejwt.token_blacklist` is in `INSTALLED_APPS` for this).
No cookies, no CSRF token, no `CORS_ALLOW_CREDENTIALS` — bearer tokens
aren't sent automatically by the browser, so cross-origin requests from the
frontend carry no CSRF risk.

## Adding an API

New endpoints live in an app's `views.py` (DRF `APIView`/`ViewSet`, not
template views) and get wired up in that app's `urls.py`, then included
under `/api/` in `config/urls.py`. See `core/` for the minimal pattern.

## Tests

```bash
uv run python manage.py test
```
