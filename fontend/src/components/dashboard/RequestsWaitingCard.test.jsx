import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RequestsWaitingCard } from './RequestsWaitingCard'

const mockList = vi.fn()
vi.mock('../../lib/api', () => ({ sessionChangeRequestsApi: { list: (...a) => mockList(...a) } }))

const base = {
  student: { name: 'Takondwa Banda' },
  subject: { display_name: 'IGCSE Physics' },
  tutor: { name: 'Mr Banda' },
  current: { date: '2026-11-23', start_time: '16:00', end_time: '17:00' },
}

function renderCard() {
  return render(
    <MemoryRouter>
      <RequestsWaitingCard />
    </MemoryRouter>,
  )
}

afterEach(() => vi.clearAllMocks())

describe('RequestsWaitingCard', () => {
  it('lists pending requests with the requested time, linking to each and to the list', async () => {
    mockList.mockResolvedValue([
      { ...base, id: 1, kind: 'MOVE', new_date: '2026-11-24', new_start_time: '10:00', new_end_time: '11:00' },
      { ...base, id: 2, kind: 'CANCEL' },
    ])
    renderCard()

    const move = await screen.findByRole('link', { name: /Move to Tue 24 Nov/ })
    expect(mockList).toHaveBeenCalledWith({ status: 'PENDING' })
    expect(move).toHaveAttribute('href', '/timetable/requests/1')
    expect(move).toHaveTextContent('Mr Banda · Takondwa Banda')
    expect(move).toHaveTextContent('IGCSE Physics')
    expect(move).toHaveTextContent('Move to Tue 24 Nov, 10:00–11:00')
    expect(screen.getByRole('link', { name: /Cancel Mon 23 Nov, 16:00–17:00/ })).toHaveAttribute('href', '/timetable/requests/2')
    expect(screen.getByRole('link', { name: 'View all' })).toHaveAttribute('href', '/timetable/requests')
  })

  it('is hidden when nothing is waiting', async () => {
    mockList.mockResolvedValue([])
    const { container } = renderCard()
    await waitFor(() => expect(mockList).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('says when the requests could not be loaded', async () => {
    mockList.mockRejectedValue(new Error('offline'))
    renderCard()
    expect(await screen.findByText('Could not load session requests.')).toBeInTheDocument()
  })
})
