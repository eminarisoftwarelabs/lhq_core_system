import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { blankChecklist, blankSubject } from '../../lib/checklist'
import { CATALOG } from '../../test-utils/checklistFixtures'
import { ChecklistReview } from './ChecklistReview'

const FORM = {
  ...blankChecklist(),
  parent: { name: 'Chikondi Phiri', phone: '0991234567', relationship: 'MOTHER', email: '' },
  student: { name: 'Thoko', year: 10, exam: 'May/June 2027', school: '' },
  subjects: [
    { ...blankSubject(30), paper: 'CORE', grade: 'C', cover: 'SELECTED', topics: [301, 302], custom: ['Bearings'] },
    { ...blankSubject(32), cover: 'UNSURE' },
  ],
  days: [0, 4],
  brackets: ['AFTERNOON'],
  place: 'AT_LHQ',
  notes: 'Not on 24 December',
  step: 'review',
}

describe('ChecklistReview', () => {
  it('sums up every step', () => {
    render(<ChecklistReview form={FORM} catalog={CATALOG} onEdit={() => {}} />)
    const parent = screen.getByRole('region', { name: 'Parent' })
    expect(parent).toHaveTextContent('NameChikondi PhiriRelationshipMotherPhone0991234567')
    expect(parent).not.toHaveTextContent('Email')
    expect(screen.getByRole('region', { name: 'Student' })).toHaveTextContent('YearYear 10ExamsMay/June 2027')
    expect(screen.getByRole('region', { name: 'Subjects' })).toHaveTextContent('Mathematics · Core, latest grade CAccounting')
    const topics = screen.getByRole('region', { name: 'Topics' })
    expect(topics).toHaveTextContent('Mathematics: 3 topicsNumber 1, Number 2, Bearings')
    expect(topics).toHaveTextContent('Accounting: Not sure yet')
    expect(screen.getByRole('region', { name: 'When and where' })).toHaveTextContent(
      'DaysMon, FriTimesAfternoon (12:00 to 17:00)WhereAt LHQNotesNot on 24 December',
    )
  })

  it('jumps to the step behind each Edit', () => {
    const onEdit = vi.fn()
    render(<ChecklistReview form={FORM} catalog={CATALOG} onEdit={onEdit} />)
    for (const [name, step] of [
      ['Edit parent', 'parent'],
      ['Edit student', 'student'],
      ['Edit subjects', 'subjects'],
      ['Edit topics', 'topics'],
      ['Edit when and where', 'when'],
      ['Change Mathematics topics', 'checklist-30'],
    ]) {
      fireEvent.click(screen.getByRole('button', { name }))
      expect(onEdit).toHaveBeenLastCalledWith(step)
    }
  })

  it('shortens a long topic list', () => {
    const many = { ...FORM, subjects: [{ ...FORM.subjects[0], custom: ['a', 'b', 'c', 'd', 'e', 'f'] }] }
    render(<ChecklistReview form={many} catalog={CATALOG} onEdit={() => {}} />)
    expect(screen.getByText('Number 1, Number 2, a, b, c, d and 2 more')).toBeInTheDocument()
  })
})
