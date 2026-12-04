import { afterEach, describe, expect, it } from 'vitest'
import {
  blankChecklist,
  blankSubject,
  bracketHours,
  chapterState,
  chaptersOf,
  checklistStep,
  checklistSubjectId,
  clearDraft,
  DRAFT_KEY,
  examSeries,
  firstInvalidStep,
  keepAllowed,
  levelForYear,
  loadDraft,
  nextStep,
  phoneProblem,
  prevStep,
  progressOf,
  remapForYear,
  restoreDraft,
  saveDraft,
  setCoverForAll,
  stepKeys,
  toggleChapter,
  topicSummary,
  toPayload,
  validateStep,
} from './checklist'
import { CATALOG } from '../test-utils/checklistFixtures'

afterEach(() => window.localStorage.clear())

function filled(overrides = {}) {
  return {
    ...blankChecklist(),
    parent: { name: 'Chikondi Phiri', phone: '+265 991 234 567', relationship: 'MOTHER', email: '' },
    student: { name: 'Thoko', year: 10, exam: 'May/June 2027', school: '' },
    subjects: [{ ...blankSubject(30), paper: 'CORE', cover: 'SELECTED', topics: [301, 302] }],
    days: [2, 0],
    brackets: ['AFTERNOON'],
    place: 'EITHER',
    ...overrides,
  }
}

describe('dates offered', () => {
  it('lists the next four Cambridge series, then the two others', () => {
    expect(examSeries(new Date(2026, 11, 2))).toEqual([
      'May/June 2027',
      'Oct/Nov 2027',
      'May/June 2028',
      'Oct/Nov 2028',
      'School exams only',
      'Not sure',
    ])
    expect(examSeries(new Date(2026, 2, 1)).slice(0, 2)).toEqual(['May/June 2026', 'Oct/Nov 2026'])
  })
})

describe('the catalog', () => {
  it('finds the level for a year, Year 5 using Primary', () => {
    expect(levelForYear(CATALOG, 5).name).toBe('Primary (Year 6)')
    expect(levelForYear(CATALOG, 10).name).toBe('IGCSE')
    expect(levelForYear(CATALOG, 4)).toBeNull()
  })

  it('groups topics into chapters and hides Extended only ones for Core', () => {
    const maths = CATALOG.levels[1].subjects[0]
    expect(chaptersOf(maths, 'EXTENDED').map((g) => [g.chapter, g.topics.length])).toEqual([
      ['Number', 3],
      ['Algebra', 1],
    ])
    expect(chaptersOf(maths, 'CORE')[0].topics.map((t) => t.name)).toEqual(['Number 1', 'Number 2'])
    expect(chaptersOf(CATALOG.levels[1].subjects[2], '')).toEqual([{ chapter: '', topics: expect.any(Array) }])
  })

  it('ticks and clears a whole chapter', () => {
    const topics = [{ id: 1 }, { id: 2 }]
    expect(chapterState(topics, [])).toBe('none')
    expect(chapterState(topics, [1])).toBe('some')
    expect(toggleChapter([1, 9], topics)).toEqual([1, 9, 2])
    expect(toggleChapter([1, 2, 9], topics)).toEqual([9])
  })

  it('drops Extended only ticks when the paper becomes Core', () => {
    const maths = CATALOG.levels[1].subjects[0]
    expect(keepAllowed({ ...blankSubject(30), paper: 'CORE', topics: [301, 303] }, maths).topics).toEqual([301])
  })
})

describe('changing the year', () => {
  it('keeps every subject within the same level', () => {
    const state = filled()
    expect(remapForYear(CATALOG, state, 11)).toEqual({ subjects: state.subjects, dropped: [], losesTopics: false })
  })

  it('keeps subjects that exist at the new level by name, clearing ticks, and drops the rest', () => {
    const state = filled({ subjects: [{ ...blankSubject(30), topics: [301] }, blankSubject(32)] })
    const result = remapForYear(CATALOG, state, 6)
    expect(result.subjects.map((s) => [s.id, s.topics])).toEqual([[10, []]])
    expect(result.dropped).toEqual(['Accounting'])
    expect(result.losesTopics).toBe(true)
  })
})

describe('the steps', () => {
  const ALL = ['parent', 'student', 'subjects', 'topics', 'when', 'review']

  it('adds a checklist screen only for Some topics subjects, in the order chosen', () => {
    const state = filled({
      subjects: [
        { ...blankSubject(31), cover: 'SELECTED' },
        { ...blankSubject(30), cover: 'FULL' },
        { ...blankSubject(32), cover: 'SELECTED' },
      ],
    })
    expect(stepKeys(state)).toEqual(['parent', 'student', 'subjects', 'topics', 'checklist-31', 'checklist-32', 'when', 'review'])
    expect(stepKeys(setCoverForAll(state, 'FULL'))).toEqual(ALL)
    expect(stepKeys(setCoverForAll(state, 'UNSURE'))).toEqual(ALL)
    expect(stepKeys(filled({ subjects: [blankSubject(30)] }))).toEqual(ALL)
  })

  it('walks forward and back through the checklist screens', () => {
    const state = filled({ subjects: [{ ...blankSubject(31), cover: 'SELECTED' }, { ...blankSubject(32), cover: 'UNSURE' }] })
    expect(nextStep(state, 'topics')).toBe('checklist-31')
    expect(nextStep(state, 'checklist-31')).toBe('when')
    expect(prevStep(state, 'when')).toBe('checklist-31')
    expect(prevStep(state, 'checklist-31')).toBe('topics')
    expect(prevStep(state, 'parent')).toBe('parent')
    expect(nextStep(state, 'review')).toBe('review')
    // A screen that no longer exists starts over rather than getting stuck.
    expect(nextStep(state, 'checklist-99')).toBe('parent')
  })

  it('shows six steps, a checklist screen counting as Topics', () => {
    expect(progressOf('parent')).toEqual({ number: 1, total: 6, label: 'Parent' })
    expect(progressOf('topics')).toEqual({ number: 4, total: 6, label: 'Topics' })
    expect(progressOf(checklistStep(31))).toEqual({ number: 4, total: 6, label: 'Topics' })
    expect(progressOf('when')).toEqual({ number: 5, total: 6, label: 'When and where' })
    expect(progressOf('review')).toEqual({ number: 6, total: 6, label: 'Review' })
    expect(checklistSubjectId('checklist-31')).toBe(31)
    expect(checklistSubjectId('topics')).toBeNull()
  })

  it('sets every subject at once and still lets one change afterwards', () => {
    const state = setCoverForAll(filled({ subjects: [blankSubject(30), blankSubject(31), blankSubject(32)] }), 'FULL')
    expect(state.subjects.map((s) => s.cover)).toEqual(['FULL', 'FULL', 'FULL'])
    const changed = { ...state, subjects: state.subjects.map((s) => (s.id === 31 ? { ...s, cover: 'UNSURE' } : s)) }
    expect(changed.subjects.map((s) => s.cover)).toEqual(['FULL', 'UNSURE', 'FULL'])
  })

  it('takes the bracket hours from the catalog', () => {
    expect(bracketHours(CATALOG, 'MORNING')).toBe('08:00 to 12:00')
    expect(bracketHours(CATALOG, 'AFTERNOON')).toBe('12:00 to 17:00')
    expect(bracketHours({}, 'MORNING')).toBe('')
  })
})

describe('checking a step', () => {
  it('passes a complete checklist', () => {
    expect(firstInvalidStep(filled(), CATALOG)).toBeNull()
  })

  it('checks only the step on screen, problems in screen order', () => {
    const state = filled({ parent: { name: '', phone: '123', relationship: '', email: 'x@' }, days: [], brackets: [], place: '' })
    expect(Object.keys(validateStep(state, CATALOG, 'parent'))).toEqual(['parent-name', 'parent-phone', 'parent-relationship', 'parent-email'])
    expect(validateStep(state, CATALOG, 'student')).toEqual({})
    expect(Object.keys(validateStep(state, CATALOG, 'when'))).toEqual(['days', 'brackets', 'place'])
    expect(validateStep(state, CATALOG, 'review')).toEqual({})
    expect(firstInvalidStep(state, CATALOG)).toBe('parent')
  })

  it('needs a student, a subject, and a choice for every subject', () => {
    const state = filled({ student: { name: ' ', year: null, exam: '', school: '' }, subjects: [] })
    expect(Object.keys(validateStep(state, CATALOG, 'student'))).toEqual(['student-name', 'student-year'])
    expect(validateStep(state, CATALOG, 'subjects')).toEqual({ subjects: 'Please choose at least one subject.' })
    const undecided = filled({ subjects: [{ ...blankSubject(30), cover: 'FULL' }, blankSubject(31)] })
    expect(validateStep(undecided, CATALOG, 'topics')).toEqual({ 'cover-31': 'Please choose one for Physics.' })
    expect(firstInvalidStep(undecided, CATALOG)).toBe('topics')
  })

  it('needs a ticked or typed topic on a checklist screen', () => {
    const state = filled({ subjects: [{ ...blankSubject(31), cover: 'SELECTED' }] })
    expect(validateStep(state, CATALOG, 'checklist-31')['topics-31']).toMatch(/^Tick at least one Physics topic/)
    expect(firstInvalidStep(state, CATALOG)).toBe('checklist-31')
    const typed = filled({ subjects: [{ ...blankSubject(31), cover: 'SELECTED', custom: ['Waves'] }] })
    expect(validateStep(typed, CATALOG, 'checklist-31')).toEqual({})
  })

  it('checks phones like the server', () => {
    expect(phoneProblem('+265 991 234 567')).toBeNull()
    expect(phoneProblem('0991-234-567')).not.toBeNull()
    expect(phoneProblem('12345678')).not.toBeNull()
    expect(phoneProblem('')).toBe('Please add a phone number.')
  })

  it('summarises a subject', () => {
    expect(topicSummary({ ...blankSubject(1), cover: 'FULL' })).toBe('Whole course')
    expect(topicSummary({ ...blankSubject(1), cover: 'UNSURE' })).toBe('Not sure yet')
    expect(topicSummary({ ...blankSubject(1), cover: 'SELECTED', topics: [1], custom: ['x'] })).toBe('2 topics')
    expect(topicSummary({ ...blankSubject(1), cover: 'SELECTED', topics: [1] })).toBe('1 topic')
    expect(topicSummary(blankSubject(1))).toBe('Not chosen yet')
  })
})

describe('the payload', () => {
  it('matches the API: time brackets, the latest grade only, topics only for Some topics', () => {
    const state = filled({
      brackets: ['AFTERNOON', 'MORNING'],
      subjects: [
        { ...blankSubject(30), paper: 'CORE', cover: 'SELECTED', topics: [301], custom: ['Bearings'], grade: 'C', note: ' Algebra ' },
        { ...blankSubject(31), cover: 'FULL', topics: [311], custom: ['x'], note: 'left over' },
      ],
    })
    const body = toPayload(state, 'token', '')
    expect(body).toMatchObject({
      website: '',
      started_at: 'token',
      parent_relationship: 'MOTHER',
      year_group: 10,
      days: [0, 2],
      time_brackets: ['MORNING', 'AFTERNOON'],
      place: 'EITHER',
    })
    expect(body).not.toHaveProperty('time_from')
    expect(body).not.toHaveProperty('time_to')
    expect(body.subjects[0]).toEqual({
      subject: 30,
      paper: 'CORE',
      cover: 'SELECTED',
      topics: [301],
      custom_topics: ['Bearings'],
      latest_grade: 'C',
      note: 'Algebra',
    })
    expect(body.subjects[1]).toEqual({ subject: 31, paper: '', cover: 'FULL', topics: [], custom_topics: [], latest_grade: '', note: '' })
  })
})

describe('the draft', () => {
  it('round-trips through localStorage and clears', () => {
    saveDraft(filled())
    expect(loadDraft(CATALOG).parent.name).toBe('Chikondi Phiri')
    clearDraft()
    expect(window.localStorage.getItem(DRAFT_KEY)).toBeNull()
    expect(loadDraft(CATALOG)).toEqual(blankChecklist())
  })

  it('keeps the step, unless that screen no longer exists', () => {
    const state = filled({ step: 'when' })
    expect(restoreDraft(JSON.stringify(state), CATALOG).step).toBe('when')
    expect(restoreDraft(JSON.stringify({ ...state, step: 'checklist-31' }), CATALOG).step).toBe('parent')
    expect(restoreDraft(JSON.stringify({ ...state, step: 'checklist-30' }), CATALOG).step).toBe('checklist-30')
    expect(restoreDraft(JSON.stringify({ ...state, step: 'nonsense' }), CATALOG).step).toBe('parent')
  })

  it('drops what no longer fits the catalog, and survives junk', () => {
    const raw = JSON.stringify(filled({ subjects: [{ ...blankSubject(30), topics: [301, 999] }, blankSubject(888)], days: [1, 9, 'x'], brackets: ['EVENING', 'MORNING', 'MORNING'] }))
    const draft = restoreDraft(raw, CATALOG)
    expect(draft.subjects.map((s) => [s.id, s.topics])).toEqual([[30, [301]]])
    expect(draft.days).toEqual([1])
    expect(draft.brackets).toEqual(['MORNING'])
    const odd = restoreDraft(JSON.stringify(filled({ subjects: [{ ...blankSubject(30), cover: 'MAYBE' }] })), CATALOG)
    expect(odd.subjects[0].cover).toBe('')
    expect(restoreDraft('{not json', CATALOG)).toEqual(blankChecklist())
    expect(restoreDraft(JSON.stringify(filled({ student: { year: 99 } })), CATALOG).subjects).toEqual([])
  })
})
