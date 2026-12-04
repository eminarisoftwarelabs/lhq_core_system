// Labels for tuition cards (staff views). Values match backend onboarding.models.

export const CARD_STATUS_LABELS = { NEW: 'New', APPROVED: 'Approved', REJECTED: 'Rejected' }
export const PLACE_LABELS = { AT_LHQ: 'At LHQ', ONLINE: 'Online', EITHER: 'Either' }
export const PAPER_LABELS = { CORE: 'Core', EXTENDED: 'Extended', NOT_SURE: 'Not sure' }
export const COVER_LABELS = { SELECTED: 'Some topics', FULL: 'The whole course', UNSURE: 'Not sure yet' }
export const RELATIONSHIP_LABELS = { MOTHER: 'Mother', FATHER: 'Father', GUARDIAN: 'Guardian', OTHER: 'Other' }

const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** [0, 2, 4] -> "Mon, Wed, Fri" */
export function daysText(days) {
  return (days ?? []).map((d) => DAY_SHORT[d]).join(', ')
}

/** [{label, from, to}] from the API -> "Mornings (08:00 to 12:00), Afternoons (12:00 to 17:00)" */
export function bracketsText(brackets) {
  return (brackets ?? []).map((b) => `${b.label} (${b.from} to ${b.to})`).join(', ')
}

/** The latest grade, or '' when none was given. */
export function gradeText(subject) {
  return subject.latest_grade ?? ''
}

/** The public checklist link for this site: "<origin>/checklist". */
export function checklistLink(origin) {
  return `${origin.replace(/\/+$/, '')}/checklist`
}

export function shareMessage(link) {
  return `Hello! Please fill in this short LHQ topic checklist so we know which subjects and topics you'd like help with. It takes about 3 minutes: ${link}`
}

/** WhatsApp's "choose a chat" link with the message filled in. */
export function whatsAppUrl(link) {
  return `https://wa.me/?text=${encodeURIComponent(shareMessage(link))}`
}
