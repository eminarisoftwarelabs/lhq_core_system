import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { TimeCompare } from './TimeCompare'

const current = { date: '2026-11-23', start_time: '16:00', end_time: '17:00' }

describe('TimeCompare', () => {
  it('shows the time now and the time asked for', () => {
    render(<TimeCompare request={{ kind: 'MOVE', current, new_date: '2026-11-24', new_start_time: '10:00', new_end_time: '11:00' }} />)
    expect(screen.getByText('Now')).toBeInTheDocument()
    expect(screen.getByText('Mon 23 Nov, 16:00–17:00')).toBeInTheDocument()
    expect(screen.getByText('Tue 24 Nov, 10:00–11:00')).toBeInTheDocument()
  })

  it('says Cancelled for a cancel request and takes another label for the session time', () => {
    render(<TimeCompare request={{ kind: 'CANCEL', current }} nowLabel="Session now" />)
    expect(screen.getByText('Session now')).toBeInTheDocument()
    expect(screen.getByText('Cancelled')).toBeInTheDocument()
  })
})
