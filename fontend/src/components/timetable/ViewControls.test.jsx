import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ViewControls } from './ViewControls'

function renderControls(props = {}) {
  const handlers = { onView: vi.fn(), onHours: vi.fn() }
  render(
    <div>
      <ViewControls view="week" hours="all" {...handlers} {...props} />
      <p>Outside</p>
    </div>,
  )
  return handlers
}

describe('ViewControls', () => {
  it('shows both choices with the current ones pressed', () => {
    renderControls({ view: 'day', hours: 'morning' })
    const view = screen.getByRole('group', { name: 'View' })
    expect(within(view).getByRole('button', { name: 'Day' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(view).getByRole('button', { name: 'Week' })).toHaveAttribute('aria-pressed', 'false')
    const hours = screen.getByRole('group', { name: 'Hours' })
    expect(within(hours).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'All day',
      'Fit to lessons',
      'Morning',
      'Afternoon',
    ])
    expect(within(hours).getByRole('button', { name: 'Morning' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('reports a choice', () => {
    const { onView, onHours } = renderControls()
    fireEvent.click(screen.getByRole('button', { name: 'Day' }))
    fireEvent.click(screen.getByRole('button', { name: 'Fit to lessons' }))
    expect(onView).toHaveBeenCalledWith('day')
    expect(onHours).toHaveBeenCalledWith('fit')
  })

  it('opens from View options, and closes on Escape or a click outside', () => {
    renderControls()
    const toggle = screen.getByRole('button', { name: 'View options' })
    const panel = () => document.getElementById(toggle.getAttribute('aria-controls'))
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(panel()).toHaveClass('tt-view__panel--open')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(panel()).not.toHaveClass('tt-view__panel--open')
    expect(toggle).toHaveFocus()
    fireEvent.click(toggle)
    fireEvent.mouseDown(screen.getByText('Outside'))
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })
})
