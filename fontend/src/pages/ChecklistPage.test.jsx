import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../lib/apiClient'
import { DRAFT_KEY } from '../lib/checklist'
import { CATALOG } from '../test-utils/checklistFixtures'
import { ChecklistPage } from './ChecklistPage'

const mockCatalog = vi.fn()
const mockSubmit = vi.fn()
vi.mock('../lib/api', () => ({
  checklistApi: { catalog: (...a) => mockCatalog(...a), submit: (...a) => mockSubmit(...a) },
}))

function renderPage() {
  return render(
    <MemoryRouter>
      <ChecklistPage />
    </MemoryRouter>,
  )
}

function pick(field, ...choices) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${field}:`) }))
  const sheet = screen.getByRole('dialog')
  // The label, then the end or a hint: "C" never matches "Core".
  const named = (choice) => new RegExp(`^${choice.replace(/[*()]/g, '\\$&')}(?![a-z ])`)
  for (const choice of choices) fireEvent.click(within(sheet).getByRole('button', { name: named(choice) }))
  const done = within(sheet).queryByRole('button', { name: /^Done/ })
  if (done) fireEvent.click(done)
}

const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const next = () => fireEvent.click(screen.getByRole('button', { name: /^Next/ }))
const back = () => fireEvent.click(screen.getByRole('button', { name: /^Back/ }))
const heading = () => screen.getByRole('heading', { level: 2 })
const progress = () => screen.getByText(/^Step \d of 6$/).closest('p')
/** The cover choice for one subject on the Topics step. */
const cover = (subject, choice) =>
  fireEvent.click(within(screen.getByRole('radiogroup', { name: new RegExp(`^${subject}`) })).getByRole('radio', { name: choice }))

async function fillParent() {
  await screen.findByRole('form', { name: 'Topic checklist' })
  type(/Your name/, 'Chikondi Phiri')
  type(/Phone/, '+265 991 234 567')
  pick("You are the student's", 'Mother')
  next()
}

function fillStudent(year = 'Year 10') {
  type(/Student's name/, 'Thoko Phiri')
  pick('Year', year)
  next()
}

beforeEach(() => {
  window.localStorage.clear()
  window.scrollTo = vi.fn()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 2, 9, 0))
  mockCatalog.mockResolvedValue(CATALOG)
  mockSubmit.mockResolvedValue({ status: 'received' })
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

// Whole-flow walkthroughs: several seconds each when the full suite runs in parallel.
describe('ChecklistPage', { timeout: 20000 }, () => {
  it('walks a Year 10 checklist step by step, reviews it and sends it', async () => {
    renderPage()
    await screen.findByRole('form', { name: 'Topic checklist' })
    expect(progress()).toHaveTextContent('Step 1 of 6 · Parent')
    expect(screen.queryByRole('button', { name: /^Back/ })).not.toBeInTheDocument()
    await fillParent()

    // No subtitles or instructions under the headings.
    expect(document.querySelector('.checklist-step__lead')).toBeNull()
    expect(screen.queryByText(/It takes about 3 minutes/)).not.toBeInTheDocument()
    expect(progress()).toHaveTextContent('Step 2 of 6 · Student')
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0)
    await waitFor(() => expect(heading()).toHaveFocus())
    fillStudent()

    expect(heading()).toHaveTextContent('Subjects')
    pick('Subjects', 'Mathematics', 'Physics', 'Accounting')
    pick('Mathematics paper', 'Core')
    pick('Mathematics latest grade', 'C')
    // Latest grade only: no month or source questions.
    expect(screen.queryByText(/When was that/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Where it came from/)).not.toBeInTheDocument()
    next()

    // Topics: nothing chosen in advance.
    expect(progress()).toHaveTextContent('Step 4 of 6 · Topics')
    for (const name of ['Mathematics', 'Physics', 'Accounting']) {
      const group = screen.getByRole('radiogroup', { name: new RegExp(`^${name}`) })
      expect(within(group).getAllByRole('radio').map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'false'])
    }
    cover('Mathematics', 'Some topics')
    cover('Physics', 'Whole course')
    cover('Accounting', 'Not sure yet')
    expect(screen.queryByText(/For each subject|Next you.ll tick/)).not.toBeInTheDocument()
    next()

    // Only Maths (Some topics) gets a checklist screen, still step 4.
    expect(heading()).toHaveTextContent('Mathematics (1 of 1)')
    expect(progress()).toHaveTextContent('Step 4 of 6 · Topics')
    fireEvent.click(screen.getByRole('button', { name: /Number.*2 topics/ }))
    expect(screen.queryByRole('button', { name: /Surds/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'All of Number' }))
    type(/Note for Mathematics/, 'Struggles with algebra')
    next()

    expect(progress()).toHaveTextContent('Step 5 of 6 · When and where')
    // The day row has no visible caption, but screen readers still hear "Days".
    expect(screen.getByRole('group', { name: 'Days' })).toBeInTheDocument()
    expect(screen.queryByText(/Days you could/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Monday' }))
    fireEvent.click(screen.getByRole('button', { name: 'Wednesday' }))
    const afternoon = screen.getByRole('button', { name: /^Afternoon/ })
    expect(afternoon).toHaveTextContent('12:00 to 17:00')
    fireEvent.click(afternoon)
    fireEvent.click(screen.getByRole('button', { name: /^Morning/ }))
    pick('Where', 'Either is fine')
    type(/Notes/, 'Away the last week of December.')
    next()

    expect(progress()).toHaveTextContent('Step 6 of 6 · Review')
    const topics = screen.getByRole('region', { name: 'Topics' })
    expect(topics).toHaveTextContent('Mathematics: 2 topics')
    expect(topics).toHaveTextContent('Number 1, Number 2')
    expect(topics).toHaveTextContent('Physics: Whole course')
    expect(topics).toHaveTextContent('Accounting: Not sure yet')
    expect(screen.getByRole('region', { name: 'When and where' })).toHaveTextContent(
      'Mon, WedTimesMorning (08:00 to 12:00), Afternoon (12:00 to 17:00)',
    )

    vi.setSystemTime(new Date(2026, 11, 2, 9, 3))
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }))
    expect(await screen.findByText(/Thank you\. LHQ will contact you shortly/)).toBeInTheDocument()

    const body = mockSubmit.mock.calls[0][0]
    expect(body).toMatchObject({
      website: '',
      started_at: 'signed-token',
      parent_name: 'Chikondi Phiri',
      parent_relationship: 'MOTHER',
      student_name: 'Thoko Phiri',
      year_group: 10,
      days: [0, 2],
      time_brackets: ['MORNING', 'AFTERNOON'],
      place: 'EITHER',
      notes: 'Away the last week of December.',
    })
    for (const gone of ['time_from', 'time_to']) expect(body).not.toHaveProperty(gone)
    expect(body.subjects).toEqual([
      { subject: 30, paper: 'CORE', cover: 'SELECTED', topics: [301, 302], custom_topics: [], latest_grade: 'C', note: 'Struggles with algebra' },
      { subject: 31, paper: '', cover: 'FULL', topics: [], custom_topics: [], latest_grade: '', note: '' },
      { subject: 32, paper: '', cover: 'UNSURE', topics: [], custom_topics: [], latest_grade: '', note: '' },
    ])
    expect(window.localStorage.getItem(DRAFT_KEY)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Start a new checklist' }))
    expect(await screen.findByLabelText(/Your name/)).toHaveValue('')
    expect(progress()).toHaveTextContent('Step 1 of 6')
    expect(mockCatalog).toHaveBeenCalledTimes(2)
  })

  it('blocks Next on an incomplete step with a clear message, and Back keeps the answers', async () => {
    renderPage()
    await screen.findByRole('form', { name: 'Topic checklist' })
    type(/Your name/, 'Chikondi Phiri')
    next()
    expect(progress()).toHaveTextContent('Step 1 of 6')
    expect(screen.getByText('Please answer the questions marked in red before going on.')).toBeInTheDocument()
    expect(screen.getByText('Please add a phone number.')).toBeInTheDocument()
    expect(screen.getByText('Please choose how you are related to the student.')).toBeInTheDocument()
    // Only this step is checked: nothing about subjects or days yet.
    expect(screen.queryByText(/subject|day/i)).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText(/Phone/)).toHaveFocus())
    // Errors clear as answers come in.
    type(/Phone/, '0991234567')
    expect(screen.queryByText('Please add a phone number.')).not.toBeInTheDocument()
    pick("You are the student's", 'Father')
    next()

    type(/Student's name/, 'Thoko')
    back()
    expect(screen.getByLabelText(/Your name/)).toHaveValue('Chikondi Phiri')
    expect(screen.getByRole('button', { name: "You are the student's: Father" })).toBeInTheDocument()
    expect(screen.queryByText('Please answer the questions marked in red before going on.')).not.toBeInTheDocument()
    next()
    expect(screen.getByLabelText(/Student's name/)).toHaveValue('Thoko')
    expect(mockSubmit).not.toHaveBeenCalled()
  })

  it('needs a choice for every subject, and sets them all with one tap', async () => {
    renderPage()
    await fillParent()
    fillStudent()
    pick('Subjects', 'Mathematics', 'Physics', 'Accounting')
    next()
    next()
    expect(screen.getByText('Please choose one for Physics.')).toBeInTheDocument()
    expect(progress()).toHaveTextContent('Step 4 of 6')

    fireEvent.click(screen.getByRole('button', { name: 'Whole course for all' }))
    expect(screen.getByRole('button', { name: 'Whole course for all' })).toHaveAttribute('aria-pressed', 'true')
    for (const radio of screen.getAllByRole('radio', { name: 'Whole course' })) expect(radio).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByText(/Please choose one for/)).not.toBeInTheDocument()
    // One subject can still change afterwards.
    cover('Physics', 'Not sure yet')
    expect(screen.getByRole('button', { name: 'Whole course for all' })).toHaveAttribute('aria-pressed', 'false')
    expect(within(screen.getByRole('radiogroup', { name: /^Physics/ })).getByRole('radio', { name: 'Not sure yet' })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    // No Some topics subject: straight on to When and where.
    next()
    expect(progress()).toHaveTextContent('Step 5 of 6 · When and where')
    back()
    fireEvent.click(screen.getByRole('button', { name: 'Not sure yet for all' }))
    next()
    expect(progress()).toHaveTextContent('Step 5 of 6 · When and where')
  })

  it('gives each Some topics subject its own screen and needs a topic on it', async () => {
    renderPage()
    await fillParent()
    fillStudent()
    pick('Subjects', 'Mathematics', 'Physics', 'Accounting')
    next()
    cover('Mathematics', 'Some topics')
    cover('Physics', 'Some topics')
    cover('Accounting', 'Whole course')
    next()
    expect(heading()).toHaveTextContent('Mathematics (1 of 2)')
    next()
    expect(screen.getByText(/Tick at least one Mathematics topic/)).toBeInTheDocument()
    type(/Anything not on the list/, 'Bearings')
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    next()
    expect(heading()).toHaveTextContent('Physics (2 of 2)')
    fireEvent.click(screen.getByRole('button', { name: /Forces/ }))
    next()
    expect(heading()).toHaveTextContent('When and where')
    back()
    expect(heading()).toHaveTextContent('Physics (2 of 2)')
    expect(screen.getByRole('button', { name: /Forces/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('jumps to a step from Edit on the review, and Next returns through the steps', async () => {
    renderPage()
    await fillParent()
    fillStudent()
    pick('Subjects', 'Accounting', 'Physics')
    next()
    fireEvent.click(screen.getByRole('button', { name: 'Whole course for all' }))
    next()
    fireEvent.click(screen.getByRole('button', { name: 'Friday' }))
    fireEvent.click(screen.getByRole('button', { name: /^Afternoon/ }))
    pick('Where', 'Online')
    next()
    expect(progress()).toHaveTextContent('Step 6 of 6 · Review')

    fireEvent.click(screen.getByRole('button', { name: 'Edit student' }))
    expect(heading()).toHaveTextContent('The student')
    expect(screen.getByLabelText(/Student's name/)).toHaveValue('Thoko Phiri')

    // Back to Review, then change one subject to Some topics from there.
    next()
    next()
    next()
    next()
    expect(progress()).toHaveTextContent('Step 6 of 6 · Review')
    fireEvent.click(screen.getByRole('button', { name: 'Edit topics' }))
    expect(progress()).toHaveTextContent('Step 4 of 6 · Topics')
    cover('Physics', 'Some topics')
    next()
    expect(heading()).toHaveTextContent('Physics (1 of 1)')
    fireEvent.click(screen.getByRole('button', { name: /Forces/ }))
    next()
    expect(heading()).toHaveTextContent('When and where')
    next()
    expect(screen.getByRole('region', { name: 'Topics' })).toHaveTextContent('Physics: 1 topic')

    fireEvent.click(screen.getByRole('button', { name: 'Change Physics topics' }))
    expect(heading()).toHaveTextContent('Physics (1 of 1)')
  })

  it('picks the school from the Cambridge list, or types it after Other school', async () => {
    renderPage()
    await fillParent()
    type(/Student's name/, 'Thoko Phiri')
    pick('Year', 'Year 10')

    // A listed school: shown with its town, no name box.
    fireEvent.click(screen.getByRole('button', { name: /^School:/ }))
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: /^Kamuzu Academy/ })).toHaveTextContent('Kasungu')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Kamuzu Academy/ }))
    expect(screen.getByRole('button', { name: 'School: Kamuzu Academy' })).toBeInTheDocument()
    expect(screen.queryByLabelText("School's name")).not.toBeInTheDocument()
    // Only schools in and around Lilongwe are offered.
    fireEvent.click(screen.getByRole('button', { name: /^School:/ }))
    expect(within(screen.getByRole('dialog')).queryByRole('button', { name: /^Hillview/ })).not.toBeInTheDocument()
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))

    // Not in the list: Other school opens a name box.
    pick('School', 'Other school')
    expect(screen.getByRole('button', { name: 'School: Other school' })).toBeInTheDocument()
    expect(screen.getByLabelText("School's name")).toHaveValue('')
    type("School's name", 'Chipembere Secondary')
    // Picking Other again keeps what was typed.
    pick('School', 'Other school')
    expect(screen.getByLabelText("School's name")).toHaveValue('Chipembere Secondary')
    next()

    pick('Subjects', 'Physics')
    next()
    cover('Physics', 'Whole course')
    next()
    fireEvent.click(screen.getByRole('button', { name: 'Monday' }))
    fireEvent.click(screen.getByRole('button', { name: /^Morning/ }))
    pick('Where', 'Either is fine')
    next()

    expect(screen.getByRole('region', { name: 'Student' })).toHaveTextContent('SchoolChipembere Secondary')
    vi.setSystemTime(new Date(2026, 11, 2, 9, 3))
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }))
    await screen.findByText(/Thank you\. LHQ will contact you shortly/)
    expect(mockSubmit.mock.calls[0][0].school).toBe('Chipembere Secondary')
    expect(mockSubmit.mock.calls[0][0]).not.toHaveProperty('schoolOther')
  })

  it('offers the Primary subjects for Year 5', async () => {
    renderPage()
    await fillParent()
    fillStudent('Year 5')
    fireEvent.click(screen.getByRole('button', { name: /^Subjects:/ }))
    const options = within(screen.getByRole('dialog')).getAllByRole('button', { name: /0096|Mathematics/ })
    expect(options.map((o) => o.textContent)).toEqual(['Mathematics0096'])
  })

  it('keeps a draft, current step included, through a refresh', async () => {
    const first = renderPage()
    await fillParent()
    fillStudent()
    first.unmount()
    renderPage()
    expect(await screen.findByRole('heading', { level: 2 })).toHaveTextContent('Subjects')
    expect(progress()).toHaveTextContent('Step 3 of 6')
    back()
    expect(screen.getByLabelText(/Student's name/)).toHaveValue('Thoko Phiri')
    expect(screen.getByRole('button', { name: 'Year: Year 10' })).toBeInTheDocument()
  })

  it('asks before a new year drops subjects or ticked topics', async () => {
    renderPage()
    await fillParent()
    fillStudent()
    pick('Subjects', 'Mathematics', 'Accounting')
    back()
    window.confirm.mockReturnValueOnce(false)
    pick('Year', 'Year 6')
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('Accounting is not offered for Year 6'))
    expect(screen.getByRole('button', { name: 'Year: Year 10' })).toBeInTheDocument()
    pick('Year', 'Year 6')
    next()
    expect(screen.getByRole('button', { name: 'Subjects: Mathematics' })).toBeInTheDocument()
  })

  it('says plainly when the limit is reached, keeping the answers', async () => {
    mockSubmit.mockRejectedValue(new ApiError(429, { detail: 'Request was throttled.' }))
    renderPage()
    await fillParent()
    fillStudent()
    pick('Subjects', 'Accounting')
    next()
    cover('Accounting', 'Not sure yet')
    next()
    fireEvent.click(screen.getByRole('button', { name: 'Monday' }))
    fireEvent.click(screen.getByRole('button', { name: /^Morning/ }))
    pick('Where', 'Online')
    next()
    vi.setSystemTime(new Date(2026, 11, 2, 9, 3))
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }))
    expect(await screen.findByText(/Too many checklists have been sent/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Submit' })).not.toBeDisabled()
    expect(window.localStorage.getItem(DRAFT_KEY)).toContain('Chikondi')
  })

  it('sends nobody to Submit with a stale draft: it goes to the first step needing an answer', async () => {
    window.localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        parent: { name: 'Chikondi', phone: '0991234567', relationship: 'MOTHER', email: '' },
        student: { name: 'Thoko', year: 10, exam: '', school: '' },
        subjects: [{ id: 32, paper: '', cover: 'FULL', topics: [], custom: [], grade: '', note: '' }],
        days: [0],
        brackets: [],
        place: 'ONLINE',
        notes: '',
        step: 'review',
      }),
    )
    renderPage()
    expect(await screen.findByRole('button', { name: 'Submit' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }))
    expect(heading()).toHaveTextContent('When and where')
    expect(screen.getByText('Please choose mornings, afternoons or both.')).toBeInTheDocument()
    expect(mockSubmit).not.toHaveBeenCalled()
  })

  it('offers a retry when the checklist cannot load', async () => {
    mockCatalog.mockRejectedValueOnce(new Error('offline'))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('form', { name: 'Topic checklist' })).toBeInTheDocument()
  })
})
