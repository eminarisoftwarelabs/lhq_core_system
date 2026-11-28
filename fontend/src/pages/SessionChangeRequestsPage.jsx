import { ClipboardCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { RequestActions } from '../components/timetable/RequestActions'
import { TimeCompare } from '../components/timetable/TimeCompare'
import { sessionChangeRequestsApi } from '../lib/api'
import { errorText } from '../lib/sessions'
import { formatStageAge } from '../lib/stageAge'
import { usePageTitle } from '../lib/usePageTitle'

function ageLabel(createdAt) {
  const age = formatStageAge(new Date(createdAt))
  return age === 'Just now' ? age : `${age} ago`
}

function RequestReview({ request, onReviewed }) {
  return (
    <div className="change-review">
      <TimeCompare request={request} />
      <p className="change-review__note">
        <span className="change-review__note-label">Reason from {request.tutor.name}:</span> {request.reason}
      </p>
      <RequestActions request={request} onReviewed={onReviewed} />
    </div>
  )
}

/** Staff queue of tutors' pending session move and cancel requests. */
export function SessionChangeRequestsPage() {
  usePageTitle('Session requests')
  const [requests, setRequests] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelled = false
    sessionChangeRequestsApi
      .list({ status: 'PENDING' })
      .then((res) => {
        if (!cancelled) setRequests(res)
      })
      .catch((err) => {
        if (!cancelled) setError(errorText(err, 'Could not load the requests.'))
      })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <div className="page">
      <section className="recent-enrollments directory-card">
        <div className="recent-enrollments__header">
          <div className="recent-enrollments__title">
            <ClipboardCheck size={16} strokeWidth={1.75} aria-hidden="true" />
            <h2>Session move and cancel requests</h2>
            {requests && <span className="onboarding-section__count">{requests.length}</span>}
          </div>
          <Link to="/timetable" className="button button--secondary button--compact">
            Back to timetable
          </Link>
        </div>

        {!requests && !error && <p className="recent-enrollments__status">Loading…</p>}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {requests && requests.length === 0 && (
          <div className="empty-state">
            <span className="empty-state__icon">
              <ClipboardCheck size={22} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <p>Nothing waiting for review.</p>
          </div>
        )}

        {requests?.map((request) => (
          <article
            key={request.id}
            className="change-card"
            aria-label={`${request.tutor.name}: ${request.kind === 'MOVE' ? 'move' : 'cancel'} ${request.subject.display_name}`}
          >
            <header className="change-card__header">
              <span className="change-card__tutor">{request.tutor.name}</span>
              <span className="stage-badge">{request.kind === 'MOVE' ? 'Move' : 'Cancel'}</span>
              <span className="form-note">
                {request.subject.display_name} · {request.student.name}
              </span>
              <span className="change-card__age">{ageLabel(request.created_at)}</span>
            </header>
            <RequestReview
              request={request}
              onReviewed={(updated) => setRequests((current) => current.filter((r) => r.id !== updated.id))}
            />
          </article>
        ))}
      </section>
    </div>
  )
}
