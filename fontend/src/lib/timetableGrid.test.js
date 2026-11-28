import { describe, expect, it } from 'vitest'
import {
  FULL_DAY_END,
  FULL_DAY_START,
  WEEKDAYS,
  formatDuration,
  formatRange,
  clipToWindow,
  fromMinutes,
  gridBounds,
  HOUR_MODES,
  hourWindow,
  layoutLanes,
  toMinutes,
} from './timetableGrid'

const item = (key, start, end) => ({ key, start: toMinutes(start), end: toMinutes(end) })

describe('timetableGrid', () => {
  it('covers the whole week, Monday to Sunday', () => {
    expect(WEEKDAYS.map((d) => d.short)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
    expect(WEEKDAYS[6].day).toBe(6)
  })

  it('converts between HH:MM and minutes', () => {
    expect(toMinutes('14:05:00')).toBe(845)
    expect(toMinutes('14:05')).toBe(845)
    expect(fromMinutes(845)).toBe('14:05')
    expect(formatRange(960, 1020)).toBe('16:00–17:00')
  })

  it('formats durations', () => {
    expect(formatDuration(90)).toBe('1 h 30 min')
    expect(formatDuration(60)).toBe('1 h')
    expect(formatDuration(45)).toBe('45 min')
  })

  describe('gridBounds', () => {
    it('always covers the full day, empty or not, so mornings show', () => {
      const full = { start: FULL_DAY_START, end: FULL_DAY_END }
      expect(gridBounds([])).toEqual(full)
      expect(gridBounds([item(1, '14:00', '15:00')])).toEqual(full)
      expect(gridBounds([item(1, '08:00', '09:00')])).toEqual(full)
    })

    it('never clips something booked outside the usual day', () => {
      const bounds = gridBounds([item(1, '06:30', '07:30'), item(2, '20:30', '21:45')])
      expect(bounds.start).toBe(toMinutes('06:00'))
      expect(bounds.end).toBe(toMinutes('22:00'))
    })
  })

  describe('hourWindow', () => {
    const window = (mode, items, free) => {
      const { start, end, empty } = hourWindow(mode, items, free)
      return [fromMinutes(start), fromMinutes(end), empty]
    }

    it('offers All day first', () => {
      expect(HOUR_MODES.map((m) => m.value)).toEqual(['all', 'fit', 'morning', 'afternoon'])
    })

    it('is the full day for All day, stretching for anything outside it', () => {
      expect(window('all', [item(1, '14:00', '15:00')])).toEqual(['07:00', '21:00', false])
      expect(window('all', [item(1, '06:30', '07:30')], [item(2, '20:00', '21:30')])).toEqual(['06:00', '22:00', false])
    })

    it('fits a single lesson', () => {
      expect(window('fit', [item(1, '14:00', '15:00')])).toEqual(['14:00', '15:00', false])
      expect(window('fit', [item(1, '14:15', '14:45')])).toEqual(['14:00', '15:00', false])
    })

    it('fits lessons across several days, ignoring free time', () => {
      const lessons = [item(1, '16:00', '17:00'), { ...item(2, '09:00', '10:00'), day: 3 }]
      expect(window('fit', lessons, [item(3, '07:00', '21:00')])).toEqual(['09:00', '17:00', false])
    })

    it('rounds a half-hour end up to the whole hour', () => {
      expect(window('fit', [item(1, '15:30', '16:30')])).toEqual(['15:00', '17:00', false])
    })

    it('falls back to All day, and says so, with no lessons', () => {
      expect(window('fit', [])).toEqual(['07:00', '21:00', true])
    })

    it('has fixed morning and afternoon windows', () => {
      expect(window('morning', [item(1, '14:00', '15:00')])).toEqual(['07:00', '12:00', false])
      expect(window('afternoon', [])).toEqual(['12:00', '21:00', false])
    })

    it('shows a lesson crossing noon in both, cut at the edge', () => {
      const lesson = item(1, '11:30', '12:30')
      const clip = (mode) => clipToWindow(lesson.start, lesson.end, hourWindow(mode, [lesson]))
      expect(clip('morning')).toEqual({ start: 690, end: 720, cutBefore: false, cutAfter: true })
      expect(clip('afternoon')).toEqual({ start: 720, end: 750, cutBefore: true, cutAfter: false })
    })

    it('leaves out what only touches or misses the window', () => {
      const morning = hourWindow('morning', [])
      expect(clipToWindow(toMinutes('12:00'), toMinutes('13:00'), morning)).toBeNull()
      expect(clipToWindow(toMinutes('06:00'), toMinutes('07:00'), morning)).toBeNull()
      expect(clipToWindow(toMinutes('11:00'), toMinutes('12:00'), morning)).toMatchObject({ cutBefore: false, cutAfter: false })
    })
  })

  describe('layoutLanes', () => {
    it('puts overlapping items side by side and touching ones in one lane', () => {
      const lanes = layoutLanes([item('a', '14:00', '15:00'), item('b', '14:30', '15:30'), item('c', '15:30', '16:00')])
      expect(lanes.get('a')).toEqual({ lane: 0, lanes: 2 })
      expect(lanes.get('b')).toEqual({ lane: 1, lanes: 2 })
      expect(lanes.get('c')).toEqual({ lane: 0, lanes: 1 })
    })
  })
})
