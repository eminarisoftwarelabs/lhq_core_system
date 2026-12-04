import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ChoiceSheet } from './ChoiceSheet'

const OPTIONS = [
  { value: 'MOTHER', label: 'Mother' },
  { value: 'FATHER', label: 'Father', hint: 'Dad' },
]

function Harness({ multiple = false, onChange = () => {} }) {
  const [value, setValue] = useState(multiple ? [] : '')
  return (
    <ChoiceSheet
      id="who"
      label="Relationship"
      title="You are the student's"
      options={OPTIONS}
      multiple={multiple}
      value={value}
      onChange={(v) => {
        setValue(v)
        onChange(v)
      }}
    />
  )
}

describe('ChoiceSheet', () => {
  it('opens a sheet and a single choice closes it', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    const field = screen.getByRole('button', { name: 'Relationship: Choose' })
    fireEvent.click(field)
    const sheet = screen.getByRole('dialog', { name: "You are the student's" })
    expect(within(sheet).getByText('Dad')).toBeInTheDocument()
    fireEvent.click(within(sheet).getByRole('button', { name: /Father/ }))
    expect(onChange).toHaveBeenCalledWith('FATHER')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Relationship: Father' })).toHaveFocus()
  })

  it('collects several choices until Done, in list order', () => {
    const onChange = vi.fn()
    render(<Harness multiple onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: /Relationship/ }))
    fireEvent.click(screen.getByRole('button', { name: /Father/ }))
    fireEvent.click(screen.getByRole('button', { name: /Mother/ }))
    expect(screen.getByRole('button', { name: /Mother/ })).toHaveAttribute('aria-pressed', 'true')
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Done (2)' }))
    expect(onChange).toHaveBeenCalledWith(['MOTHER', 'FATHER'])
    expect(screen.getByRole('button', { name: 'Relationship: Mother, Father' })).toBeInTheDocument()
  })

  it('closes on Escape without choosing', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: /Relationship/ }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })
})
