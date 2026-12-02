# Feature 2 polish: move times as dropdowns, one click to a request's outcome

Commit to the existing branch `task-2-timetable-sessions` and push. The open PR updates by itself. No new branch or PR.

## Why

1. Suggested move times show as many buttons, which takes a lot of space.
2. When admin approves or rejects a tutor's move or cancel request, the tutor has to go and find the session to see the outcome and the reason. Too many steps.

## Decisions (Eddie)

1. Suggested move times are picked from a dropdown list, not buttons.
2. A request's outcome shows on the dashboard and in the notification. Clicking either goes straight to the message (the request and admin's answer). The same applies to admin for new requests.

## Design

### 1. Dropdowns for suggested times (move dialog in `SessionPanel` and the tutor's request dialog)

- Replace the time buttons with **two dropdowns** (native `<select>`, good on phones and for screen readers):
  1. **Day:** only days that have free times, with the count, for example "Tue 1 Dec (3 times)". The first day is preselected.
  2. **Time:** the free times for the chosen day, as "14:00 to 15:00". Changes when the day changes.
- The summary line stays: "Move to Tue 1 Dec, 14:00 to 15:00".
- **Show next week** adds the following days to the Day list (stop at 28 days ahead).
- Empty state, **Pick another time** with the live check, reason, and submit stay as they are.
- Update the dialog tests.

### 2. Request page, linked from notifications and the dashboard

**One page per request: `/timetable/requests/<id>`** (new route, `SessionChangeRequestDetailPage`):
- Status at the top in plain words: Pending, Approved, Rejected or Withdrawn.
- What was asked: Move or Cancel; student, subject, tutor; current time and requested time.
- Tutor's reason.
- Admin's answer: who, when, and the **full** rejection reason.
- **Open session** button (opens the session in the timetable panel).
- Staff viewing a pending request get Approve and Reject here (same actions and checks as the requests list). The tutor gets Withdraw while pending.
- Access: staff any request; a tutor only their own (404 otherwise).

**Backend:**
- `GET /api/session-change-requests/<id>/` returning everything above (same permission rules). Update `fontend/BACKEND_API_BRIEF.md`.
- Change notification links to point at the request page:
  - New request (to staff): `/timetable/requests/<id>`.
  - Approved, rejected (to the tutor): `/timetable/requests/<id>`.
  - Keep messages short and complete, for example "Your request to move Thoko's IGCSE Physics on Mon 30 Nov was not approved. Tap to see why." (under 255 characters by design).
- Admin direct moves and cancels (no request): link to the session itself, `/timetable?session=<id>` (the timetable opens that session's panel and week). Add this deep link to the timetable if it does not exist.

**Notification bell:** clicking a notification marks it read and goes to its link (already the case); with the new links that is one click to the message.

**Dashboards:**
- **Tutor dashboard:** a "My requests" card listing pending requests and those decided in the last 14 days, newest first: student, subject, Move or Cancel, status pill (Pending, Approved, Rejected), and for rejected the first line of the reason. Each row links to the request page. Empty: "No recent requests."
- **Admin dashboard:** a "Requests waiting" card listing pending requests (tutor, student, subject, Move or Cancel, requested time), each linking to the request page; "View all" links to the existing requests list. Hidden when there are none.
- Both use the existing list endpoint (add `?since=` or `?status=` filters if needed).

### Rules

- Tokens only, no hardcoded colours. Dark mode, contrast tests and mobile layout keep passing.
- Every new page and component gets a `.test.jsx`.

## Tests

- Backend: request detail returns the full reason; a tutor gets 404 for another tutor's request; notification links point to `/timetable/requests/<id>` for new, approved and rejected requests.
- Frontend: day and time dropdowns (choosing a day updates the times; submit sends the chosen time); request page shows status, times, both reasons and the right buttons per role; dashboard cards list the right requests and link to the request page; a notification click lands on the request page.

## Done when

- Moving a session: pick a day, then a time, from dropdowns.
- A tutor clicks the notification or the dashboard row and sees admin's answer and full reason in one click.
- Admin clicks a new request notification or dashboard row and can approve or reject on that page.
- `uv run python manage.py test`, `npm test`, `npm run lint` and `npm run build` all pass.
- Committed to `task-2-timetable-sessions` and pushed.
