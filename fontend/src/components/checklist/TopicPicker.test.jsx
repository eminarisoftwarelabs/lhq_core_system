import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { blankSubject } from '../../lib/checklist'
import { CATALOG } from '../../test-utils/checklistFixtures'
import { TopicPicker } from './TopicPicker'

const MATHS = CATALOG.levels[1].subjects[0]
const PHYSICS = CATALOG.levels[1].subjects[1]

function Harness({ subject = MATHS, paper = 'EXTENDED' }) {
  const [entry, setEntry] = useState({ ...blankSubject(subject.id), paper })
  return (
    <>
      <TopicPicker subject={subject} entry={entry} onChange={setEntry} />
      <output data-testid="entry">{JSON.stringify(entry)}</output>
    </>
  )
}

const entry = () => JSON.parse(screen.getByTestId('entry').textContent)

describe('TopicPicker', () => {
  it('opens a chapter, ticks All of it, and shows the count', () => {
    render(<Harness />)
    const number = screen.getByRole('button', { name: /Number.*3 topics/ })
    fireEvent.click(number)
    expect(number).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'All of Number' }))
    expect(entry().topics).toEqual([301, 302, 303])
    expect(screen.getByRole('button', { name: /Number.*All/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Surds/ }))
    expect(screen.getByRole('button', { name: 'All of Number' })).toHaveAttribute('aria-pressed', 'mixed')
    expect(screen.getByRole('button', { name: /Number.*2 of 3/ })).toBeInTheDocument()
  })

  it('marks Extended only topics, and hides them for Core', () => {
    const { unmount } = render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: /Number/ }))
    expect(within(screen.getByRole('button', { name: /Surds/ })).getByText('E')).toBeInTheDocument()
    expect(screen.getByText('E = Extended only')).toBeInTheDocument()
    unmount()
    render(<Harness paper="CORE" />)
    fireEvent.click(screen.getByRole('button', { name: /Number/ }))
    expect(screen.queryByRole('button', { name: /Surds/ })).not.toBeInTheDocument()
    expect(screen.queryByText('E = Extended only')).not.toBeInTheDocument()
  })

  it('says "1 topic" for a one-topic chapter', () => {
    render(<Harness />)
    expect(screen.getByRole('button', { name: /Algebra.*1 topic$/ })).toBeInTheDocument()
  })

  it('is a flat tick list for a subject without chapters', () => {
    render(<Harness subject={PHYSICS} />)
    // No instructions: the tick list speaks for itself.
    expect(screen.queryByText(/Tick the topics|Tap a chapter/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Forces' }))
    expect(entry().topics).toEqual([311])
  })

  it('adds and removes typed topics, with Enter too', () => {
    render(<Harness />)
    const input = screen.getByLabelText('Anything not on the list?')
    fireEvent.change(input, { target: { value: '  Bearings ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    fireEvent.change(input, { target: { value: 'Vectors' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(entry().custom).toEqual(['Bearings', 'Vectors'])
    fireEvent.click(screen.getByRole('button', { name: 'Remove Bearings' }))
    expect(entry().custom).toEqual(['Vectors'])
  })
})
