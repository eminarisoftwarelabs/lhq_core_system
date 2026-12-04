import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CardStatusBadge } from './CardStatusBadge'

describe('CardStatusBadge', () => {
  it('shows the status in words with its tone', () => {
    render(<CardStatusBadge status="NEW" />)
    expect(screen.getByText('New')).toHaveClass('status-pill', 'status-pill--card-new')
  })
})
