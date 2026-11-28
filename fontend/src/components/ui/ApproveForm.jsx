import { Check } from 'lucide-react'
import { useId } from 'react'

/**
 * The step between Approve and approving: an optional note for the tutor,
 * then Back or the confirm button. The note is held by the caller, so it
 * survives a clash warning.
 */
export function ApproveForm({ note, onNote, busy = false, submitLabel, onBack, onSubmit }) {
  const id = useId()
  return (
    <form
      className="change-review__approve"
      aria-label="Approve"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit()
      }}
    >
      <div className="field field--full">
        <label htmlFor={`${id}-note`}>Add a note for the tutor (optional)</label>
        <textarea id={`${id}-note`} rows={2} value={note} disabled={busy} onChange={(e) => onNote(e.target.value)} />
      </div>
      <div className="change-review__actions">
        <button type="button" className="button button--secondary button--compact" onClick={onBack} disabled={busy}>
          Back
        </button>
        <button type="submit" className="button button--compact" disabled={busy}>
          <Check size={14} strokeWidth={2.25} aria-hidden="true" />
          {busy ? 'Approving…' : submitLabel}
        </button>
      </div>
    </form>
  )
}
