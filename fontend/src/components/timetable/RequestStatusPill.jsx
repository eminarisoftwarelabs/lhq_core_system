import { CHANGE_STATUS_LABELS, CHANGE_STATUS_TONES } from '../../lib/sessions'

/** Pending, Approved, Rejected or Withdrawn. */
export function RequestStatusPill({ status }) {
  return <span className={`status-pill status-pill--${CHANGE_STATUS_TONES[status]}`}>{CHANGE_STATUS_LABELS[status]}</span>
}
