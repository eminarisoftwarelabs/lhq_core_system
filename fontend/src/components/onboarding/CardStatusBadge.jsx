import { CARD_STATUS_LABELS } from '../../lib/tuitionCards'

/** A tuition card's status as a pill: New, Approved or Rejected. */
export function CardStatusBadge({ status }) {
  return <span className={`status-pill status-pill--card-${status.toLowerCase()}`}>{CARD_STATUS_LABELS[status] ?? status}</span>
}
