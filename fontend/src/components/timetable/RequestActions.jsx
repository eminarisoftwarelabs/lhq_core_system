import { Check, X } from 'lucide-react'
import { useId, useState } from 'react'
import { sessionChangeRequestsApi } from '../../lib/api'
import { bookingConflict, errorText } from '../../lib/sessions'
import { useToast } from '../toast/useToast'
import { ConflictNotice } from './ConflictNotice'

/**
 * Staff's Approve and Reject for one pending request: approving a move
 * that now clashes asks for Book anyway; rejecting needs a reason.
 * `onReviewed` gets the updated request.
 */
export function RequestActions({ request, onReviewed }) {
  const id = useId()
  const { showToast } = useToast()
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [conflict, setConflict] = useState(null)

  async function approve(allowClash = false) {
    setBusy(true)
    setError(null)
    try {
      const updated = await sessionChangeRequestsApi.approve(request.id, allowClash)
      showToast('Request approved')
      onReviewed(updated)
    } catch (err) {
      const found = bookingConflict(err)
      if (found) setConflict(found)
      else setError(errorText(err, 'Could not approve this request.'))
      setBusy(false)
    }
  }

  async function reject(event) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const updated = await sessionChangeRequestsApi.reject(request.id, reason)
      showToast('Request not approved')
      onReviewed(updated)
    } catch (err) {
      setError(errorText(err, 'Could not reject this request.'))
      setBusy(false)
    }
  }

  return (
    <>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {conflict && (
        <ConflictNotice conflict={conflict} busy={busy} onCancel={() => setConflict(null)} onOverride={() => approve(true)} />
      )}
      {!conflict &&
        (rejecting ? (
          <form className="change-review__reject" onSubmit={reject}>
            <div className="field field--full">
              <label htmlFor={`${id}-reason`}>Reason (the tutor sees this)</label>
              <textarea id={`${id}-reason`} rows={2} value={reason} required onChange={(e) => setReason(e.target.value)} />
            </div>
            <div className="change-review__actions">
              <button type="button" className="button button--secondary button--compact" onClick={() => setRejecting(false)} disabled={busy}>
                Back
              </button>
              <button type="submit" className="button button--danger button--compact" disabled={busy || !reason.trim()}>
                {busy ? 'Rejecting…' : 'Reject request'}
              </button>
            </div>
          </form>
        ) : (
          <div className="change-review__actions">
            <button type="button" className="button button--secondary button--compact" disabled={busy} onClick={() => setRejecting(true)}>
              <X size={14} strokeWidth={2} aria-hidden="true" />
              Reject
            </button>
            <button type="button" className="button button--compact" disabled={busy} onClick={() => approve(false)}>
              <Check size={14} strokeWidth={2.25} aria-hidden="true" />
              {busy ? 'Approving…' : 'Approve'}
            </button>
          </div>
        ))}
    </>
  )
}
