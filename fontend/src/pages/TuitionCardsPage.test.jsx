import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PageHeaderProvider } from '../components/layout/PageHeaderProvider'
import { TuitionCardsPage } from './TuitionCardsPage'

const mockList = vi.fn()
vi.mock('../lib/api', () => ({ tuitionCardsApi: { list: (...a) => mockList(...a) } }))

function renderPage() {
  return render(
    <PageHeaderProvider>
      <MemoryRouter>
        <TuitionCardsPage />
      </MemoryRouter>
    </PageHeaderProvider>,
  )
}

afterEach(() => vi.clearAllMocks())

describe('TuitionCardsPage', () => {
  it('lists new cards with student, year, subjects, parent phone and a New badge', async () => {
    mockList.mockResolvedValue([
      {
        id: 4,
        status: 'NEW',
        student_name: 'Thoko Phiri',
        year_group: 10,
        subjects_count: 3,
        parent_name: 'Chikondi Phiri',
        parent_phone: '+265 991 234 567',
        submitted_at: '2026-12-01T09:30:00+02:00',
      },
    ])
    renderPage()
    const row = await screen.findByRole('link', { name: /Thoko Phiri/ })
    expect(mockList).toHaveBeenCalledWith({ status: 'NEW' })
    expect(row).toHaveAttribute('href', '/tuition-cards/4')
    expect(row).toHaveTextContent('Thoko Phiri · Year 10')
    expect(row).toHaveTextContent('3 subjects · Chikondi Phiri, +265 991 234 567')
    expect(row).toHaveTextContent('Dec 1')
    expect(screen.getByText('New')).toHaveClass('status-pill--card-new')
  })

  it('shows the checklist link with Copy link and Send on WhatsApp above the list', async () => {
    mockList.mockResolvedValue([])
    renderPage()
    expect(screen.getByRole('textbox', { name: 'Checklist link' })).toHaveValue(`${window.location.origin}/checklist`)
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Send on WhatsApp' })).toHaveAttribute('href', expect.stringMatching(/^https:\/\/wa\.me\/\?text=/))
    expect(screen.queryByText(/From the topic checklist at/)).not.toBeInTheDocument()
    expect(await screen.findByText('No new checklists.')).toBeInTheDocument()
  })

  it('says when there are none, and when loading fails', async () => {
    mockList.mockResolvedValueOnce([])
    const { unmount } = renderPage()
    expect(await screen.findByText('No new checklists.')).toBeInTheDocument()
    unmount()
    mockList.mockRejectedValueOnce(new Error('down'))
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the tuition cards.')
  })
})
