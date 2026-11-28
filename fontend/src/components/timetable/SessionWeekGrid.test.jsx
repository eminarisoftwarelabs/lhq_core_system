import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { toGridItems } from '../../lib/sessions'
import { makeSession } from '../../test-utils/sessionFixtures'
import { SessionWeekGrid } from './SessionWeekGrid'

const WEEK = '2026-11-16'

function renderGrid(sessions, props = {}) {
  const onOpen = vi.fn()
  render(
    <SessionWeekGrid
      weekStart={WEEK}
      items={toGridItems(sessions, WEEK)}
      bounds={{ start: 13 * 60, end: 19 * 60 }}
      free={null}
      showTutor
      todayIndex={2}
      nowMinutes={14 * 60}
      mobileDay={2}
      onOpen={onOpen}
      {...props}
    />,
  )
  return onOpen
}

describe('SessionWeekGrid', () => {
  it('draws seven day columns with their dates and marks today', () => {
    renderGrid([])
    for (let day = 0; day < 7; day += 1) expect(screen.getByTestId(`tt-day-${day}`)).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Sunday Sun 22 Nov' })).toBeInTheDocument()
    expect(screen.getByTestId('tt-day-2')).toHaveClass('tt-grid__column--today')
    expect(screen.getByText('13:00')).toBeInTheDocument()
  })

  it('positions a session by its times and colours it by status', () => {
    renderGrid([makeSession({ date: '2026-11-18', start_time: '16:00', end_time: '17:30', display_status: 'UNLOGGED' })])
    const block = within(screen.getByTestId('tt-day-2')).getByRole('button').closest('.tt-session')
    expect(block).toHaveClass('tt-session--unlogged')
    expect(block.style.top).toBe('50%')
    expect(block.style.height).toBe('calc(25%)')
  })

  it('marks an unlogged block with a clock and the word Unlogged, and keeps only the colour when compact', () => {
    renderGrid([
      makeSession({ id: 1, date: '2026-11-16', start_time: '14:00', end_time: '15:00', display_status: 'UNLOGGED' }),
      makeSession({ id: 2, date: '2026-11-17', start_time: '14:00', end_time: '14:30', display_status: 'UNLOGGED' }),
      makeSession({ id: 3, date: '2026-11-18', start_time: '14:00', end_time: '15:00', display_status: 'SCHEDULED' }),
    ])
    const full = within(screen.getByTestId('tt-day-0')).getByRole('button').closest('.tt-session')
    expect(full).toHaveClass('tt-session--unlogged')
    expect(within(full).getByText('Unlogged')).toHaveClass('tt-session__badge')
    expect(full.querySelector('.tt-session__badge svg')).not.toBeNull()
    // Compact blocks keep the badge in the markup; CSS hides it for space.
    expect(within(screen.getByTestId('tt-day-1')).getByRole('button').closest('.tt-session')).toHaveClass('tt-session--unlogged', 'tt-session--compact')
    expect(within(screen.getByTestId('tt-day-2')).queryByText('Unlogged')).not.toBeInTheDocument()
  })

  it('shows tutor names only when asked, and puts overlapping sessions side by side', () => {
    renderGrid(
      [
        makeSession({ id: 1, date: '2026-11-16', start_time: '14:00', end_time: '15:00' }),
        makeSession({ id: 2, date: '2026-11-16', start_time: '14:30', end_time: '15:30' }),
      ],
      { showTutor: false },
    )
    const blocks = within(screen.getByTestId('tt-day-0')).getAllByRole('button')
    expect(blocks[0]).not.toHaveAccessibleName(/Mr Banda/)
    expect(blocks[0].closest('.tt-session').style.width).toBe('calc(50% - 4px)')
    expect(blocks[1].closest('.tt-session').style.left).toBe('calc(50% + 2px)')
  })

  it('flags moved, online and pending sessions in the accessible name', () => {
    renderGrid([
      makeSession({ date: '2026-11-17', was_moved: true, mode: 'ONLINE', pending_request: { id: 1 } }),
    ])
    expect(within(screen.getByTestId('tt-day-1')).getByRole('button')).toHaveAccessibleName(/change requested, moved/)
  })

  it('colours an upcoming moved session as Moved, and a logged one by its log', () => {
    renderGrid([
      makeSession({ id: 1, date: '2026-11-16', was_moved: true }),
      makeSession({ id: 2, date: '2026-11-17', was_moved: true, status: 'HELD', display_status: 'HELD' }),
    ])
    const block = (day) => within(screen.getByTestId(`tt-day-${day}`)).getByRole('button').closest('.tt-session')
    expect(block(0)).toHaveClass('tt-session--moved')
    expect(block(1)).toHaveClass('tt-session--held')
  })

  it('shades free time', () => {
    renderGrid([], { free: [[{ start_time: '14:00', end_time: '16:00' }], [], [], [], [], [], []] })
    const free = within(screen.getByTestId('tt-day-0')).getByTestId('tt-free')
    expect(free).toHaveAttribute('title', 'Free 14:00–16:00')
  })

  it('shows one wide day with the subject, student, tutor and status', () => {
    renderGrid(
      [
        makeSession({ id: 1, date: '2026-11-17', start_time: '14:00', end_time: '14:30', status: 'HELD', display_status: 'HELD' }),
        makeSession({ id: 2, date: '2026-11-18' }),
      ],
      { onlyDay: 1 },
    )
    expect(screen.getByTestId('tt-day-1')).not.toHaveClass('tt-grid__hide-mobile')
    expect(screen.queryByTestId('tt-day-2')).not.toBeInTheDocument()
    const block = within(screen.getByTestId('tt-day-1')).getByRole('button')
    expect(block).toHaveTextContent('IGCSE Physics')
    expect(block).toHaveTextContent('Takondwa Banda · Mr Banda')
    expect(within(block).getByText('Held')).toHaveClass('tt-session__status')
    expect(block.closest('.tt-grid')).toHaveClass('tt-grid--day')
  })

  it('cuts a lesson at the window edge, marks it, and leaves out what is outside', () => {
    renderGrid(
      [
        makeSession({ id: 1, date: '2026-11-16', start_time: '11:30', end_time: '12:30' }),
        makeSession({ id: 2, date: '2026-11-17', start_time: '14:00', end_time: '15:00' }),
      ],
      {
        bounds: { start: 7 * 60, end: 12 * 60 },
        free: [[{ start_time: '10:00', end_time: '13:00' }], [{ start_time: '14:00', end_time: '16:00' }], [], [], [], [], []],
      },
    )
    const button = within(screen.getByTestId('tt-day-0')).getByRole('button')
    expect(button).toHaveAccessibleName(/11:30–12:30.*continues after 12:00/)
    const block = button.closest('.tt-session')
    expect(block).toHaveClass('tt-session--cut-after')
    expect(block).not.toHaveClass('tt-session--cut-before')
    expect(block.style.top).toBe('90%')
    expect(block.style.height).toBe('calc(10%)')
    expect(block.querySelector('.tt-session__more--after')).not.toBeNull()
    expect(within(screen.getByTestId('tt-day-1')).queryByRole('button')).not.toBeInTheDocument()
    expect(within(screen.getByTestId('tt-day-0')).getByTestId('tt-free').style.height).toBe('calc(40%)')
    expect(within(screen.getByTestId('tt-day-1')).queryByTestId('tt-free')).not.toBeInTheDocument()
  })

  it('opens a session on click', () => {
    const session = makeSession({ date: '2026-11-20' })
    const onOpen = renderGrid([session])
    fireEvent.click(within(screen.getByTestId('tt-day-4')).getByRole('button'))
    expect(onOpen).toHaveBeenCalledWith(session)
  })
})
