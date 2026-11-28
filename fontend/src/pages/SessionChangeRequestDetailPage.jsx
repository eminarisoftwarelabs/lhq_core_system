import { CalendarClock, MessageSquareReply } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { RequestActions } from '../components/timetable/RequestActions'
import { RequestStatusPill } from '../components/timetable/RequestStatusPill'
import { TimeCompare } from '../components/timetable/TimeCompare'
import { useToast } from '../components/toast/useToast'
import { sessionChangeRequestsApi } from '../lib/api'
import { ApiError } from '../lib/apiClient'
import { formatDateTime } from '../lib/dateWindow'
import { errorText, kindLabel } from '../lib/sessions'
import { usePageTitle } from '../lib/usePageTitle'

function Answer({ request }) {
  const who = request.reviewed_by_name ?? 'Admin'
  const when = request.reviewed_at ? formatDateTime(new Date(request.reviewed_at)) : null
  if (request.status === 'PENDING') return <p>No answer yet.</p>
  if (request.status === 'CANCELLED') {
    return <p>This request was withdrawn, or the session changed before it was answered. Nothing was decided.</p>
  }
  return (
    <>
      <p>
        <strong>{request.status === 'APPROVED' ? 'Approved' : 'Rejected'}</strong> by {who}
        {when && ` on ${when}`}.
      </p>
      {request.status === 'REJECTED' && <p className="request-detail__text">{request.reject_reason}</p>}
      {request.status === 'APPROVED' && request.approval_note && (
        <>
          <p className="request-detail__label">Note from admin</p>
          <p className="request-detail__text">{request.approval_note}</p>
        </>
      )}
    </>
  )
}

function WithdrawButton({ request, onWithdrawn }) {
  const { showToast } = useToast()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  return (
    <div className="change-review">
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="change-review__actions">
        <button
          type="button"
          className="button button--secondary button--compact"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            setError(null)
            try {
              const updated = await sessionChangeRequestsApi.withdraw(request.id)
              showToast('Request withdrawn')
              onWithdrawn(updated)
            } catch (err) {
              setError(errorText(err, 'Could not withdraw the request.'))
              setBusy(false)
            }
          }}
        >
          {busy ? 'Withdrawing…' : 'Withdraw request'}
        </button>
      </div>
    </div>
  )
}

function RequestDetail({ id }) {
  const { user, isStaffLevel } = useAuth()
  const [request, setRequest] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelled = false
    sessionChangeRequestsApi
      .get(id)
      .then((res) => {
        if (!cancelled) setRequest(res)
      })
      .catch((err) => {
        if (cancelled) return
        setError(
          err instanceof ApiError && err.status === 404
            ? 'This request no longer exists.'
            : errorText(err, 'Could not load this request.'),
        )
      })
    return () => {
      cancelled = true
    }
  }, [id])

  const pending = request?.status === 'PENDING'
  const own = request && request.tutor.user_id === user?.id

  return (
    <div className="page">
      <section className="recent-enrollments directory-card" aria-label="Request">
        <div className="recent-enrollments__header">
          <div className="recent-enrollments__title">
            <MessageSquareReply size={16} strokeWidth={1.75} aria-hidden="true" />
            <h2>{request ? `${kindLabel(request.kind)} request` : 'Session request'}</h2>
          </div>
          <Link to={isStaffLevel ? '/timetable/requests' : '/'} className="button button--secondary button--compact">
            {isStaffLevel ? 'All requests' : 'Back to dashboard'}
          </Link>
        </div>

        {!request && !error && <p className="recent-enrollments__status">Loading…</p>}
        {error && (
          <p className="recent-enrollments__status" role="alert">
            {error}
          </p>
        )}

        {request && (
          <div className="request-detail">
            <div className="request-detail__summary" role="status" aria-label="Request status">
              <RequestStatusPill status={request.status} />
              <p className="request-detail__what">
                {kindLabel(request.kind)} {request.subject.display_name} with {request.student.name}
              </p>
            </div>
            <dl className="request-detail__facts">
              <dt>Student</dt>
              <dd>{request.student.name}</dd>
              <dt>Subject</dt>
              <dd>{request.subject.display_name}</dd>
              <dt>Tutor</dt>
              <dd>{request.tutor.name}</dd>
              <dt>Asked</dt>
              <dd>{formatDateTime(new Date(request.created_at))}</dd>
            </dl>
            <TimeCompare request={request} nowLabel={pending ? 'Now' : 'Session now'} />
            <div className="request-detail__block">
              <h3>Tutor&rsquo;s reason</h3>
              <p className="request-detail__text">{request.reason}</p>
            </div>
            <div className="request-detail__block">
              <h3>Admin&rsquo;s answer</h3>
              <Answer request={request} />
            </div>
            <Link className="button button--secondary button--compact request-detail__open" to={`/timetable?session=${request.session}`}>
              <CalendarClock size={14} strokeWidth={2} aria-hidden="true" />
              Open session
            </Link>
            {pending && isStaffLevel && (
              <div className="change-review">
                <RequestActions request={request} onReviewed={setRequest} />
              </div>
            )}
            {pending && !isStaffLevel && own && <WithdrawButton request={request} onWithdrawn={setRequest} />}
          </div>
        )}
      </section>
    </div>
  )
}

/**
 * /timetable/requests/<id>: one move or cancel request with its status,
 * what was asked, both reasons and the actions the viewer may take. Where
 * request notifications and dashboard rows lead.
 */
export function SessionChangeRequestDetailPage() {
  const { id } = useParams()
  const { key } = useLocation()
  usePageTitle('Session request')
  // Keyed on the visit too: clicking a notification for the request already
  // on screen loads it afresh.
  return <RequestDetail key={`${id}-${key}`} id={id} />
}
