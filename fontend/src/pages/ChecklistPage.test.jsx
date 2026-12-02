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

async function fillAboutAndStudent() {
  await screen.findByRole('form', { name: 'Topic checklist' })
  type(/Your name/, 'Chikondi Phiri')
  type(/Phone/, '+265 991 234 567')
  pick("You are the student's", 'Mother')
  type(/Student's name/, 'Thoko Phiri')
  pick('Year', 'Year 10')
}

beforeEach(() => {
  window.localStorage.clear()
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

describe('ChecklistPage', () => {
  it('sends a Year 10 checklist with three subjects and thanks the parent', async () => {
    renderPage()
    await fillAboutAndStudent()
    pick('Subjects', 'Mathematics', 'Physics', 'Accounting')
    pick('Mathematics paper', 'Core')
    pick('Mathematics latest grade', 'C')
    pick('Mathematics grade month', 'Nov 2026')
    pick('Mathematics grade source', 'Mock exam')

    // Maths: Core, some topics. Extended only Surds is hidden.
    fireEvent.click(screen.getByRole('button', { name: /Mathematics.*Tap to choose topics/ }))
    fireEvent.click(screen.getByRole('button', { name: /Number.*2 topics/ }))
    expect(screen.queryByRole('button', { name: /Surds/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'All of Number' }))
    // Physics: the whole course. One subject open at a time.
    fireEvent.click(screen.getByRole('button', { name: /^Physics\s*Tap to choose topics/ }))
    expect(screen.queryByRole('button', { name: 'All of Number' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: /The whole course/ }))
    // Accounting: not sure yet.
    fireEvent.click(screen.getByRole('button', { name: /^Accounting\s*Tap to choose topics/ }))
    fireEvent.click(screen.getByRole('radio', { name: /Not sure yet/ }))

    fireEvent.click(screen.getByRole('button', { name: 'Monday' }))
    fireEvent.click(screen.getByRole('button', { name: 'Wednesday' }))
    type('From', '15:00')
    type('To', '18:00')
    pick('Where', 'Either is fine')
    type(/Anything we should know/, 'Away the last week of December.')
    expect(screen.getByText(/Mathematics \(Core\): 2 chosen/)).toBeInTheDocument()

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
      time_from: '15:00',
      time_to: '18:00',
      place: 'EITHER',
    })
    expect(body.subjects).toEqual([
      expect.objectContaining({ subject: 30, paper: 'CORE', cover: 'SELECTED', topics: [301, 302], latest_grade: 'C', grade_basis: 'Mock exam', grade_month: '2026-11' }),
      expect.objectContaining({ subject: 31, cover: 'FULL', topics: [] }),
      expect.objectContaining({ subject: 32, cover: 'UNSURE', paper: '' }),
    ])
    expect(window.localStorage.getItem(DRAFT_KEY)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Start a new checklist' }))
    expect(await screen.findByLabelText(/Your name/)).toHaveValue('')
    expect(mockCatalog).toHaveBeenCalledTimes(2)
  })

  it('offers the Primary subjects for Year 5', async () => {
    renderPage()
    await screen.findByRole('form', { name: 'Topic checklist' })
    expect(screen.getByRole('button', { name: /^Subjects:/ })).toBeDisabled()
    pick('Year', 'Year 5')
    fireEvent.click(screen.getByRole('button', { name: /^Subjects:/ }))
    const options = within(screen.getByRole('dialog')).getAllByRole('button', { name: /0096|Mathematics/ })
    expect(options.map((o) => o.textContent)).toEqual(['Mathematics0096'])
  })

  it('shows every problem in plain words and goes to the first one', async () => {
    renderPage()
    await screen.findByRole('form', { name: 'Topic checklist' })
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }))
    expect(screen.getByText('Please add your name.')).toBeInTheDocument()
    expect(screen.getByText('Please choose at least one subject.')).toBeInTheDocument()
    expect(screen.getByText('Please choose at least one day.')).toBeInTheDocument()
    expect(screen.getByLabelText(/Your name/)).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(screen.getByLabelText(/Your name/)).toHaveFocus())
    expect(mockSubmit).not.toHaveBeenCalled()
    // Errors clear as answers come in.
    type(/Your name/, 'Chikondi')
    expect(screen.queryByText('Please add your name.')).not.toBeInTheDocument()
  })

  it('opens the subject whose topics are missing', async () => {
    renderPage()
    await fillAboutAndStudent()
    pick('Subjects', 'Physics')
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }))
    expect(await screen.findByText(/Tick at least one Physics topic/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Physics\s*Tap to choose topics/ })).toHaveAttribute('aria-expanded', 'true')
  })

  it('keeps a draft through a refresh', async () => {
    const first = renderPage()
    await fillAboutAndStudent()
    first.unmount()
    renderPage()
    expect(await screen.findByLabelText(/Your name/)).toHaveValue('Chikondi Phiri')
    expect(screen.getByRole('button', { name: 'Year: Year 10' })).toBeInTheDocument()
  })

  it('asks before a new year drops subjects or ticked topics', async () => {
    renderPage()
    await fillAboutAndStudent()
    pick('Subjects', 'Mathematics', 'Accounting')
    window.confirm.mockReturnValueOnce(false)
    pick('Year', 'Year 6')
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('Accounting is not offered for Year 6'))
    expect(screen.getByRole('button', { name: 'Year: Year 10' })).toBeInTheDocument()
    pick('Year', 'Year 6')
    expect(screen.getByRole('button', { name: 'Subjects: Mathematics' })).toBeInTheDocument()
  })

  it('says plainly when the limit is reached, keeping the answers', async () => {
    mockSubmit.mockRejectedValue(new ApiError(429, { detail: 'Request was throttled.' }))
    renderPage()
    await fillAboutAndStudent()
    pick('Subjects', 'Accounting')
    fireEvent.click(screen.getByRole('button', { name: /^Accounting\s*Tap to choose topics/ }))
    fireEvent.click(screen.getByRole('radio', { name: /Not sure yet/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Monday' }))
    type('From', '15:00')
    type('To', '18:00')
    pick('Where', 'Online')
    vi.setSystemTime(new Date(2026, 11, 2, 9, 3))
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }))
    expect(await screen.findByText(/Too many checklists have been sent/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Submit' })).not.toBeDisabled()
    expect(window.localStorage.getItem(DRAFT_KEY)).toContain('Chikondi')
  })

  it('offers a retry when the checklist cannot load', async () => {
    mockCatalog.mockRejectedValueOnce(new Error('offline'))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('form', { name: 'Topic checklist' })).toBeInTheDocument()
  })
})
