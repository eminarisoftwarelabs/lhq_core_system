import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NotificationBell } from '../components/layout/NotificationBell'
import { PageHeaderProvider } from '../components/layout/PageHeaderProvider'
import { ToastProvider } from '../components/toast/ToastProvider'
import { ApiError } from '../lib/apiClient'
import { ADMIN_USER, TUTOR_USER } from '../test-utils/sessionFixtures'
import { SessionChangeRequestDetailPage } from './SessionChangeRequestDetailPage'

const mockGet = vi.fn()
const mockApprove = vi.fn()
const mockReject = vi.fn()
const mockWithdraw = vi.fn()
const mockNotifications = vi.fn()
const mockMarkRead = vi.fn()
vi.mock('../lib/api', () => ({
  sessionChangeRequestsApi: {
    get: (...a) => mockGet(...a),
    approve: (...a) => mockApprove(...a),
    reject: (...a) => mockReject(...a),
    withdraw: (...a) => mockWithdraw(...a),
  },
  notificationsApi: { list: (...a) => mockNotifications(...a), markRead: (...a) => mockMarkRead(...a) },
}))
const mockUseAuth = vi.fn()
vi.mock('../auth/useAuth', () => ({ useAuth: () => mockUseAuth() }))

const request = {
  id: 5,
  session: 101,
  kind: 'MOVE',
  status: 'PENDING',
  reason: 'School exam',
  created_at: '2026-11-18T10:00:00+02:00',
  reviewed_by_name: null,
  reviewed_at: null,
  reject_reason: '',
  new_date: '2026-11-24',
  new_start_time: '10:00',
  new_end_time: '11:00',
  current: { date: '2026-11-23', start_time: '16:00', end_time: '17:00', status: 'SCHEDULED' },
  student: { id: 1, name: 'Takondwa Banda' },
  subject: { id: 3, display_name: 'IGCSE Physics' },
  tutor: { id: 4, name: 'Mr Banda', user_id: TUTOR_USER.id },
}
const rejected = {
  ...request,
  status: 'REJECTED',
  reviewed_by_name: 'Wanangwa',
  reviewed_at: '2026-11-18T12:00:00+02:00',
  reject_reason: 'Exams week.\nNo rooms are free until December.',
}

function renderPage(path = '/timetable/requests/5', extra = null) {
  return render(
    <ToastProvider>
      <PageHeaderProvider>
        <MemoryRouter initialEntries={[path]}>
          {extra}
          <Routes>
            <Route path="/" element={<p>Home</p>} />
            <Route path="/timetable/requests/:id" element={<SessionChangeRequestDetailPage />} />
          </Routes>
        </MemoryRouter>
      </PageHeaderProvider>
    </ToastProvider>,
  )
}

const asTutor = () => mockUseAuth.mockReturnValue({ user: TUTOR_USER, isStaffLevel: false })
const asAdmin = () => mockUseAuth.mockReturnValue({ user: ADMIN_USER, isStaffLevel: true })

beforeEach(() => {
  asTutor()
  mockGet.mockResolvedValue(request)
})

afterEach(() => vi.clearAllMocks())

describe('SessionChangeRequestDetailPage', () => {
  it('shows the status, what was asked, both times and the tutor’s reason', async () => {
    renderPage()
    expect(await screen.findByRole('status', { name: 'Request status' })).toHaveTextContent('Pending')
    expect(screen.getByRole('heading', { name: 'Move request' })).toBeInTheDocument()
    expect(screen.getByText('Move IGCSE Physics with Takondwa Banda')).toBeInTheDocument()
    expect(screen.getByText('Mr Banda')).toBeInTheDocument()
    expect(screen.getByText('Mon 23 Nov, 16:00–17:00')).toBeInTheDocument()
    expect(screen.getByText('Tue 24 Nov, 10:00–11:00')).toBeInTheDocument()
    expect(screen.getByText('School exam')).toBeInTheDocument()
    expect(screen.getByText('No answer yet.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Open session/ })).toHaveAttribute('href', '/timetable?session=101')
    expect(mockGet).toHaveBeenCalledWith('5')
  })

  it('shows who rejected it, when, and the full reason, with no actions', async () => {
    mockGet.mockResolvedValue(rejected)
    renderPage()
    expect(await screen.findByRole('status', { name: 'Request status' })).toHaveTextContent('Rejected')
    expect(screen.getByText(/by Wanangwa on Nov 18/)).toBeInTheDocument()
    expect(screen.getByText(/Exams week\./).textContent).toBe('Exams week.\nNo rooms are free until December.')
    expect(screen.getByText('Session now')).toBeInTheDocument()
    for (const name of ['Approve', 'Reject', 'Withdraw request']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
    }
  })

  it('shows admin’s note on an approved request, and nothing when there is none', async () => {
    mockGet.mockResolvedValue({ ...rejected, status: 'APPROVED', reject_reason: '', approval_note: 'Please give 48 hours’ notice.' })
    const first = renderPage()
    expect(await screen.findByText('Note from admin')).toBeInTheDocument()
    expect(screen.getByText('Please give 48 hours’ notice.')).toBeInTheDocument()
    first.unmount()

    mockGet.mockResolvedValue({ ...rejected, status: 'APPROVED', reject_reason: '', approval_note: '' })
    renderPage()
    expect(await screen.findByText(/by Wanangwa/)).toBeInTheDocument()
    expect(screen.queryByText('Note from admin')).not.toBeInTheDocument()
  })

  it('gives the tutor Withdraw while pending, and nothing else', async () => {
    mockWithdraw.mockResolvedValue({ ...request, status: 'CANCELLED' })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Withdraw request' }))
    await waitFor(() => expect(screen.getByRole('status', { name: 'Request status' })).toHaveTextContent('Withdrawn'))
    expect(mockWithdraw).toHaveBeenCalledWith(5)
    expect(screen.queryByRole('button', { name: 'Withdraw request' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to dashboard' })).toHaveAttribute('href', '/')
  })

  it('lets staff approve on the page', async () => {
    asAdmin()
    mockApprove.mockResolvedValue({ ...request, status: 'APPROVED', reviewed_by_name: 'Wanangwa', reviewed_at: rejected.reviewed_at })
    renderPage()
    expect(screen.queryByRole('button', { name: 'Withdraw request' })).not.toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }))
    fireEvent.click(screen.getByRole('button', { name: 'Approve request' }))
    await waitFor(() => expect(screen.getByRole('status', { name: 'Request status' })).toHaveTextContent('Approved'))
    expect(mockApprove).toHaveBeenCalledWith(5, false, '')
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'All requests' })).toHaveAttribute('href', '/timetable/requests')
  })

  it('lets staff reject with a reason that then shows as the answer', async () => {
    asAdmin()
    mockReject.mockResolvedValue(rejected)
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Reject' }))
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: 'Exams week.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Reject request' }))
    await waitFor(() => expect(screen.getByRole('status', { name: 'Request status' })).toHaveTextContent('Rejected'))
    expect(screen.getByText(/No rooms are free/)).toBeInTheDocument()
  })

  it('says when the request is gone or not theirs', async () => {
    mockGet.mockRejectedValue(new ApiError(404, { detail: 'Not found.' }))
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('This request no longer exists.')
  })

  it('is where a notification click lands, loading it afresh each time', async () => {
    mockGet.mockResolvedValue(rejected)
    mockNotifications.mockResolvedValue({
      unread_count: 1,
      results: [
        { id: 9, message: 'Your request was not approved. Tap to see why.', link: '/timetable/requests/5', is_read: false, created_at: rejected.reviewed_at },
      ],
    })
    mockMarkRead.mockResolvedValue({})
    renderPage('/', <NotificationBell />)
    expect(screen.getByText('Home')).toBeInTheDocument()

    const openNotice = async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Notifications/ }))
      const menu = screen.getByRole('menu', { name: 'Notifications' })
      fireEvent.click(await within(menu).findByRole('menuitem', { name: /Tap to see why/ }))
    }
    await openNotice()
    expect(await screen.findByText(/No rooms are free/)).toBeInTheDocument()
    expect(mockMarkRead).toHaveBeenCalledWith(9)
    await openNotice()
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2))
  })
})
