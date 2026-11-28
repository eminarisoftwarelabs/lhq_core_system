import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MyRequestsCard } from './MyRequestsCard'

const mockList = vi.fn()
vi.mock('../../lib/api', () => ({ sessionChangeRequestsApi: { list: (...a) => mockList(...a) } }))

const base = { student: { name: 'Takondwa Banda' }, subject: { display_name: 'IGCSE Physics' }, reject_reason: '' }

function renderCard() {
  return render(
    <MemoryRouter>
      <MyRequestsCard />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 18, 12, 0))
})

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('MyRequestsCard', () => {
  it('lists pending and recent decisions, each linking to its request page', async () => {
    mockList.mockResolvedValue([
      { ...base, id: 3, kind: 'MOVE', status: 'REJECTED', reject_reason: 'Exams week.\nAsk again in December.' },
      { ...base, id: 2, kind: 'CANCEL', status: 'PENDING' },
      { ...base, id: 1, kind: 'MOVE', status: 'APPROVED' },
    ])
    renderCard()

    const rows = await screen.findAllByRole('link')
    expect(mockList).toHaveBeenCalledWith({ since: '2026-11-04' })
    expect(rows.map((r) => r.getAttribute('href'))).toEqual([
      '/timetable/requests/3',
      '/timetable/requests/2',
      '/timetable/requests/1',
    ])
    expect(rows[0]).toHaveTextContent('Move · IGCSE Physics')
    expect(rows[0]).toHaveTextContent('Takondwa Banda')
    expect(within(rows[0]).getByText('Rejected')).toHaveClass('status-pill--rejected')
    expect(within(rows[0]).getByText('Exams week.')).toBeInTheDocument()
    expect(rows[0]).not.toHaveTextContent('Ask again')
    expect(within(rows[1]).getByText('Pending')).toBeInTheDocument()
    expect(within(rows[2]).getByText('Approved')).toBeInTheDocument()
  })

  it('says when there is nothing recent', async () => {
    mockList.mockResolvedValue([])
    renderCard()
    expect(await screen.findByText('No recent requests.')).toBeInTheDocument()
  })

  it('reports a load failure', async () => {
    mockList.mockRejectedValue(new Error('offline'))
    renderCard()
    expect(await screen.findByText('Could not load your requests.')).toBeInTheDocument()
  })
})
