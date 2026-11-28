import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeSessionDetail } from '../../test-utils/sessionFixtures'
import { checkAllowsSubmit, moveSummary } from '../../lib/sessions'
import { MoveTimePicker } from './MoveTimePicker'

const mockOptions = vi.fn()
const mockCheck = vi.fn()

vi.mock('../../lib/api', () => ({
  sessionsApi: {
    moveOptions: (...a) => mockOptions(...a),
    checkMove: (...a) => mockCheck(...a),
  },
}))

const TWO_DAYS = {
  length_minutes: 60,
  days: [
    { date: '2026-11-24', times: [{ start: '14:00', end: '15:00' }, { start: '15:30', end: '16:30' }] },
    { date: '2026-11-25', times: [{ start: '09:00', end: '10:00' }] },
  ],
}

function Harness({ asStaff = true, onCheck = () => {} }) {
  const [value, setValue] = useState(null)
  return (
    <>
      <MoveTimePicker session={makeSessionDetail({ date: '2026-11-23' })} asStaff={asStaff} value={value} onChange={setValue} onCheck={onCheck} />
      <output data-testid="value">{JSON.stringify(value)}</output>
    </>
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

describe('MoveTimePicker: suggestions', () => {
  it('lists free times grouped by day for the next two weeks and picks one', async () => {
    mockOptions.mockResolvedValue(TWO_DAYS)
    render(<Harness />)

    expect(await screen.findByText('60 minute lesson')).toBeInTheDocument()
    expect(mockOptions).toHaveBeenCalledWith(101, { from: '2026-11-18', to: '2026-12-01' })
    const tuesday = screen.getByRole('group', { name: 'Tue 24 Nov' })
    expect(within(tuesday).getAllByRole('button').map((b) => b.textContent)).toEqual(['14:00', '15:30'])
    expect(screen.getByRole('group', { name: 'Wed 25 Nov' })).toBeInTheDocument()

    const time = within(tuesday).getByRole('button', { name: 'Tue 24 Nov 15:30 to 16:30' })
    expect(time).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(time)
    expect(time).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Move to Tue 24 Nov, 15:30 to 16:30')).toBeInTheDocument()
    expect(JSON.parse(screen.getByTestId('value').textContent)).toEqual({ date: '2026-11-24', start: '15:30', end: '16:30' })
  })

  it('Show next week loads seven more days, up to 28 days ahead', async () => {
    mockOptions
      .mockResolvedValueOnce(TWO_DAYS)
      .mockResolvedValueOnce({ length_minutes: 60, days: [{ date: '2026-12-03', times: [{ start: '10:00', end: '11:00' }] }] })
      .mockResolvedValueOnce({ length_minutes: 60, days: [] })
    render(<Harness />)

    fireEvent.click(await screen.findByRole('button', { name: 'Show next week' }))
    expect(await screen.findByRole('group', { name: 'Thu 3 Dec' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Tue 24 Nov' })).toBeInTheDocument()
    expect(mockOptions).toHaveBeenLastCalledWith(101, { from: '2026-12-02', to: '2026-12-08' })

    fireEvent.click(await screen.findByRole('button', { name: 'Show next week' }))
    await waitFor(() => expect(mockOptions).toHaveBeenLastCalledWith(101, { from: '2026-12-09', to: '2026-12-15' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Show next week' })).not.toBeInTheDocument())
  })

  it('says so when nothing is free, with Show next week and Pick another time', async () => {
    mockOptions.mockResolvedValue({ length_minutes: 90, days: [] })
    render(<Harness />)

    expect(await screen.findByText('No free times in the next two weeks.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show next week' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Pick another time/ })).toBeInTheDocument()
  })

  it('shows the note when the tutor has no working hours', async () => {
    mockOptions.mockResolvedValue({ length_minutes: 60, days: [], note: 'No working hours set for this tutor.' })
    render(<Harness />)
    expect(await screen.findByText('No working hours set for this tutor.')).toBeInTheDocument()
    expect(screen.queryByText(/No free times/)).not.toBeInTheDocument()
  })

  it('reports a load failure', async () => {
    mockOptions.mockRejectedValue(new Error('offline'))
    render(<Harness />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load free times.')
  })
})

describe('MoveTimePicker: picking another time', () => {
  it('checks the typed time after a pause and shows warnings in plain words', async () => {
    mockOptions.mockResolvedValue(TWO_DAYS)
    mockCheck.mockResolvedValue({
      ok: false,
      can_override: false,
      warnings: [{ code: 'STUDENT_CLASH', message: 'Thoko already has IGCSE Mathematics with Mrs Phiri on Tuesday 24 November 10:00 to 11:00.', items: [] }],
    })
    const onCheck = vi.fn()
    render(<Harness asStaff={false} onCheck={onCheck} />)

    fireEvent.click(await screen.findByRole('button', { name: /Pick another time/ }))
    const manual = screen.getByRole('region', { name: 'Pick another time' })
    fireEvent.change(within(manual).getByLabelText('Start'), { target: { value: '10:00' } })
    fireEvent.change(within(manual).getByLabelText('End'), { target: { value: '11:00' } })
    expect(mockCheck).not.toHaveBeenCalled()

    expect(await screen.findByText(/Thoko already has IGCSE Mathematics/)).toBeInTheDocument()
    // Only the last value is checked, once typing pauses.
    expect(mockCheck).toHaveBeenCalledTimes(1)
    expect(mockCheck).toHaveBeenCalledWith(101, { new_date: '2026-11-23', new_start_time: '10:00', new_end_time: '11:00' })
    expect(screen.getByText('Student busy')).toBeInTheDocument()
    expect(screen.getByText('Pick another time. A clashing time cannot be requested.')).toBeInTheDocument()
    expect(onCheck).toHaveBeenLastCalledWith(expect.objectContaining({ ok: false, can_override: false }))
  })

  it('says a free typed time is free, and Back returns to the suggestions', async () => {
    mockOptions.mockResolvedValue(TWO_DAYS)
    mockCheck.mockResolvedValue({ ok: true, warnings: [], can_override: false })
    render(<Harness />)

    fireEvent.click(await screen.findByRole('button', { name: /Pick another time/ }))
    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '12:00' } })
    fireEvent.change(screen.getByLabelText('End'), { target: { value: '13:00' } })
    expect(await screen.findByText('This time is free for the tutor and the student.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Back to suggested times' }))
    expect(screen.getByRole('group', { name: 'Tue 24 Nov' })).toBeInTheDocument()
    expect(screen.getByTestId('value').textContent).toBe('null')
  })
})

describe('MoveTimePicker helpers', () => {
  it('summarises the pick and decides whether a check allows submitting', () => {
    expect(moveSummary({ date: '2026-12-01', start: '14:00', end: '15:00' })).toBe('Move to Tue 1 Dec, 14:00 to 15:00')
    expect(checkAllowsSubmit(null)).toBe(true)
    expect(checkAllowsSubmit({ ok: true })).toBe(true)
    expect(checkAllowsSubmit({ ok: false, can_override: true })).toBe(true)
    expect(checkAllowsSubmit({ ok: false, can_override: false })).toBe(false)
  })
})
