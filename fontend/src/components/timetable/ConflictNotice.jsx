import { AlertTriangle, Ban, Clock, GraduationCap, History, UserRound } from 'lucide-react'
import { CONFLICT_KINDS } from '../../lib/sessions'

const KIND_ICONS = {
  CLASH: UserRound,
  STUDENT_CLASH: GraduationCap,
  OUTSIDE_WORKING_HOURS: Clock,
  PAST_TIME: History,
  NOT_POSSIBLE: Ban,
}

/** Each warning in plain words, tagged with its kind. */
export function ConflictList({ warnings }) {
  return (
    <ul className="conflict-notice__list">
      {warnings.map((warning) => {
        const Icon = KIND_ICONS[warning.code] ?? AlertTriangle
        const kind = CONFLICT_KINDS[warning.code]
        return (
          <li key={warning.message} className="conflict-notice__item">
            {kind && (
              <span className="conflict-notice__kind">
                <Icon size={12} strokeWidth={2.25} aria-hidden="true" />
                {kind}
              </span>
            )}
            <span>{warning.message}</span>
          </li>
        )
      })}
    </ul>
  )
}

/**
 * A booking conflict from the API (sessions.bookingConflict): each tutor
 * clash, student clash or working-hours warning in plain words, tagged
 * with its kind, with Cancel and - for staff - Book anyway, which resends
 * the same request with allow_clash.
 */
export function ConflictNotice({ conflict, busy = false, onCancel, onOverride }) {
  return (
    <div className="conflict-notice" role="alert">
      <p className="conflict-notice__title">
        <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
        {conflict.canOverride ? 'Check this booking' : 'This time is not free'}
      </p>
      <ConflictList warnings={conflict.warnings} />
      {!conflict.canOverride && <p className="form-note">Pick another time.</p>}
      <div className="conflict-notice__actions">
        <button type="button" className="button button--secondary button--compact" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        {conflict.canOverride && (
          <button type="button" className="button button--danger button--compact" onClick={onOverride} disabled={busy}>
            {busy ? 'Booking…' : 'Book anyway'}
          </button>
        )}
      </div>
    </div>
  )
}
