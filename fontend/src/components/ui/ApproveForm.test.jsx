import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ApproveForm } from './ApproveForm'

function renderForm(props = {}) {
  const handlers = { onNote: vi.fn(), onBack: vi.fn(), onSubmit: vi.fn() }
  render(<ApproveForm note="" submitLabel="Approve request" {...handlers} {...props} />)
  return handlers
}

describe('ApproveForm', () => {
  it('can be submitted with the optional note empty', () => {
    const { onSubmit } = renderForm()
    expect(screen.getByLabelText('Add a note for the tutor (optional)')).not.toBeRequired()
    fireEvent.click(screen.getByRole('button', { name: 'Approve request' }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('reports typing and Back without submitting', () => {
    const { onNote, onBack, onSubmit } = renderForm()
    fireEvent.change(screen.getByLabelText(/Add a note/), { target: { value: 'Thanks' } })
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(onNote).toHaveBeenCalledWith('Thanks')
    expect(onBack).toHaveBeenCalled()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('locks while saving', () => {
    renderForm({ busy: true })
    expect(screen.getByRole('button', { name: 'Approving…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled()
    expect(screen.getByLabelText(/Add a note/)).toBeDisabled()
  })
})
