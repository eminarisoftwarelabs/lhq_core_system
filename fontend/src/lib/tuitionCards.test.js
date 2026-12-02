import { describe, expect, it } from 'vitest'
import { daysText, gradeText, hhmm } from './tuitionCards'

describe('tuition card text', () => {
  it('formats days, times and grades', () => {
    expect(daysText([0, 2, 6])).toBe('Mon, Wed, Sun')
    expect(hhmm('15:00:00')).toBe('15:00')
    expect(gradeText({ latest_grade: 'C', grade_basis: 'Mock exam', grade_month: '2026-11-01' })).toBe('C (Mock exam, Nov 2026)')
    expect(gradeText({ latest_grade: 'B', grade_basis: '', grade_month: null })).toBe('B')
    expect(gradeText({ latest_grade: '' })).toBe('')
  })
})
