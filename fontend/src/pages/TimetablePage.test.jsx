import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PageHeaderProvider } from '../components/layout/PageHeaderProvider'
import { ToastProvider } from '../components/toast/ToastProvider'
import { ADMIN_USER, makeSession, makeSessionDetail, makeStudentSubject, TUTOR_USER } from '../test-utils/sessionFixtures'
import { TimetablePage } from './TimetablePage'

const mockListSessions = vi.fn()
const mockGetSession = vi.fn()
const mockListStudentSubjects = vi.fn()
const mockListRequests = vi.fn()
const mockFreeSlots = vi.fn()

vi.mock('../lib/api', () => ({
  sessionsApi: {
    list: (...a) => mockListSessions(...a),
    get: (...a) => mockGetSession(...a),
  },
  studentSubjectsApi: { list: (...a) => mockListStudentSubjects(...a) },
  sessionChangeRequestsApi: { list: (...a) => mockListRequests(...a) },
  tutorsApi: { getFreeSlots: (...a) => mockFreeSlots(...a) },
}))

const mockUseAuth = vi.fn()
vi.mock('../auth/useAuth', () => ({ useAuth: () => mockUseAuth() }))

// Renders the URL's query so tests can read what the page put there.
function LocationSpy() {
  return <output data-testid="location">{useLocation().search}</output>
}

const search = () => screen.getByTestId('location').textContent

function renderPage(path = '/timetable') {
  return render(
    <ToastProvider>
      <PageHeaderProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route
              path="/timetable"
              element={
                <>
                  <TimetablePage />
                  <LocationSpy />
                </>
              }
            />
          </Routes>
        </MemoryRouter>
      </PageHeaderProvider>
    </ToastProvider>,
  )
}

const THIS_WEEK = '2026-11-16'
const weekSessions = [
  makeSession({ id: 1, date: '2026-11-16', display_status: 'HELD', status: 'HELD' }),
  makeSession({ id: 2, date: '2026-11-17', start_time: '10:00', end_time: '11:00', display_status: 'UNLOGGED' }),
  makeSession({
    id: 3,
    date: '2026-11-19',
    display_status: 'SCHEDULED',
    pending_request: { id: 9, kind: 'CANCEL', reason: 'Ill' },
    student: { id: 2, name: 'Grace Chirwa', student_number: 'STU-2' },
  }),
  makeSession({ id: 4, date: '2026-11-22', was_moved: true }),
]
// From ?state=: every unlogged session (one from last week), and missed logs.
const unloggedSessions = [
  makeSession({
    id: 20,
    date: '2026-11-15',
    start_time: '18:00',
    end_time: '19:00',
    display_status: 'UNLOGGED',
    log_deadline: '2026-11-16T19:00:00+02:00',
    student: { id: 3, name: 'Chikondi Mbewe', student_number: 'STU-3' },
  }),
  makeSession({ id: 2, date: '2026-11-17', start_time: '13:00', end_time: '14:00', display_status: 'UNLOGGED', log_deadline: '2026-11-18T14:00:00+02:00' }),
]
const missedSessions = [makeSession({ id: 30, date: '2026-11-10', display_status: 'MISSED', log_deadline: '2026-11-11T17:00:00+02:00' })]

function listSessions(params) {
  if (params.state === 'unlogged') return Promise.resolve(unloggedSessions)
  if (params.state === 'missed') return Promise.resolve(missedSessions)
  return Promise.resolve(weekSessions)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 18, 12, 0)) // Wednesday 18 Nov 2026
  mockUseAuth.mockReturnValue({ user: ADMIN_USER, isStaffLevel: true })
  mockListSessions.mockReset().mockImplementation(listSessions)
  mockListStudentSubjects.mockReset().mockResolvedValue([
    makeStudentSubject(),
    makeStudentSubject({ id: 8, student: { id: 2, name: 'Grace Chirwa' }, tutor: { id: 5, name: 'Ms Phiri' } }),
  ])
  mockListRequests.mockReset().mockResolvedValue([{ id: 9 }, { id: 10 }])
  mockFreeSlots.mockReset().mockResolvedValue({
    week_start: THIS_WEEK,
    days: Array.from({ length: 7 }, (_, i) => ({
      weekday: i,
      free: i === 0 ? [{ start_time: '14:00', end_time: '16:00' }] : [],
    })),
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('TimetablePage for staff (master timetable)', () => {
  it('shows the whole week, Monday to Sunday, each session in its day with a status', async () => {
    renderPage()

    expect(await screen.findByText('16 – 22 Nov 2026')).toBeInTheDocument()
    expect(screen.getByText('This week')).toBeInTheDocument()
    expect(mockListSessions).toHaveBeenCalledWith({ from: THIS_WEEK, to: '2026-11-22', tutor: '', subject: '', student: '' })

    const monday = screen.getByTestId('tt-day-0')
    const block = within(monday).getByRole('button', { name: /IGCSE Physics, Takondwa Banda/ })
    expect(block).toHaveAccessibleName(/Mon 16 Nov 16:00–17:00, Mr Banda, Held/)
    expect(block.closest('.tt-session')).toHaveClass('tt-session--held')

    expect(within(screen.getByTestId('tt-day-1')).getByRole('button')).toHaveAccessibleName(/Unlogged/)
    expect(within(screen.getByTestId('tt-day-3')).getByRole('button')).toHaveAccessibleName(/change requested/)
    expect(within(screen.getByTestId('tt-day-6')).getByRole('button').closest('.tt-session')).toHaveClass('tt-session--moved')
    expect(await screen.findByRole('button', { name: '2 unlogged' })).toBeInTheDocument()
  })

  it('counts unlogged sessions from every week and lists them from the button', async () => {
    renderPage()
    const toggle = await screen.findByRole('button', { name: '2 unlogged' })
    expect(mockListSessions).toHaveBeenCalledWith({ state: 'unlogged' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const panel = screen.getByRole('region', { name: 'Waiting to be logged' })
    const rows = within(panel).getAllByRole('button')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('Chikondi Mbewe')
    expect(rows[0]).toHaveTextContent('IGCSE Physics · Mr Banda')
    expect(rows[0]).toHaveTextContent('Sun 15 Nov 18:00–19:00')
    expect(rows[1]).toHaveTextContent('Tue 17 Nov 13:00–14:00')
    expect(rows[1]).toHaveTextContent('2 h 0 min left')
    expect(within(rows[1]).getByText('2 h 0 min left')).toHaveClass('tt-alert__left--urgent')
  })

  it('opens a session from last week ready to log, moving the grid to its week', async () => {
    // Monday morning: Sunday evening's lesson is still inside its 24 hours.
    vi.setSystemTime(new Date(2026, 10, 16, 10, 0))
    mockGetSession.mockResolvedValue(makeSessionDetail({ id: 20, date: '2026-11-15', display_status: 'UNLOGGED', can_log: true }))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '2 unlogged' }))
    const panel = screen.getByRole('region', { name: 'Waiting to be logged' })
    expect(within(panel).getByRole('button', { name: /Chikondi Mbewe/ })).toHaveTextContent('9 h 0 min left')
    fireEvent.click(within(panel).getByRole('button', { name: /Chikondi Mbewe/ }))

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(mockGetSession).toHaveBeenCalledWith(20)
    expect(search()).toContain('session=20')
    expect(search()).toContain('week=2026-11-09')
    expect(await screen.findByText('9 – 15 Nov 2026')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Waiting to be logged' })).not.toBeInTheDocument()
  })

  it('closes the list on Escape and on a click outside', async () => {
    renderPage()
    const toggle = await screen.findByRole('button', { name: '2 unlogged' })
    fireEvent.click(toggle)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('region', { name: 'Waiting to be logged' })).not.toBeInTheDocument()
    expect(toggle).toHaveFocus()
    fireEvent.click(toggle)
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('region', { name: 'Waiting to be logged' })).not.toBeInTheDocument()
  })

  it('shows staff the missed logs too, and narrows both to the tutor filter', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '1 missed' }))
    const panel = screen.getByRole('region', { name: /Missed logs/ })
    expect(within(panel).getByRole('button')).toHaveTextContent('Logging closed')
    fireEvent.change(screen.getByRole('combobox', { name: 'Tutor' }), { target: { value: '5' } })
    await waitFor(() => expect(mockListSessions).toHaveBeenCalledWith({ state: 'unlogged', tutor: '5' }))
    expect(mockListSessions).toHaveBeenCalledWith({ state: 'missed', tutor: '5' })
  })

  it('has a key for every status colour', async () => {
    renderPage()
    const legend = await screen.findByRole('list', { name: 'Key' })
    for (const label of ['Scheduled', 'Unlogged', 'Held', 'Not held', 'Cancelled', 'Moved']) {
      expect(within(legend).getByText(label)).toBeInTheDocument()
    }
    expect(within(legend).queryByText('Free time')).not.toBeInTheDocument()
  })

  it('steps weeks and keeps the week in the URL', async () => {
    renderPage()
    await screen.findByText('16 – 22 Nov 2026')
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }))
    expect(await screen.findByText('23 – 29 Nov 2026')).toBeInTheDocument()
    expect(search()).toContain('week=2026-11-23')
    expect(mockListSessions).toHaveBeenLastCalledWith(expect.objectContaining({ from: '2026-11-23', to: '2026-11-29' }))
    fireEvent.click(screen.getByRole('button', { name: 'This week' }))
    expect(await screen.findByText('16 – 22 Nov 2026')).toBeInTheDocument()
  })

  it('filters by tutor, subject and student, from what is actually booked', async () => {
    renderPage()
    const tutor = await screen.findByRole('combobox', { name: 'Tutor' })
    await waitFor(() => expect(within(tutor).getByRole('option', { name: 'Ms Phiri' })).toBeInTheDocument())
    fireEvent.change(tutor, { target: { value: '5' } })
    await waitFor(() => expect(mockListSessions).toHaveBeenLastCalledWith(expect.objectContaining({ tutor: '5' })))
    expect(search()).toContain('tutor=5')
    expect(within(screen.getByRole('combobox', { name: 'Student' })).getByRole('option', { name: 'Grace Chirwa' })).toBeInTheDocument()
    expect(within(screen.getByRole('combobox', { name: 'Subject' })).getByRole('option', { name: 'IGCSE Physics' })).toBeInTheDocument()
  })

  it('links to pending requests with a count, and has no booking link (booking starts on the student page)', async () => {
    renderPage()
    expect(await screen.findByRole('link', { name: /Requests \(2\)/ })).toHaveAttribute('href', '/timetable/requests')
    expect(screen.queryByRole('link', { name: /Book a student/ })).not.toBeInTheDocument()
  })

  it('opens a session in the panel, and the URL remembers it', async () => {
    mockGetSession.mockResolvedValue(makeSessionDetail({ id: 1 }))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /IGCSE Physics, Takondwa Banda, Mon 16 Nov/ }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(search()).toContain('session=1')
    expect(mockGetSession).toHaveBeenCalledWith(1)
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('opens a linked session on its own week', async () => {
    mockGetSession.mockResolvedValue(makeSessionDetail({ id: 44, date: '2026-12-03' }))
    renderPage('/timetable?session=44')
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(await screen.findByText('30 Nov – 6 Dec 2026')).toBeInTheDocument()
    expect(search()).toContain('session=44')
    expect(search()).toContain('week=2026-11-30')
  })

  it('leaves a week named in the link alone, and adds none for this week', async () => {
    mockGetSession.mockResolvedValue(makeSessionDetail({ id: 1, date: '2026-11-16' }))
    const first = renderPage('/timetable?session=1')
    await screen.findByRole('dialog')
    await screen.findByRole('heading', { name: /Physics/ })
    expect(search()).not.toContain('week=')
    first.unmount()
    mockGetSession.mockResolvedValue(makeSessionDetail({ id: 1, date: '2026-12-03' }))
    renderPage('/timetable?week=2026-11-16&session=1')
    await screen.findByRole('heading', { name: /Physics/ })
    expect(search()).toContain('week=2026-11-16')
  })

  it('shows an empty week plainly', async () => {
    mockListSessions.mockResolvedValueOnce([])
    renderPage()
    expect(await screen.findByText('No sessions this week.')).toBeInTheDocument()
  })

  it('shows a load failure', async () => {
    mockListSessions.mockRejectedValue(new Error('offline'))
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the timetable.')
  })
})

describe('TimetablePage view options', () => {
  const pressed = (group, name) => within(screen.getByRole('group', { name: group })).getByRole('button', { name })
  const dayColumns = () => screen.queryAllByTestId(/^tt-day-/)
  const hourLabels = () => [...document.querySelectorAll('.tt-grid__hour-label')].map((el) => el.textContent)
  // Monday morning, Tuesday afternoon.
  const twoLessons = [
    makeSession({ id: 1, date: '2026-11-16', start_time: '09:00', end_time: '10:00' }),
    makeSession({ id: 2, date: '2026-11-18', start_time: '15:30', end_time: '16:30', student: { id: 2, name: 'Grace Chirwa' } }),
  ]
  const useLessons = () =>
    mockListSessions.mockImplementation((params) => (params.state ? Promise.resolve([]) : Promise.resolve(twoLessons)))

  it('is the week, 07:00 to 21:00, with no URL parameters', async () => {
    renderPage()
    await screen.findByText('16 – 22 Nov 2026')
    await screen.findByTestId('tt-day-0')
    expect(dayColumns()).toHaveLength(7)
    expect(hourLabels()[0]).toBe('07:00')
    expect(hourLabels().at(-1)).toBe('20:00')
    expect(pressed('View', 'Week')).toHaveAttribute('aria-pressed', 'true')
    expect(pressed('Hours', 'All day')).toHaveAttribute('aria-pressed', 'true')
    expect(search()).toBe('')
  })

  it('switches to today alone, steps by day and comes back to that week', async () => {
    useLessons()
    renderPage()
    await screen.findByTestId('tt-day-0')
    fireEvent.click(pressed('View', 'Day'))
    expect(await screen.findByText('Wednesday 18 November 2026')).toBeInTheDocument()
    expect(dayColumns()).toHaveLength(1)
    expect(screen.getByTestId('tt-day-2')).toBeInTheDocument()
    expect(search()).toBe('?view=day&date=2026-11-18')
    expect(screen.queryByRole('group', { name: 'Day' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Today' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Next day' }))
    expect(await screen.findByText('Thursday 19 November 2026')).toBeInTheDocument()
    expect(screen.getByText('No sessions on this day.')).toBeInTheDocument()
    for (let i = 0; i < 4; i += 1) fireEvent.click(screen.getByRole('button', { name: 'Next day' }))
    expect(await screen.findByText('Monday 23 November 2026')).toBeInTheDocument()
    await waitFor(() => expect(mockListSessions).toHaveBeenCalledWith(expect.objectContaining({ from: '2026-11-23' })))

    fireEvent.click(pressed('View', 'Week'))
    expect(await screen.findByText('23 – 29 Nov 2026')).toBeInTheDocument()
    expect(search()).toBe('?week=2026-11-23')
    fireEvent.click(pressed('View', 'Day'))
    expect(await screen.findByText('Monday 23 November 2026')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Today' }))
    expect(await screen.findByText('Wednesday 18 November 2026')).toBeInTheDocument()
  })

  it('fits the hours to the lessons on show, after the day is chosen too', async () => {
    useLessons()
    renderPage()
    await screen.findByTestId('tt-day-0')
    fireEvent.click(pressed('Hours', 'Fit to lessons'))
    await waitFor(() => expect(hourLabels()[0]).toBe('09:00'))
    expect(hourLabels().at(-1)).toBe('16:00')
    expect(search()).toBe('?hours=fit')
    fireEvent.click(pressed('View', 'Day'))
    await waitFor(() => expect(hourLabels()).toEqual(['15:00', '16:00']))
    fireEvent.click(screen.getByRole('button', { name: 'Next day' }))
    expect(await screen.findByText('No lessons in this period.')).toBeInTheDocument()
    expect(hourLabels()[0]).toBe('07:00')
    expect(screen.queryByText('No sessions on this day.')).not.toBeInTheDocument()
  })

  it('Morning hides an afternoon lesson, Afternoon the morning one', async () => {
    useLessons()
    renderPage()
    await screen.findByRole('button', { name: /Grace Chirwa/ })
    fireEvent.click(pressed('Hours', 'Morning'))
    expect(screen.queryByRole('button', { name: /Grace Chirwa/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /IGCSE Physics, Takondwa Banda/ })).toBeInTheDocument()
    expect(hourLabels().at(-1)).toBe('11:00')
    fireEvent.click(pressed('Hours', 'Afternoon'))
    expect(screen.queryByRole('button', { name: /Takondwa Banda/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Grace Chirwa/ })).toBeInTheDocument()
    fireEvent.click(pressed('Hours', 'All day'))
    expect(search()).toBe('')
  })

  it('keeps the choices through a reload from the URL', async () => {
    useLessons()
    renderPage('/timetable?view=day&date=2026-11-16&hours=morning')
    expect(await screen.findByText('Monday 16 November 2026')).toBeInTheDocument()
    await screen.findByRole('button', { name: /Takondwa Banda/ })
    expect(dayColumns()).toHaveLength(1)
    expect(pressed('View', 'Day')).toHaveAttribute('aria-pressed', 'true')
    expect(pressed('Hours', 'Morning')).toHaveAttribute('aria-pressed', 'true')
    expect(hourLabels().at(-1)).toBe('11:00')
  })

  it('puts the view choices beside the date, and the request buttons on the row below', async () => {
    renderPage()
    const alert = await screen.findByRole('button', { name: '2 unlogged' })
    expect(screen.getByRole('group', { name: 'View' }).closest('.tt-toolbar')).not.toBeNull()
    expect(alert.closest('.tt-controls')).not.toBeNull()
    expect(screen.getByRole('link', { name: /Requests/ }).closest('.tt-controls')).not.toBeNull()
  })

  it('ignores nonsense in the URL', async () => {
    renderPage('/timetable?view=month&date=soon&hours=night')
    await screen.findByTestId('tt-day-0')
    expect(dayColumns()).toHaveLength(7)
    expect(pressed('Hours', 'All day')).toHaveAttribute('aria-pressed', 'true')
  })

  it('opens a linked session on its own day', async () => {
    mockGetSession.mockResolvedValue(makeSessionDetail({ id: 44, date: '2026-12-03' }))
    renderPage('/timetable?view=day&session=44')
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(await screen.findByText('Thursday 3 December 2026')).toBeInTheDocument()
    expect(search()).toContain('date=2026-12-03')
    expect(search()).toContain('session=44')
  })

  it('moves Day view to the day of a session chosen from the unlogged list', async () => {
    mockGetSession.mockResolvedValue(makeSessionDetail({ id: 20, date: '2026-11-15' }))
    renderPage('/timetable?view=day&date=2026-11-18')
    fireEvent.click(await screen.findByRole('button', { name: '2 unlogged' }))
    fireEvent.click(screen.getByRole('button', { name: /Chikondi Mbewe/ }))
    expect(await screen.findByText('Sunday 15 November 2026')).toBeInTheDocument()
    expect(search()).toContain('session=20')
    expect(search()).toContain('view=day')
  })
})

describe('TimetablePage for a tutor', () => {
  beforeEach(() => {
    mockUseAuth.mockReturnValue({ user: TUTOR_USER, isStaffLevel: false })
  })

  it('shows their own week with free time shaded and no staff tools', async () => {
    renderPage()
    await screen.findByText('16 – 22 Nov 2026')
    await waitFor(() => expect(within(screen.getByTestId('tt-day-0')).getAllByTestId('tt-free')).toHaveLength(1))
    expect(mockFreeSlots).toHaveBeenCalledWith(4, THIS_WEEK)
    expect(mockListSessions).toHaveBeenCalledWith({ from: THIS_WEEK, to: '2026-11-22' })
    expect(within(screen.getByRole('list', { name: 'Key' })).getByText('Free time')).toBeInTheDocument()

    expect(screen.queryByRole('combobox', { name: 'Tutor' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Requests/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Book a student/ })).not.toBeInTheDocument()
    expect(mockListStudentSubjects).not.toHaveBeenCalled()
    expect(mockListRequests).not.toHaveBeenCalled()
  })

  it('shows their unlogged count but not the missed one', async () => {
    renderPage()
    expect(await screen.findByRole('button', { name: '2 unlogged' })).toBeInTheDocument()
    expect(mockListSessions).toHaveBeenCalledWith({ state: 'unlogged' })
    expect(mockListSessions).not.toHaveBeenCalledWith(expect.objectContaining({ state: 'missed' }))
    expect(screen.queryByRole('button', { name: /missed/ })).not.toBeInTheDocument()
  })

  it('switches the visible day on a phone', async () => {
    renderPage()
    await screen.findByText('16 – 22 Nov 2026')
    const tabs = screen.getByRole('group', { name: 'Day' })
    expect(within(tabs).getByRole('button', { name: 'Wed' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('tt-day-0')).toHaveClass('tt-grid__hide-mobile')
    fireEvent.click(within(tabs).getByRole('button', { name: 'Mon' }))
    expect(screen.getByTestId('tt-day-0')).not.toHaveClass('tt-grid__hide-mobile')
  })
})
