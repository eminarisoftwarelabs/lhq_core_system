// Pure helpers for the public topic checklist (/checklist). The catalog
// shape is GET /public/checklist/catalog/: {year_groups, levels: [{id,
// name, year_groups, subjects: [{id, name, code, has_paper, topics: [{id,
// chapter, number, name, extended_only, order}]}]}], time_brackets: [{value,
// label, from, to}], form_token}.
//
// The form is one step per screen: STEPS are what the progress indicator
// shows; stepKeys() is the real order, with one extra "checklist-<id>"
// screen per Some topics subject inside the Topics step.

export const RELATIONSHIPS = [
  { value: 'MOTHER', label: 'Mother' },
  { value: 'FATHER', label: 'Father' },
  { value: 'GUARDIAN', label: 'Guardian' },
  { value: 'OTHER', label: 'Other' },
]

export const PAPERS = [
  { value: 'EXTENDED', label: 'Extended', hint: 'Grades A* to E, includes all Core topics' },
  { value: 'CORE', label: 'Core', hint: 'Grades C to G' },
  { value: 'NOT_SURE', label: 'Not sure', hint: 'Your tutor will check' },
]

export const COVERS = [
  { value: 'FULL', label: 'Whole course' },
  { value: 'SELECTED', label: 'Some topics' },
  { value: 'UNSURE', label: 'Not sure yet' },
]

export const GRADES = ['A*', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'U']

// The hours come from the catalog (the backend owns them); see bracketHours.
export const BRACKETS = [
  { value: 'MORNING', label: 'Morning' },
  { value: 'AFTERNOON', label: 'Afternoon' },
]

export const PLACES = [
  { value: 'AT_LHQ', label: 'At LHQ', hint: 'Area 47, Sector 4, Lilongwe' },
  { value: 'ONLINE', label: 'Online' },
  { value: 'EITHER', label: 'Either is fine' },
]

// 0 = Monday, like the backend.
export const DAYS = [
  { value: 0, short: 'Mo', label: 'Monday' },
  { value: 1, short: 'Tu', label: 'Tuesday' },
  { value: 2, short: 'We', label: 'Wednesday' },
  { value: 3, short: 'Th', label: 'Thursday' },
  { value: 4, short: 'Fr', label: 'Friday' },
  { value: 5, short: 'Sa', label: 'Saturday' },
  { value: 6, short: 'Su', label: 'Sunday' },
]

export const MAX_SUBJECTS = 10
export const MAX_CUSTOM_TOPICS = 10
export const DRAFT_KEY = 'lhq-topic-checklist-draft-v2'
// The server drops anything sent sooner than this after the page opened.
export const MIN_FILL_MS = 5000

export function blankChecklist() {
  return {
    parent: { name: '', phone: '', relationship: '', email: '' },
    student: { name: '', year: null, exam: '', school: '', schoolOther: false },
    subjects: [],
    days: [],
    brackets: [],
    place: '',
    notes: '',
    step: 'parent',
  }
}

/** A newly chosen subject: nothing decided yet, so the parent picks. */
export function blankSubject(id) {
  return { id, paper: '', cover: '', topics: [], custom: [], grade: '', note: '' }
}

// -- steps -----------------------------------------------------------------

/** What the progress indicator shows: always six. */
export const STEPS = [
  { key: 'parent', label: 'Parent' },
  { key: 'student', label: 'Student' },
  { key: 'subjects', label: 'Subjects' },
  { key: 'topics', label: 'Topics' },
  { key: 'when', label: 'When and where' },
  { key: 'review', label: 'Review' },
]

const CHECKLIST_PREFIX = 'checklist-'

/** The screen with one Some topics subject's checklist. */
export function checklistStep(id) {
  return `${CHECKLIST_PREFIX}${id}`
}

/** The subject id of a checklist screen, or null for any other step. */
export function checklistSubjectId(key) {
  return typeof key === 'string' && key.startsWith(CHECKLIST_PREFIX) ? Number(key.slice(CHECKLIST_PREFIX.length)) : null
}

/** Subjects set to Some topics, in the order they were chosen. */
export function selectedSubjects(state) {
  return state.subjects.filter((s) => s.cover === 'SELECTED')
}

/** Every screen in order, checklist screens included. */
export function stepKeys(state) {
  return [
    'parent',
    'student',
    'subjects',
    'topics',
    ...selectedSubjects(state).map((s) => checklistStep(s.id)),
    'when',
    'review',
  ]
}

/** {number, total, label} for the progress indicator; a checklist screen counts as Topics. */
export function progressOf(key) {
  const shown = checklistSubjectId(key) !== null ? 'topics' : key
  const index = Math.max(0, STEPS.findIndex((s) => s.key === shown))
  return { number: index + 1, total: STEPS.length, label: STEPS[index].label }
}

export function nextStep(state, key) {
  const keys = stepKeys(state)
  const i = keys.indexOf(key)
  return i < 0 ? keys[0] : keys[Math.min(i + 1, keys.length - 1)]
}

export function prevStep(state, key) {
  const keys = stepKeys(state)
  const i = keys.indexOf(key)
  return i <= 0 ? keys[0] : keys[i - 1]
}

/** Every subject set to the same cover ("Whole course for all"). */
export function setCoverForAll(state, cover) {
  return { ...state, subjects: state.subjects.map((s) => ({ ...s, cover })) }
}

/** "08:00 to 12:00" from the catalog, or '' if the catalog has no hours. */
export function bracketHours(catalog, value) {
  const b = catalog?.time_brackets?.find((x) => x.value === value)
  return b ? `${b.from} to ${b.to}` : ''
}

/** The next four Cambridge exam series from `today`, then the two others. */
export function examSeries(today = new Date()) {
  const year = today.getFullYear()
  const month = today.getMonth()
  const out = []
  for (let y = year; out.length < 4; y += 1) {
    if (y > year || month < 5) out.push(`May/June ${y}`)
    if (out.length < 4 && (y > year || month < 10)) out.push(`Oct/Nov ${y}`)
  }
  return [...out, 'School exams only', 'Not sure']
}

export function levelForYear(catalog, year) {
  return catalog?.levels.find((level) => level.year_groups.includes(year)) ?? null
}

export function subjectsById(catalog) {
  const map = new Map()
  for (const level of catalog?.levels ?? []) for (const s of level.subjects) map.set(s.id, s)
  return map
}

/** Topics a paper allows: Core hides Extended only topics. */
export function allowedTopics(subject, paper) {
  return subject.topics.filter((t) => !(paper === 'CORE' && t.extended_only))
}

/**
 * A subject's checklist as chapters, in syllabus order:
 * [{chapter, topics}]. One group with chapter '' is a flat list.
 */
export function chaptersOf(subject, paper) {
  const groups = []
  for (const topic of allowedTopics(subject, paper)) {
    const last = groups.at(-1)
    if (last && last.chapter === topic.chapter) last.topics.push(topic)
    else groups.push({ chapter: topic.chapter, topics: [topic] })
  }
  return groups
}

export function hasChapters(subject) {
  return subject.topics.some((t) => t.chapter)
}

/** 'all', 'some' or 'none' of `topics` in `ticked`. */
export function chapterState(topics, ticked) {
  const picked = topics.filter((t) => ticked.includes(t.id)).length
  if (picked === 0) return 'none'
  return picked === topics.length ? 'all' : 'some'
}

/** Ticks the whole chapter, or clears it if it was all ticked. */
export function toggleChapter(ticked, topics) {
  const ids = topics.map((t) => t.id)
  if (chapterState(topics, ticked) === 'all') return ticked.filter((id) => !ids.includes(id))
  return [...ticked, ...ids.filter((id) => !ticked.includes(id))]
}

export function toggleId(list, id) {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
}

/** Drops ticked topics the paper does not allow (Extended only, for Core). */
export function keepAllowed(entry, subject) {
  const allowed = new Set(allowedTopics(subject, entry.paper).map((t) => t.id))
  return { ...entry, topics: entry.topics.filter((id) => allowed.has(id)) }
}

/** "3 topics", "Whole course", ... for a subject's topic summary. */
export function topicSummary(entry) {
  if (entry.cover === 'FULL') return 'Whole course'
  if (entry.cover === 'UNSURE') return 'Not sure yet'
  if (entry.cover !== 'SELECTED') return 'Not chosen yet'
  const n = entry.topics.length + entry.custom.length
  if (!n) return 'Some topics, none ticked yet'
  return `${n} ${n === 1 ? 'topic' : 'topics'}`
}

/**
 * The year changed: keep subjects that exist (by name) at the new year's
 * level. Returns {subjects, dropped: [names], losesTopics} so the page can
 * confirm before throwing ticks away.
 */
export function remapForYear(catalog, state, year) {
  const before = levelForYear(catalog, state.student.year)
  const after = levelForYear(catalog, year)
  if (!state.subjects.length || (before && after && before.id === after.id)) {
    return { subjects: state.subjects, dropped: [], losesTopics: false }
  }
  const byId = subjectsById(catalog)
  const subjects = []
  const dropped = []
  let losesTopics = false
  for (const entry of state.subjects) {
    const old = byId.get(entry.id)
    const match = after?.subjects.find((s) => s.name === old?.name)
    const ticked = entry.topics.length > 0 || entry.custom.length > 0
    if (match) {
      // Topic lists differ between levels, so ticks cannot carry over.
      if (entry.topics.length) losesTopics = true
      subjects.push({ ...entry, id: match.id, paper: match.has_paper ? entry.paper : '', topics: [] })
    } else {
      dropped.push(old?.name ?? 'A subject')
      if (ticked) losesTopics = true
    }
  }
  return { subjects, dropped, losesTopics }
}

const PHONE_RE = /^\+?[0-9 ]+$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function phoneProblem(phone) {
  const value = phone.trim()
  const digits = (value.match(/\d/g) ?? []).length
  if (!value) return 'Please add a phone number.'
  if (!PHONE_RE.test(value) || digits < 9 || digits > 15) return 'Use digits only (a leading + is fine), 9 to 15 digits.'
  return null
}

/**
 * What stops the parent leaving this step, as {key: message} in screen
 * order, so the first key is the first problem on screen. Keys are element
 * ids on that screen.
 */
export function validateStep(state, catalog, key) {
  const errors = {}
  const byId = subjectsById(catalog)
  const name = (id) => byId.get(id)?.name ?? 'this subject'
  if (key === 'parent') {
    const p = state.parent
    if (!p.name.trim()) errors['parent-name'] = 'Please add your name.'
    const phone = phoneProblem(p.phone)
    if (phone) errors['parent-phone'] = phone
    if (!p.relationship) errors['parent-relationship'] = 'Please choose how you are related to the student.'
    if (p.email.trim() && !EMAIL_RE.test(p.email.trim())) errors['parent-email'] = 'Please check the email address.'
  } else if (key === 'student') {
    if (!state.student.name.trim()) errors['student-name'] = "Please add the student's name."
    if (!state.student.year) errors['student-year'] = 'Please choose the year.'
  } else if (key === 'subjects') {
    if (!state.subjects.length) errors.subjects = 'Please choose at least one subject.'
  } else if (key === 'topics') {
    for (const entry of state.subjects) {
      if (!COVERS.some((c) => c.value === entry.cover)) errors[`cover-${entry.id}`] = `Please choose one for ${name(entry.id)}.`
    }
  } else if (checklistSubjectId(key) !== null) {
    const entry = state.subjects.find((s) => s.id === checklistSubjectId(key))
    if (entry && !entry.topics.length && !entry.custom.length) {
      errors[`topics-${entry.id}`] = `Tick at least one ${name(entry.id)} topic or type one in. Or go Back and choose Whole course or Not sure yet.`
    }
  } else if (key === 'when') {
    if (!state.days.length) errors.days = 'Please choose at least one day.'
    if (!state.brackets.length) errors.brackets = 'Please choose mornings, afternoons or both.'
    if (!state.place) errors.place = 'Please choose where.'
  }
  return errors
}

/** The first step the server would refuse, or null when all is well. */
export function firstInvalidStep(state, catalog) {
  return stepKeys(state).find((key) => Object.keys(validateStep(state, catalog, key)).length) ?? null
}

/** The POST /public/checklist/ body. */
export function toPayload(state, formToken, website = '') {
  return {
    website,
    started_at: formToken,
    parent_name: state.parent.name.trim(),
    parent_phone: state.parent.phone.trim(),
    parent_email: state.parent.email.trim(),
    parent_relationship: state.parent.relationship,
    student_name: state.student.name.trim(),
    year_group: state.student.year,
    school: state.student.school.trim(),
    exam_series: state.student.exam,
    subjects: state.subjects.map((s) => ({
      subject: s.id,
      paper: s.paper,
      cover: s.cover,
      topics: s.cover === 'SELECTED' ? s.topics : [],
      custom_topics: s.cover === 'SELECTED' ? s.custom : [],
      latest_grade: s.grade,
      // The note sits on the checklist screen, which only Some topics has.
      note: s.cover === 'SELECTED' ? s.note.trim() : '',
    })),
    days: [...state.days].sort((a, b) => a - b),
    time_brackets: BRACKETS.map((b) => b.value).filter((v) => state.brackets.includes(v)),
    place: state.place,
    notes: state.notes.trim(),
  }
}

/** A saved draft, kept only if it still fits the catalog. */
export function restoreDraft(raw, catalog) {
  try {
    const draft = JSON.parse(raw)
    const base = blankChecklist()
    if (!draft || typeof draft !== 'object') return base
    const byId = subjectsById(catalog)
    const level = levelForYear(catalog, draft.student?.year)
    const state = {
      ...base,
      ...draft,
      parent: { ...base.parent, ...draft.parent },
      student: { ...base.student, ...draft.student, year: level ? draft.student.year : null },
    }
    state.subjects = (Array.isArray(draft.subjects) ? draft.subjects : [])
      .filter((s) => level && level.subjects.some((x) => x.id === s?.id))
      .map((s) => keepAllowed({ ...blankSubject(s.id), ...s }, byId.get(s.id)))
      .map((s) => {
        const ids = new Set(byId.get(s.id).topics.map((t) => t.id))
        return { ...s, topics: s.topics.filter((id) => ids.has(id)) }
      })
    state.subjects = state.subjects.map((s) => (COVERS.some((c) => c.value === s.cover) ? s : { ...s, cover: '' }))
    state.days = (Array.isArray(draft.days) ? draft.days : []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    state.brackets = BRACKETS.map((b) => b.value).filter((v) => Array.isArray(draft.brackets) && draft.brackets.includes(v))
    if (!stepKeys(state).includes(state.step)) state.step = base.step
    return state
  } catch {
    return blankChecklist()
  }
}

export function loadDraft(catalog) {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY)
    return raw ? restoreDraft(raw, catalog) : blankChecklist()
  } catch {
    return blankChecklist()
  }
}

export function saveDraft(state) {
  try {
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify(state))
  } catch {
    // Private mode or storage full: the form still works, just no draft.
  }
}

export function clearDraft() {
  try {
    window.localStorage.removeItem(DRAFT_KEY)
  } catch {
    // Nothing to clear.
  }
}
