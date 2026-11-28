import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { makeSession } from '../../test-utils/sessionFixtures'
import { SessionAlertMenu } from './SessionAlertMenu'

const NOW = new Date('2026-11-18T12:00:00+02:00')
const UNLOGGED = [
  makeSession({ id: 1, date: '2026-11-17', start_time: '16:00', end_time: '17:00', log_deadline: '2026-11-18T17:00:00+02:00' }),
  makeSession({
    id: 2,
    date: '2026-11-17',
    start_time: '13:00',
    end_time: '14:00',
    log_deadline: '2026-11-18T14:00:00+02:00',
    student: { id: 2, name: 'Grace Chirwa', student_number: 'STU-2' },
  }),
]

function renderMenu(props = {}) {
  const onOpen = vi.fn()
  render(
    <div>
      <SessionAlertMenu kind="unlogged" sessions={UNLOGGED} onOpen={onOpen} now={NOW} {...props} />
      <p>Outside</p>
    </div>,
  )
  return onOpen
}

describe('SessionAlertMenu', () => {
  it('is a button with the count that opens a list of the sessions', () => {
    renderMenu()
    const toggle = screen.getByRole('button', { name: '2 unlogged' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const panel = screen.getByRole('region', { name: 'Waiting to be logged' })
    expect(toggle).toHaveAttribute('aria-controls', panel.id)
    const rows = within(within(panel).getByRole('list')).getAllByRole('button')
    expect(rows[0]).toHaveTextContent('Takondwa Banda')
    expect(rows[0]).toHaveTextContent('IGCSE Physics')
    expect(rows[0]).not.toHaveTextContent('Mr Banda')
    expect(rows[0]).toHaveTextContent('Tue 17 Nov 16:00–17:00')
    expect(rows[0]).toHaveTextContent('5 h 0 min left')
    expect(within(rows[1]).getByText('2 h 0 min left')).toHaveClass('tt-alert__left--urgent')
  })

  it('names the tutor for staff', () => {
    renderMenu({ showTutor: true })
    fireEvent.click(screen.getByRole('button', { name: '2 unlogged' }))
    expect(screen.getAllByText('IGCSE Physics · Mr Banda')).toHaveLength(2)
  })

  it('opens the chosen session and closes', () => {
    const onOpen = renderMenu()
    fireEvent.click(screen.getByRole('button', { name: '2 unlogged' }))
    fireEvent.click(screen.getByRole('button', { name: /Grace Chirwa/ }))
    expect(onOpen).toHaveBeenCalledWith(UNLOGGED[1])
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
  })

  it('closes on Escape (back to the button) and on a click outside, but not on a click inside', () => {
    renderMenu()
    const toggle = screen.getByRole('button', { name: '2 unlogged' })
    fireEvent.click(toggle)
    fireEvent.mouseDown(screen.getByRole('region'))
    expect(screen.getByRole('region')).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    expect(toggle).toHaveFocus()
    fireEvent.click(toggle)
    fireEvent.mouseDown(screen.getByText('Outside'))
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
  })

  it('shows missed logs as closed, in their own tone', () => {
    renderMenu({ kind: 'missed', sessions: [UNLOGGED[0]] })
    const toggle = screen.getByRole('button', { name: '1 missed' })
    expect(toggle).toHaveClass('tt-alert__toggle--missed')
    fireEvent.click(toggle)
    expect(screen.getByRole('region', { name: /Missed logs/ })).toHaveTextContent('Logging closed')
  })

  it('renders nothing when there are none', () => {
    const { container } = render(<SessionAlertMenu kind="unlogged" sessions={[]} onOpen={() => {}} />)
    expect(container).toBeEmptyDOMElement()
  })
})
