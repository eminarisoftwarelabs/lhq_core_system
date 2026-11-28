import { Check, X } from 'lucide-react'
import { useId, useState } from 'react'
import { sessionChangeRequestsApi } from '../../lib/api'
import { bookingConflict, errorText } from '../../lib/sessions'
import { useToast } from '../toast/useToast'
import { ApproveForm } from '../ui/ApproveForm'
import { ConflictNotice } from './ConflictNotice'

/**
 * Staff's Approve and Reject for one pending request. Approving offers an
 * optional note first, and a move that now clashes asks for Book anyway
 * (the note is kept); rejecting needs a reason. `onReviewed` gets the
 * updated request.
 */
export function RequestActions({ request, onReviewed }) {
  const id = useId()
  const { showToast } = useToast()
  const [step, setStep] = useState(null) // 'approve' | 'reject' | null
  const [note, setNote] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [conflict, setConflict] = useState(null)

  async function approve(allowClash = false) {
    setBusy(true)
    setError(null)
    try {
      const updated = await sessionChangeRequestsApi.approve(request.id, allowClash, note)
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
      {!conflict && step === 'approve' && (
        <ApproveForm
          note={note}
          onNote={setNote}
          busy={busy}
          submitLabel="Approve request"
          onBack={() => setStep(null)}
          onSubmit={() => approve(false)}
        />
      )}
      {!conflict &&
        step !== 'approve' &&
        (step === 'reject' ? (
          <form className="change-review__reject" onSubmit={reject}>
            <div className="field field--full">
              <label htmlFor={`${id}-reason`}>Reason (the tutor sees this)</label>
              <textarea id={`${id}-reason`} rows={2} value={reason} required onChange={(e) => setReason(e.target.value)} />
            </div>
            <div className="change-review__actions">
              <button type="button" className="button button--secondary button--compact" onClick={() => setStep(null)} disabled={busy}>
                Back
              </button>
              <button type="submit" className="button button--danger button--compact" disabled={busy || !reason.trim()}>
                {busy ? 'Rejecting…' : 'Reject request'}
              </button>
            </div>
          </form>
        ) : (
          <div className="change-review__actions">
            <button type="button" className="button button--secondary button--compact" disabled={busy} onClick={() => setStep('reject')}>
              <X size={14} strokeWidth={2} aria-hidden="true" />
              Reject
            </button>
            <button type="button" className="button button--compact" disabled={busy} onClick={() => setStep('approve')}>
              <Check size={14} strokeWidth={2.25} aria-hidden="true" />
              Approve
            </button>
          </div>
        ))}
    </>
  )
}
