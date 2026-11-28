import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { RequestStatusPill } from './RequestStatusPill'

describe('RequestStatusPill', () => {
  it.each([
    ['PENDING', 'Pending', 'status-pill--pending'],
    ['APPROVED', 'Approved', 'status-pill--approved'],
    ['REJECTED', 'Rejected', 'status-pill--rejected'],
    ['CANCELLED', 'Withdrawn', 'status-pill--withdrawn'],
  ])('shows %s in plain words with its tone', (status, label, className) => {
    render(<RequestStatusPill status={status} />)
    expect(screen.getByText(label)).toHaveClass('status-pill', className)
  })
})
