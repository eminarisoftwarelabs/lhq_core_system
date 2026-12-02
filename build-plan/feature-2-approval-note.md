# Feature 2 add-on: optional admin note when approving a request

Commit to the existing branch `task-2-timetable-sessions` and push. The open PR updates by itself. No new branch or PR.

Two parts: session change requests (Part A) and tutor profile change requests from Feature 1, for subjects and working hours (Part B). Same idea in both.

## Why

Sometimes admin approves a tutor's request but wants to say something, for example "Approved this time, but please give at least 48 hours' notice." Today only rejections carry a message.

## Decisions (Eddie)

1. When approving a session change request or a tutor profile change request, admin can add a note. It is optional.
2. The tutor sees the note in the same places as a rejection reason: the notification leads to it, and the page that shows the request shows it.

## Part A: session change requests

### Backend

1. `SessionChangeRequest.approval_note` (TextField, blank). One migration. Keep `reject_reason` as it is.
2. `approve_session_change(change, actor, allow_clash=False, note='')`: store the stripped note. An empty note is fine.
3. `POST /api/session-change-requests/<id>/approve/` accepts an optional `note`. Include `approval_note` in the request list and detail responses.
4. The SessionLogEvent written on approval includes the note when there is one (for example "Moved from X to Y. Reason. Admin note: ...").
5. Notification to the tutor, short and complete (under 255 characters by design):
   - Without a note: as now.
   - With a note: "Your request to move Thoko's IGCSE Physics on Mon 30 Nov was approved, with a note from admin. Tap to read it." Link: `/timetable/requests/<id>`.
6. Update `fontend/BACKEND_API_BRIEF.md`.

### Frontend

1. **Approve** (on the request page and in the requests list): show an optional text box, "Add a note for the tutor (optional)", before confirming. Approving with it empty works as now. The submit button disables while saving. A clash on approval still shows the usual warning with "Book anyway", and the note is kept.
2. **Request page:** under "Admin's answer", show the note for approved requests, labelled "Note from admin". Nothing is shown when there is no note.
3. **Tutor dashboard "My requests" card:** for approved requests with a note, show its first line (as rejected requests show their reason).
4. **Session panel history** shows the note as part of the approval event.
5. Tokens only, no hardcoded colours. Tests next to each changed component.

## Part B: tutor profile change requests (subjects, working hours)

### Backend (`accounts`)

1. `TutorChangeRequest.approval_note` (TextField, blank). One migration. Keep `reject_reason`.
2. `approve_change(change, reviewer, note='')` in `accounts/services.py` stores the stripped note.
3. `POST /api/change-requests/<id>/approve/` accepts an optional `note`. Include `approval_note` wherever `reject_reason` is returned.
4. Notification, short and complete: without a note as now ("Your working hours change was approved."); with a note: "Your working hours change was approved, with a note from admin. See My Profile to read it." Link: My Profile, as now.

### Frontend

1. **Change requests page** (`ChangeRequestsPage.jsx`) and anywhere else admin approves a profile change: the same optional "Add a note for the tutor (optional)" box before confirming. Update `api.js` `approve(id, note)`.
2. **My Profile** (`TutorTeachingPanel.jsx`, `OwnRequestStatus`): today it shows a banner for Rejected and Pending only. Add an **Approved with a note** banner: "Your last change was approved", with "Note from admin: ..." underneath. Show it only when the latest request is approved and has a note, until the tutor's next change request. Approved without a note shows nothing, as now. Use the existing banner styles with a success tone from tokens.

## Tests

Part B:
- Approving a profile change with a note stores and returns it; the notification mentions the note; without a note nothing changes.
- My Profile shows the approved-with-note banner only when the latest request is approved with a note.

Part A:
- Approving with a note stores it, returns it in list and detail, adds it to the log event, and the tutor's notification says there is a note and links to the request page.
- Approving without a note behaves exactly as before.
- Frontend: the approve form sends the note when filled and omits it when empty; the request page and dashboard card show it only when present.

## Done when

- Admin can approve session change requests and profile change requests with or without a note.
- For session requests, the tutor reaches the note in one click from the notification or the dashboard. For profile changes, the note shows on My Profile.
- `uv run python manage.py test`, `npm test`, `npm run lint` and `npm run build` all pass.
- Committed to `task-2-timetable-sessions` and pushed.
