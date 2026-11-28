import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../lib/apiClient'
import { conflictError } from '../../test-utils/sessionFixtures'
import { ToastProvider } from '../toast/ToastProvider'
import { RequestActions } from './RequestActions'

const mockApprove = vi.fn()
const mockReject = vi.fn()
vi.mock('../../lib/api', () => ({
  sessionChangeRequestsApi: { approve: (...a) => mockApprove(...a), reject: (...a) => mockReject(...a) },
}))

function renderActions() {
  const onReviewed = vi.fn()
  render(
    <ToastProvider>
      <RequestActions request={{ id: 5 }} onReviewed={onReviewed} />
    </ToastProvider>,
  )
  return onReviewed
}

function approveWith(note) {
  fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
  if (note) fireEvent.change(screen.getByLabelText(/Add a note/), { target: { value: note } })
  fireEvent.click(screen.getByRole('button', { name: 'Approve request' }))
}

afterEach(() => vi.clearAllMocks())

describe('RequestActions', () => {
  it('approves, asking for Book anyway when the move now clashes', async () => {
    mockApprove.mockRejectedValueOnce(conflictError(ApiError)).mockResolvedValueOnce({ id: 5, status: 'APPROVED' })
    const onReviewed = renderActions()
    approveWith()
    fireEvent.click(await screen.findByRole('button', { name: 'Book anyway' }))
    await waitFor(() => expect(onReviewed).toHaveBeenCalledWith({ id: 5, status: 'APPROVED' }))
    expect(mockApprove.mock.calls).toEqual([
      [5, false, ''],
      [5, true, ''],
    ])
  })

  it('asks for an optional note before approving and sends it', async () => {
    mockApprove.mockResolvedValue({ id: 5, status: 'APPROVED' })
    renderActions()
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    expect(mockApprove).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Add a note for the tutor (optional)'), { target: { value: 'More notice please' } })
    fireEvent.click(screen.getByRole('button', { name: 'Approve request' }))
    expect(screen.getByRole('button', { name: 'Approving…' })).toBeDisabled()
    await waitFor(() => expect(mockApprove).toHaveBeenCalledWith(5, false, 'More notice please'))
  })

  it('keeps the note through a clash warning, whether booked anyway or cancelled', async () => {
    mockApprove.mockRejectedValue(conflictError(ApiError))
    renderActions()
    approveWith('Just this once')
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
    expect(screen.getByLabelText(/Add a note/)).toHaveValue('Just this once')
    fireEvent.click(screen.getByRole('button', { name: 'Approve request' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Book anyway' }))
    await waitFor(() => expect(mockApprove).toHaveBeenLastCalledWith(5, true, 'Just this once'))
  })

  it('rejects only with a reason', async () => {
    mockReject.mockResolvedValue({ id: 5, status: 'REJECTED' })
    const onReviewed = renderActions()
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }))
    const submit = screen.getByRole('button', { name: 'Reject request' })
    expect(submit).toBeDisabled()
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: 'Exams week' } })
    fireEvent.click(submit)
    await waitFor(() => expect(onReviewed).toHaveBeenCalled())
    expect(mockReject).toHaveBeenCalledWith(5, 'Exams week')
  })

  it('shows why an approval was refused', async () => {
    mockApprove.mockRejectedValue(new ApiError(400, { detail: ['This request is already withdrawn.'] }))
    renderActions()
    approveWith()
    expect(await screen.findByRole('alert')).toHaveTextContent('This request is already withdrawn.')
  })
})
