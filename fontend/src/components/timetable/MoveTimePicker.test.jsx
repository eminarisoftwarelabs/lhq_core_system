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

const optionsOf = (select) => [...select.options].map((o) => o.textContent)
const picked = () => JSON.parse(screen.getByTestId('value').textContent)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 18, 12, 0))
})

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('MoveTimePicker: suggestions', () => {
  it('offers the free days and the chosen day’s times as two dropdowns', async () => {
    mockOptions.mockResolvedValue(TWO_DAYS)
    render(<Harness />)

    expect(await screen.findByText('60 minute lesson')).toBeInTheDocument()
    expect(mockOptions).toHaveBeenCalledWith(101, { from: '2026-11-18', to: '2026-12-01' })
    const day = screen.getByLabelText('Day')
    const time = screen.getByLabelText('Time')
    expect(optionsOf(day)).toEqual(['Tue 24 Nov (2 times)', 'Wed 25 Nov (1 time)'])
    expect(day).toHaveValue('2026-11-24')
    expect(optionsOf(time)).toEqual(['Choose a time', '14:00 to 15:00', '15:30 to 16:30'])
    expect(time).toHaveValue('')

    fireEvent.change(time, { target: { value: '15:30' } })
    expect(screen.getByText('Move to Tue 24 Nov, 15:30 to 16:30')).toBeInTheDocument()
    expect(picked()).toEqual({ date: '2026-11-24', start: '15:30', end: '16:30' })

    // Another day: its own times, and the old pick is dropped.
    fireEvent.change(day, { target: { value: '2026-11-25' } })
    expect(optionsOf(time)).toEqual(['Choose a time', '09:00 to 10:00'])
    expect(time).toHaveValue('')
    expect(picked()).toBeNull()
    expect(screen.queryByText(/^Move to/)).not.toBeInTheDocument()
    fireEvent.change(time, { target: { value: '09:00' } })
    expect(picked()).toEqual({ date: '2026-11-25', start: '09:00', end: '10:00' })
    fireEvent.change(time, { target: { value: '' } })
    expect(picked()).toBeNull()
  })

  it('Show next week adds days to the list, up to 28 days ahead', async () => {
    mockOptions
      .mockResolvedValueOnce(TWO_DAYS)
      .mockResolvedValueOnce({ length_minutes: 60, days: [{ date: '2026-12-03', times: [{ start: '10:00', end: '11:00' }] }] })
      .mockResolvedValueOnce({ length_minutes: 60, days: [] })
    render(<Harness />)

    fireEvent.change(await screen.findByLabelText('Day'), { target: { value: '2026-11-25' } })
    fireEvent.click(screen.getByRole('button', { name: 'Show next week' }))
    expect(await screen.findByRole('option', { name: 'Thu 3 Dec (1 time)' })).toBeInTheDocument()
    expect(optionsOf(screen.getByLabelText('Day'))).toHaveLength(3)
    // The chosen day stays chosen.
    expect(screen.getByLabelText('Day')).toHaveValue('2026-11-25')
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
    expect(screen.getByLabelText('Day')).toHaveValue('2026-11-24')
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
