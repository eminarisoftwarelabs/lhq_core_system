import { CalendarClock, ChevronLeft, ChevronRight, ClipboardCheck } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { SessionAlertMenu } from '../components/timetable/SessionAlertMenu'
import { SessionPanel } from '../components/timetable/SessionPanel'
import { SessionWeekGrid } from '../components/timetable/SessionWeekGrid'
import { ViewControls } from '../components/timetable/ViewControls'
import { sessionChangeRequestsApi, sessionsApi, studentSubjectsApi, tutorsApi } from '../lib/api'
import { parseDateOnly, toDateOnlyString } from '../lib/dateWindow'
import { addDays, errorText, LEGEND, statusLabel, statusTone, toGridItems, weekEnd } from '../lib/sessions'
import { HOUR_MODES, hourWindow, toMinutes, WEEKDAYS } from '../lib/timetableGrid'
import { usePageTitle } from '../lib/usePageTitle'
import {
  addWeeks,
  formatLongDate,
  formatWeekRange,
  parseDateParam,
  parseWeekParam,
  relativeDayLabel,
  relativeWeekLabel,
  weekStartOf,
} from '../lib/weeks'

function todayIndexFor(week, now) {
  return week === weekStartOf(now) ? (now.getDay() + 6) % 7 : null
}

// Filter choices come from the active student subjects, so every option
// actually has sessions behind it.
function filterOptions(studentSubjects) {
  const byId = (items) => [...new Map(items.map((i) => [i.id, i])).values()].sort((a, b) => a.name.localeCompare(b.name))
  return {
    tutors: byId(studentSubjects.map((ss) => ss.tutor)),
    subjects: byId(studentSubjects.map((ss) => ({ id: ss.subject.id, name: ss.subject.display_name }))),
    students: byId(studentSubjects.map((ss) => ss.student)),
  }
}

/**
 * The timetable. Staff get the master timetable: every tutor's sessions,
 * filterable by tutor, subject and student, with the change-request queue
 * a click away. A tutor gets their own week with their free time shaded.
 * Either way a session opens in the session panel (?session=<id>); a link
 * with no week or day also moves the grid to that session's.
 *
 * The view choices live in the URL: ?view=day&date=YYYY-MM-DD for one day
 * (else ?week=<Monday>), &hours=fit|morning|afternoon. None of them means
 * this week, all day.
 */
export function TimetablePage() {
  const { user, isStaffLevel } = useAuth()
  usePageTitle(isStaffLevel ? 'Timetable' : 'My Timetable')
  const [params, setParams] = useSearchParams()
  const now = useMemo(() => new Date(), [])
  const today = toDateOnlyString(now)
  const view = params.get('view') === 'day' ? 'day' : 'week'
  const hours = HOUR_MODES.find((m) => m.value === params.get('hours'))?.value ?? 'all'
  const weekParam = parseWeekParam(params.get('week'))
  // The day on show in Day view: the one named, else today if it is in the
  // week asked for, else that week's Monday.
  const day =
    view === 'day'
      ? (parseDateParam(params.get('date')) ?? (weekParam && weekParam !== weekStartOf(now) ? weekParam : today))
      : null
  const week = day ? weekStartOf(parseDateOnly(day)) : (weekParam ?? weekStartOf(now))
  const dayIndex = day ? (parseDateOnly(day).getDay() + 6) % 7 : null
  const filters = { tutor: params.get('tutor') ?? '', subject: params.get('subject') ?? '', student: params.get('student') ?? '' }
  const openId = params.get('session') ? Number(params.get('session')) : null
  const tutorId = user?.tutor_profile?.id ?? null

  const [sessions, setSessions] = useState(null)
  const [error, setError] = useState(null)
  const [free, setFree] = useState(null)
  const [options, setOptions] = useState({ tutors: [], subjects: [], students: [] })
  const [pendingCount, setPendingCount] = useState(null)
  // Every unlogged session (and, for staff, every missed log), whatever
  // week is on screen: one from last Sunday can still be unlogged today.
  const [unlogged, setUnlogged] = useState([])
  const [missed, setMissed] = useState([])
  const [reload, setReload] = useState(0)
  const todayIndex = todayIndexFor(week, now)
  const [mobileDay, setMobileDay] = useState(todayIndex ?? 0)

  const setParam = useCallback(
    (changes) => {
      setParams(
        (current) => {
          const next = new URLSearchParams(current)
          for (const [key, value] of Object.entries(changes)) {
            if (value === null || value === '' || value === undefined) next.delete(key)
            else next.set(key, value)
          }
          return next
        },
        { replace: true },
      )
    },
    [setParams],
  )

  useEffect(() => {
    let cancelled = false
    const query = { from: week, to: weekEnd(week) }
    if (isStaffLevel) Object.assign(query, filters)
    sessionsApi
      .list(query)
      .then((res) => {
        if (!cancelled) {
          setSessions(res)
          setError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) setError(errorText(err, 'Could not load the timetable.'))
      })
    return () => {
      cancelled = true
    }
    // filters is rebuilt each render; its fields are the real dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [week, isStaffLevel, filters.tutor, filters.subject, filters.student, reload])

  // A tutor's free time this week (working hours minus booked sessions).
  useEffect(() => {
    if (isStaffLevel || !tutorId) return undefined
    let cancelled = false
    tutorsApi
      .getFreeSlots(tutorId, week)
      .then((res) => {
        if (!cancelled) setFree(res.days.map((d) => d.free))
      })
      .catch(() => {
        if (!cancelled) setFree(null)
      })
    return () => {
      cancelled = true
    }
  }, [isStaffLevel, tutorId, week, reload])

  useEffect(() => {
    let cancelled = false
    const scope = isStaffLevel && filters.tutor ? { tutor: filters.tutor } : {}
    const fetchState = (state, set) =>
      sessionsApi
        .list({ state, ...scope })
        .then((res) => {
          if (!cancelled) set(res)
        })
        .catch(() => {})
    fetchState('unlogged', setUnlogged)
    if (isStaffLevel) fetchState('missed', setMissed)
    return () => {
      cancelled = true
    }
  }, [isStaffLevel, filters.tutor, reload])

  useEffect(() => {
    if (!isStaffLevel) return undefined
    let cancelled = false
    studentSubjectsApi
      .list({ status: 'ACTIVE' })
      .then((res) => {
        if (!cancelled) setOptions(filterOptions(res))
      })
      .catch(() => {})
    sessionChangeRequestsApi
      .list({ status: 'PENDING' })
      .then((res) => {
        if (!cancelled) setPendingCount(res.length)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [isStaffLevel, reload])

  const items = toGridItems(sessions ?? [], week)
  const freeItems = useMemo(
    () =>
      (free ?? []).flatMap((blocks, day) =>
        blocks.map((b) => ({ day, start: toMinutes(b.start_time), end: toMinutes(b.end_time) })),
      ),
    [free],
  )
  // What is on screen: the week, or the one day.
  const onShow = (item) => dayIndex === null || item.day === dayIndex
  const lessons = items.filter(onShow)
  const bounds = hourWindow(hours, lessons, freeItems.filter(onShow))
  const relative = day ? relativeDayLabel(day, now) : relativeWeekLabel(week, now)
  const nowMinutes = now.getHours() * 60 + now.getMinutes()

  // The URL changes that put `date` on screen in the current view.
  function showing(date) {
    if (view === 'day') return { date, week: null }
    const target = weekStartOf(parseDateOnly(date))
    return { week: target === weekStartOf(now) ? null : target }
  }

  // Opens a session from the unlogged / missed lists, moving the grid to
  // its week or day first if it is not the one on screen.
  function openFromList(session) {
    setParam({ session: session.id, ...showing(session.date) })
  }

  // A deep link (?session=<id> from a notification or a request) names no
  // week or day: show the one the session is in.
  function showDateOf(session) {
    if (params.get(view === 'day' ? 'date' : 'week')) return
    const onScreen = view === 'day' ? session.date === day : weekStartOf(parseDateOnly(session.date)) === week
    if (!onScreen) setParam(showing(session.date))
  }

  function changeView(next) {
    if (next === view) return
    if (next === 'day') {
      const date = week === weekStartOf(now) ? today : week
      setParam({ view: 'day', date, week: null })
    } else {
      setParam({ view: null, date: null, week: week === weekStartOf(now) ? null : week })
    }
  }

  function step(direction) {
    const to = day ? { date: addDays(parseDateOnly(day), direction), week: null } : { week: addWeeks(week, direction) }
    setParam({ ...to, session: null })
  }

  const unit = day ? 'day' : 'week'
  const awayFromNow = day ? day !== today : week !== weekStartOf(now)
  const nothingToFit = hours === 'fit' && bounds.empty

  return (
    <div className="page page--timetable">
      <div className="tt-toolbar">
        <div className="tt-weekbar">
          <button type="button" className="icon-button" aria-label={`Previous ${unit}`} onClick={() => step(-1)}>
            <ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <div className="tt-weekbar__title">
            <span className="tt-weekbar__range">{day ? formatLongDate(day) : formatWeekRange(week)}</span>
            {relative && <span className="tt-weekbar__relative">{relative}</span>}
          </div>
          <button type="button" className="icon-button" aria-label={`Next ${unit}`} onClick={() => step(1)}>
            <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
          {awayFromNow && (
            <button
              type="button"
              className="button button--secondary button--compact"
              onClick={() => setParam(day ? { date: today, week: null, session: null } : { week: null })}
            >
              {day ? 'Today' : 'This week'}
            </button>
          )}
        </div>

        <ViewControls
          view={view}
          hours={hours}
          onView={changeView}
          onHours={(next) => setParam({ hours: next === 'all' ? null : next })}
        />
      </div>

      {/* Filters (staff) on the left, what needs attention on the right. */}
      <div className="tt-controls">
        {isStaffLevel && (
          <div className="tt-filters" role="group" aria-label="Filter the timetable">
            <select aria-label="Tutor" value={filters.tutor} onChange={(e) => setParam({ tutor: e.target.value })}>
              <option value="">All tutors</option>
              {options.tutors.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <select aria-label="Subject" value={filters.subject} onChange={(e) => setParam({ subject: e.target.value })}>
              <option value="">All subjects</option>
              {options.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select aria-label="Student" value={filters.student} onChange={(e) => setParam({ student: e.target.value })}>
              <option value="">All students</option>
              {options.students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="tt-toolbar__actions">
          <SessionAlertMenu kind="unlogged" sessions={unlogged} showTutor={isStaffLevel} onOpen={openFromList} now={now} />
          {isStaffLevel && <SessionAlertMenu kind="missed" sessions={missed} showTutor onOpen={openFromList} now={now} />}
          {isStaffLevel && (
            <Link className="button button--secondary" to="/timetable/requests">
              <ClipboardCheck size={16} strokeWidth={1.75} aria-hidden="true" />
              Requests{pendingCount ? ` (${pendingCount})` : ''}
            </Link>
          )}
        </div>
      </div>

      <ul className="tt-legend" aria-label="Key">
        {LEGEND.map((status) => (
          <li key={status} className="tt-legend__item">
            <span className={`tt-legend__swatch tt-legend__swatch--${statusTone(status)}`} aria-hidden="true" />
            {statusLabel(status)}
          </li>
        ))}
        {!isStaffLevel && (
          <li className="tt-legend__item">
            <span className="tt-legend__swatch tt-legend__swatch--free" aria-hidden="true" />
            Free time
          </li>
        )}
      </ul>

      {!day && (
        <div className="period-toggle tt-day-tabs" role="group" aria-label="Day">
          {WEEKDAYS.map(({ day: weekday, short }) => (
            <button
              key={short}
              type="button"
              className={`period-toggle__option${weekday === mobileDay ? ' period-toggle__option--active' : ''}`}
              aria-pressed={weekday === mobileDay}
              onClick={() => setMobileDay(weekday)}
            >
              {short}
            </button>
          ))}
        </div>
      )}

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!sessions && !error && <p className="form-note">Loading…</p>}
      {sessions && (
        <>
          {nothingToFit && (
            <p className="form-note tt-note" role="status">
              No lessons in this period.
            </p>
          )}
          <SessionWeekGrid
            weekStart={week}
            items={items}
            bounds={bounds}
            free={isStaffLevel ? null : free}
            showTutor={isStaffLevel}
            todayIndex={todayIndex}
            nowMinutes={nowMinutes}
            mobileDay={mobileDay}
            onlyDay={dayIndex}
            onOpen={(session) => setParam({ session: session.id })}
          />
          {!nothingToFit && (day ? sessions.every((s) => s.date !== day) : sessions.length === 0) && (
            <div className="empty-state">
              <span className="empty-state__icon">
                <CalendarClock size={22} strokeWidth={1.75} aria-hidden="true" />
              </span>
              <p>
                {isStaffLevel ? 'No sessions' : 'You have no sessions'} {day ? 'on this day.' : 'this week.'}
              </p>
            </div>
          )}
        </>
      )}

      {openId && (
        <SessionPanel
          key={openId}
          sessionId={openId}
          onClose={() => setParam({ session: null })}
          onLoaded={showDateOf}
          onChanged={() => setReload((n) => n + 1)}
        />
      )}
    </div>
  )
}
