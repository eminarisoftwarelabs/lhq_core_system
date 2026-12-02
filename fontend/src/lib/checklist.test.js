import { afterEach, describe, expect, it } from 'vitest'
import {
  blankChecklist,
  blankSubject,
  chapterState,
  chaptersOf,
  clearDraft,
  DRAFT_KEY,
  examSeries,
  gradeMonths,
  keepAllowed,
  levelForYear,
  loadDraft,
  phoneProblem,
  remapForYear,
  restoreDraft,
  saveDraft,
  toggleChapter,
  topicSummary,
  toPayload,
  validateChecklist,
} from './checklist'
import { CATALOG } from '../test-utils/checklistFixtures'

afterEach(() => window.localStorage.clear())

function filled(overrides = {}) {
  return {
    ...blankChecklist(),
    parent: { name: 'Chikondi Phiri', phone: '+265 991 234 567', relationship: 'MOTHER', email: '' },
    student: { name: 'Thoko', year: 10, exam: 'May/June 2027', school: '' },
    subjects: [{ ...blankSubject(30), paper: 'CORE', topics: [301, 302] }],
    days: [2, 0],
    from: '15:00',
    to: '18:00',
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

  it('offers the last 18 months, newest first', () => {
    const months = gradeMonths(new Date(2026, 11, 2))
    expect(months).toHaveLength(18)
    expect(months[0]).toEqual({ value: '2026-12', label: 'Dec 2026' })
    expect(months.at(-1)).toEqual({ value: '2025-07', label: 'Jul 2025' })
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

describe('checking the form', () => {
  it('passes a complete checklist', () => {
    expect(validateChecklist(filled(), CATALOG)).toEqual({})
  })

  it('lists problems in page order', () => {
    const errors = validateChecklist(
      filled({
        parent: { name: '', phone: '123', relationship: '', email: 'x@' },
        subjects: [blankSubject(30)],
        days: [],
        from: '18:00',
        to: '17:00',
        place: '',
      }),
      CATALOG,
    )
    expect(Object.keys(errors)).toEqual([
      'parent-name',
      'parent-phone',
      'parent-relationship',
      'parent-email',
      'topics-30',
      'days',
      'time',
      'place',
    ])
    expect(errors.time).toBe('The end time must be after the start time.')
  })

  it('checks phones like the server', () => {
    expect(phoneProblem('+265 991 234 567')).toBeNull()
    expect(phoneProblem('0991-234-567')).not.toBeNull()
    expect(phoneProblem('12345678')).not.toBeNull()
    expect(phoneProblem('')).toBe('Please add a phone number.')
  })

  it('summarises a subject', () => {
    expect(topicSummary({ ...blankSubject(1), cover: 'FULL' })).toBe('Whole course')
    expect(topicSummary({ ...blankSubject(1), topics: [1], custom: ['x'] })).toBe('2 chosen')
    expect(topicSummary(blankSubject(1))).toBe('Tap to choose topics')
  })
})

describe('the payload', () => {
  it('matches the API, with topics only for Some topics and grade details only with a grade', () => {
    const state = filled({
      subjects: [
        { ...blankSubject(30), paper: 'CORE', topics: [301], custom: ['Bearings'], grade: 'C', basis: 'Mock exam', month: '2026-11' },
        { ...blankSubject(31), cover: 'FULL', topics: [311], custom: ['x'], basis: 'Mock exam' },
      ],
    })
    const body = toPayload(state, 'token', '')
    expect(body).toMatchObject({
      website: '',
      started_at: 'token',
      parent_relationship: 'MOTHER',
      year_group: 10,
      days: [0, 2],
      time_from: '15:00',
      place: 'EITHER',
    })
    expect(body.subjects[0]).toEqual({
      subject: 30,
      paper: 'CORE',
      cover: 'SELECTED',
      topics: [301],
      custom_topics: ['Bearings'],
      latest_grade: 'C',
      grade_basis: 'Mock exam',
      grade_month: '2026-11',
      note: '',
    })
    expect(body.subjects[1]).toMatchObject({ cover: 'FULL', topics: [], custom_topics: [], grade_basis: '' })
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

  it('drops what no longer fits the catalog, and survives junk', () => {
    const raw = JSON.stringify(filled({ subjects: [{ ...blankSubject(30), topics: [301, 999] }, blankSubject(888)], days: [1, 9, 'x'] }))
    const draft = restoreDraft(raw, CATALOG)
    expect(draft.subjects.map((s) => [s.id, s.topics])).toEqual([[30, [301]]])
    expect(draft.days).toEqual([1])
    expect(restoreDraft('{not json', CATALOG)).toEqual(blankChecklist())
    expect(restoreDraft(JSON.stringify(filled({ student: { year: 99 } })), CATALOG).subjects).toEqual([])
  })
})
