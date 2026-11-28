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

afterEach(() => vi.clearAllMocks())

describe('RequestActions', () => {
  it('approves, asking for Book anyway when the move now clashes', async () => {
    mockApprove.mockRejectedValueOnce(conflictError(ApiError)).mockResolvedValueOnce({ id: 5, status: 'APPROVED' })
    const onReviewed = renderActions()
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Book anyway' }))
    await waitFor(() => expect(onReviewed).toHaveBeenCalledWith({ id: 5, status: 'APPROVED' }))
    expect(mockApprove.mock.calls).toEqual([
      [5, false],
      [5, true],
    ])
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
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('This request is already withdrawn.')
  })
})
