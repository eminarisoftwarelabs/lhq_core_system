// Labels for tuition cards (staff views). Values match backend onboarding.models.

export const CARD_STATUS_LABELS = { NEW: 'New', APPROVED: 'Approved', REJECTED: 'Rejected' }
export const PLACE_LABELS = { AT_LHQ: 'At LHQ', ONLINE: 'Online', EITHER: 'Either' }
export const PAPER_LABELS = { CORE: 'Core', EXTENDED: 'Extended', NOT_SURE: 'Not sure' }
export const COVER_LABELS = { SELECTED: 'Some topics', FULL: 'The whole course', UNSURE: 'Not sure yet' }
export const RELATIONSHIP_LABELS = { MOTHER: 'Mother', FATHER: 'Father', GUARDIAN: 'Guardian', OTHER: 'Other' }

const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** [0, 2, 4] -> "Mon, Wed, Fri" */
export function daysText(days) {
  return (days ?? []).map((d) => DAY_SHORT[d]).join(', ')
}

/** '15:00:00' -> '15:00' */
export function hhmm(value) {
  return (value ?? '').slice(0, 5)
}

/** "C (Mock exam, Nov 2026)" */
export function gradeText(subject) {
  if (!subject.latest_grade) return ''
  const month = subject.grade_month ? `${MONTHS[Number(subject.grade_month.slice(5, 7)) - 1]} ${subject.grade_month.slice(0, 4)}` : ''
  const extra = [subject.grade_basis, month].filter(Boolean).join(', ')
  return extra ? `${subject.latest_grade} (${extra})` : subject.latest_grade
}
