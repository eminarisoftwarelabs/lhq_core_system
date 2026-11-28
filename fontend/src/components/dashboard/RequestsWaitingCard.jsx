import { ClipboardCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { dayAndTime, kindLabel } from '../../lib/sessions'
import { useRequests } from './useRequests'

function asked(request) {
  if (request.kind === 'MOVE') {
    return `Move to ${dayAndTime(request.new_date, request.new_start_time, request.new_end_time)}`
  }
  const { date, start_time: start, end_time: end } = request.current
  return `${kindLabel(request.kind)} ${dayAndTime(date, start, end)}`
}

/**
 * Move and cancel requests waiting for staff, each opening its page.
 * Shows nothing when there are none.
 */
export function RequestsWaitingCard() {
  const { requests, failed } = useRequests({ status: 'PENDING' })

  if (failed) {
    return (
      <section className="recent-enrollments" aria-label="Requests waiting">
        <p className="recent-enrollments__status">Could not load session requests.</p>
      </section>
    )
  }
  if (!requests?.length) return null

  return (
    <section className="recent-enrollments" aria-label="Requests waiting">
      <div className="recent-enrollments__header">
        <div className="recent-enrollments__title">
          <ClipboardCheck size={16} strokeWidth={1.75} aria-hidden="true" />
          <h2>Requests waiting</h2>
          <span className="onboarding-section__count">{requests.length}</span>
        </div>
        <Link to="/timetable/requests" className="recent-enrollments__date">
          View all
        </Link>
      </div>
      <ul className="session-list">
        {requests.map((request) => (
          <li key={request.id}>
            <Link to={`/timetable/requests/${request.id}`} className="session-row session-row--link">
              <span className="session-row__body">
                <span className="session-row__title">
                  {request.tutor.name} · {request.student.name}
                </span>
                <span className="session-row__sub">{request.subject.display_name}</span>
                <span className="session-row__sub">{asked(request)}</span>
              </span>
              <span className="session-row__end">
                <span className="stage-badge">{kindLabel(request.kind)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
