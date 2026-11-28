import { describe, expect, it } from 'vitest'
import {
  addWeeks,
  dateInWeek,
  formatDayMonth,
  formatWeekRange,
  parseWeekParam,
  relativeWeekLabel,
  weekStartOf,
} from './weeks'

const d = (y, m, day) => new Date(y, m - 1, day)

describe('weekStartOf', () => {
  it('returns the Monday of the week, Sunday belonging to the week before', () => {
    expect(weekStartOf(d(2026, 10, 5))).toBe('2026-10-05') // Monday itself
    expect(weekStartOf(d(2026, 10, 9))).toBe('2026-10-05') // Friday
    expect(weekStartOf(d(2026, 10, 10))).toBe('2026-10-05') // Saturday
    expect(weekStartOf(d(2026, 10, 11))).toBe('2026-10-05') // Sunday
  })

  it('crosses month and year boundaries', () => {
    expect(weekStartOf(d(2026, 10, 1))).toBe('2026-09-28')
    expect(weekStartOf(d(2026, 1, 1))).toBe('2025-12-29')
  })
})

describe('addWeeks / dateInWeek', () => {
  it('moves by whole weeks across months and years', () => {
    expect(addWeeks('2026-09-28', 1)).toBe('2026-10-05')
    expect(addWeeks('2026-10-05', -1)).toBe('2026-09-28')
    expect(addWeeks('2025-12-29', 1)).toBe('2026-01-05')
  })

  it('gives the date of each weekday', () => {
    expect(formatDayMonth(dateInWeek('2026-09-28', 0))).toBe('28 Sept')
    expect(formatDayMonth(dateInWeek('2026-09-28', 4))).toBe('2 Oct')
  })
})

describe('parseWeekParam', () => {
  it('accepts only a real Monday', () => {
    expect(parseWeekParam('2026-10-05')).toBe('2026-10-05')
    expect(parseWeekParam('2026-10-06')).toBeNull() // Tuesday
    expect(parseWeekParam('2026-02-30')).toBeNull() // no such day
    expect(parseWeekParam('next')).toBeNull()
    expect(parseWeekParam(null)).toBeNull()
  })
})

describe('formatWeekRange', () => {
  it('shortens a week inside one month', () => {
    expect(formatWeekRange('2026-10-05')).toBe('5 – 11 Oct 2026')
  })

  it('names both months when the week spans two', () => {
    expect(formatWeekRange('2026-09-28')).toBe('28 Sept – 4 Oct 2026')
  })

  it('names both years when the week spans New Year', () => {
    expect(formatWeekRange('2025-12-29')).toBe('29 Dec 2025 – 4 Jan 2026')
  })
})

describe('relativeWeekLabel', () => {
  const today = d(2026, 10, 7) // Wednesday
  it('labels this, next, and last week, and nothing further out', () => {
    expect(relativeWeekLabel('2026-10-05', today)).toBe('This week')
    expect(relativeWeekLabel('2026-10-12', today)).toBe('Next week')
    expect(relativeWeekLabel('2026-09-28', today)).toBe('Last week')
    expect(relativeWeekLabel('2026-10-19', today)).toBeNull()
  })

  it('is not thrown off by a daylight-saving change inside the gap', () => {
    // 29 Mar 2026 is a DST switch in Europe; the week math must still land on whole weeks.
    expect(relativeWeekLabel('2026-03-30', d(2026, 3, 25))).toBe('Next week')
  })
})

describe('single days', () => {
  it('accepts only a real date', async () => {
    const { parseDateParam } = await import('./weeks')
    expect(parseDateParam('2026-12-01')).toBe('2026-12-01')
    for (const bad of ['2026-02-30', 'soon', '', null]) expect(parseDateParam(bad)).toBeNull()
  })

  it('names a day in full, with Today, Tomorrow and Yesterday', async () => {
    const { formatLongDate, relativeDayLabel } = await import('./weeks')
    expect(formatLongDate('2026-12-01')).toBe('Tuesday 1 December 2026')
    const today = new Date(2026, 10, 30, 23, 0)
    expect(relativeDayLabel('2026-11-30', today)).toBe('Today')
    expect(relativeDayLabel('2026-12-01', today)).toBe('Tomorrow')
    expect(relativeDayLabel('2026-11-29', today)).toBe('Yesterday')
    expect(relativeDayLabel('2026-12-05', today)).toBeNull()
  })
})
