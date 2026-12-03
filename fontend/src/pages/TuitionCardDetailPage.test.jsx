import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NotificationBell } from '../components/layout/NotificationBell'
import { PageHeaderProvider } from '../components/layout/PageHeaderProvider'
import { ApiError } from '../lib/apiClient'
import { TuitionCardDetailPage } from './TuitionCardDetailPage'

const mockGet = vi.fn()
const mockNotifications = vi.fn()
const mockMarkRead = vi.fn()
vi.mock('../lib/api', () => ({
  tuitionCardsApi: { get: (...a) => mockGet(...a) },
  notificationsApi: { list: (...a) => mockNotifications(...a), markRead: (...a) => mockMarkRead(...a) },
}))

const CARD = {
  id: 4,
  number: '',
  status: 'NEW',
  parent_name: 'Chikondi Phiri',
  parent_phone: '+265 991 234 567',
  parent_email: '',
  parent_relationship: 'MOTHER',
  student_name: 'Thoko Phiri',
  year_group: 10,
  school: 'Bishop Mackenzie',
  exam_series: 'May/June 2027',
  days: [0, 2],
  time_brackets: [
    { value: 'MORNING', label: 'Mornings', from: '08:00', to: '12:00' },
    { value: 'AFTERNOON', label: 'Afternoons', from: '12:00', to: '17:00' },
  ],
  place: 'EITHER',
  notes: 'Away the last week of December.',
  submitted_at: '2026-12-01T09:30:00+02:00',
  subjects: [
    {
      id: 1,
      subject: { id: 30, name: 'Mathematics', code: '0580', level_name: 'IGCSE', display_name: 'IGCSE Mathematics', has_paper: true },
      paper: 'CORE',
      cover: 'SELECTED',
      chapters: [
        { chapter: 'Number', whole: true, topics: [{ id: 301, number: '1.1', name: 'Number 1', extended_only: false }] },
        { chapter: 'Algebra', whole: false, topics: [{ id: 304, number: '2.1', name: 'Algebra 1', extended_only: false }] },
      ],
      custom_topics: ['Bearings'],
      latest_grade: 'C',
      note: 'Struggles with algebra',
    },
    {
      id: 2,
      subject: { id: 32, name: 'Accounting', code: '0452', level_name: 'IGCSE', display_name: 'IGCSE Accounting', has_paper: false },
      paper: '',
      cover: 'FULL',
      chapters: [],
      custom_topics: [],
      latest_grade: '',
      note: '',
    },
  ],
}

function renderPage(path = '/tuition-cards/4', extra = null) {
  return render(
    <PageHeaderProvider>
      <MemoryRouter initialEntries={[path]}>
        {extra}
        <Routes>
          <Route path="/" element={<p>Home</p>} />
          <Route path="/tuition-cards/:id" element={<TuitionCardDetailPage />} />
        </Routes>
      </MemoryRouter>
    </PageHeaderProvider>,
  )
}

afterEach(() => vi.clearAllMocks())

describe('TuitionCardDetailPage', () => {
  it('shows exactly what was sent, with whole chapters and typed topics', async () => {
    mockGet.mockResolvedValue(CARD)
    renderPage()
    expect(await screen.findByRole('heading', { name: /Thoko Phiri, Year 10/ })).toBeInTheDocument()
    expect(mockGet).toHaveBeenCalledWith('4')
    expect(screen.getByText('New')).toHaveClass('status-pill--card-new')
    const parent = screen.getByRole('region', { name: 'Parent' })
    expect(parent).toHaveTextContent('Mother')
    expect(parent).toHaveTextContent('+265 991 234 567')
    expect(parent).not.toHaveTextContent('Email')
    expect(screen.getByRole('region', { name: 'Availability' })).toHaveTextContent(
      'DaysMon, WedTimeMornings (08:00 to 12:00), Afternoons (12:00 to 17:00)WhereEither',
    )
    expect(screen.getByText('Away the last week of December.')).toBeInTheDocument()

    const maths = screen.getByRole('region', { name: 'IGCSE Mathematics' })
    expect(maths).toHaveTextContent('Core')
    expect(within(maths).getByText('C')).toBeInTheDocument()
    expect(maths).not.toHaveTextContent('Mock exam')
    expect(maths).toHaveTextContent('Some topics')
    expect(within(maths).getByText('Whole chapter')).toBeInTheDocument()
    expect(within(maths).queryByText('Number 1')).not.toBeInTheDocument()
    expect(within(maths).getByText('Algebra 1')).toBeInTheDocument()
    expect(within(maths).getByText('Bearings')).toBeInTheDocument()
    expect(maths).toHaveTextContent('Note: Struggles with algebra')
    expect(screen.getByRole('region', { name: 'IGCSE Accounting' })).toHaveTextContent('The whole course')
    expect(screen.queryByRole('button', { name: /Approve|Reject/ })).not.toBeInTheDocument()
  })

  it('says when the card does not exist', async () => {
    mockGet.mockRejectedValue(new ApiError(404, { detail: 'Not found.' }))
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('This tuition card does not exist.')
  })

  it('is where the new checklist notification lands', async () => {
    mockGet.mockResolvedValue(CARD)
    mockMarkRead.mockResolvedValue({})
    mockNotifications.mockResolvedValue({
      unread_count: 1,
      results: [{ id: 9, message: 'New topic checklist: Thoko Phiri (Year 10)', link: '/tuition-cards/4', is_read: false, created_at: CARD.submitted_at }],
    })
    renderPage('/', <NotificationBell />)
    fireEvent.click(await screen.findByRole('button', { name: /Notifications, 1 unread/ }))
    fireEvent.click(await screen.findByRole('menuitem', { name: /New topic checklist: Thoko Phiri/ }))
    expect(await screen.findByRole('heading', { name: /Thoko Phiri, Year 10/ })).toBeInTheDocument()
    expect(mockMarkRead).toHaveBeenCalledWith(9)
    expect(mockGet).toHaveBeenCalledWith('4')
  })
})
