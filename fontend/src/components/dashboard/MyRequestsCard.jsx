import { MessageSquareReply } from 'lucide-react'
import { Link } from 'react-router-dom'
import { toDateOnlyString } from '../../lib/dateWindow'
import { kindLabel } from '../../lib/sessions'
import { RequestStatusPill } from '../timetable/RequestStatusPill'
import { useRequests } from './useRequests'

// Decisions stay on the dashboard this long.
export const RECENT_DAYS = 14

// What admin said: the reason for a rejection, the note on an approval.
function answer(request) {
  const text =
    request.status === 'REJECTED' ? request.reject_reason : request.status === 'APPROVED' ? request.approval_note : ''
  return (text ?? '').split('\n')[0]
}

/**
 * A tutor's move and cancel requests: pending ones and those decided in
 * the last 14 days, newest first. Each row opens the request's page.
 */
export function MyRequestsCard({ reload = 0 }) {
  const today = new Date()
  const since = toDateOnlyString(new Date(today.getFullYear(), today.getMonth(), today.getDate() - RECENT_DAYS))
  const { requests, failed } = useRequests({ since }, reload)

  return (
    <section className="recent-enrollments" aria-label="My requests">
      <div className="recent-enrollments__header">
        <div className="recent-enrollments__title">
          <MessageSquareReply size={16} strokeWidth={1.75} aria-hidden="true" />
          <h2>My requests</h2>
        </div>
      </div>
      {!requests && !failed && <p className="recent-enrollments__status">Loading…</p>}
      {failed && <p className="recent-enrollments__status">Could not load your requests.</p>}
      {requests?.length === 0 && <p className="recent-enrollments__status">No recent requests.</p>}
      {requests?.length > 0 && (
        <ul className="session-list">
          {requests.map((request) => (
            <li key={request.id}>
              <Link to={`/timetable/requests/${request.id}`} className="session-row session-row--link">
                <span className="session-row__body">
                  <span className="session-row__title">
                    {kindLabel(request.kind)} · {request.subject.display_name}
                  </span>
                  <span className="session-row__sub">{request.student.name}</span>
                  {answer(request) && <span className="session-row__sub">{answer(request)}</span>}
                </span>
                <span className="session-row__end">
                  <RequestStatusPill status={request.status} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
