import { ArrowRightLeft, ChevronDown, ChevronUp, Clock, Clock3, Laptop } from 'lucide-react'
import { clipToWindow, formatRange, fromMinutes, layoutLanes, toMinutes, WEEKDAYS } from '../../lib/timetableGrid'
import { formatShortDay, sessionTone, statusLabel, weekDates } from '../../lib/sessions'

// Below this many minutes a block shows one line; the rest is in its
// tooltip and accessible name.
const COMPACT_BELOW_MINUTES = 45

function pct(minutes, bounds) {
  return `${((minutes - bounds.start) / (bounds.end - bounds.start)) * 100}%`
}

function span(start, end, bounds) {
  return { top: pct(start, bounds), height: `calc(${pct(end, bounds)} - ${pct(start, bounds)})` }
}

function SessionBlock({ item, bounds, placement, showTutor, detailed, onOpen }) {
  const { session, start, end } = item
  // The part inside the window; a lesson running past an edge is cut there.
  const shown = clipToWindow(start, end, bounds)
  const status = session.display_status
  const range = formatRange(start, end)
  const compact = shown.end - shown.start < COMPACT_BELOW_MINUTES
  const pending = Boolean(session.pending_request)
  const moved = Boolean(session.was_moved)
  const who = showTutor ? `${session.student.name} · ${session.tutor.name}` : session.student.name
  const label = [
    `${session.subject.display_name}, ${session.student.name}`,
    `${formatShortDay(session.date)} ${range}`,
    showTutor ? session.tutor.name : null,
    statusLabel(status),
    pending ? 'change requested' : null,
    moved ? 'moved' : null,
    shown.cutBefore ? `continues before ${fromMinutes(bounds.start)}` : null,
    shown.cutAfter ? `continues after ${fromMinutes(bounds.end)}` : null,
  ]
    .filter(Boolean)
    .join(', ')

  return (
    <div
      className={[
        'tt-session',
        `tt-session--${sessionTone(session)}`,
        compact && 'tt-session--compact',
        shown.cutBefore && 'tt-session--cut-before',
        shown.cutAfter && 'tt-session--cut-after',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{
        ...span(shown.start, shown.end, bounds),
        left: `calc(${(placement.lane / placement.lanes) * 100}% + 2px)`,
        width: `calc(${100 / placement.lanes}% - 4px)`,
      }}
    >
      <button type="button" className="tt-session__open" title={label} aria-label={label} onClick={() => onOpen(session)}>
        <span className="tt-session__content">
          <span className="tt-session__name">
            {pending && <Clock size={11} strokeWidth={2.25} className="tt-session__flag" aria-hidden="true" />}
            {moved && <ArrowRightLeft size={11} strokeWidth={2.25} className="tt-session__flag tt-session__flag--moved" aria-hidden="true" />}
            {session.mode === 'ONLINE' && <Laptop size={11} strokeWidth={2} className="tt-session__flag" aria-hidden="true" />}
            {detailed ? session.subject.display_name : session.subject.name}
          </span>
          {status === 'UNLOGGED' && (
            <span className="tt-session__badge" aria-hidden="true">
              <Clock3 size={10} strokeWidth={2.5} />
              Unlogged
            </span>
          )}
          <span className="tt-session__meta">{who}</span>
          <span className="tt-session__time">{range}</span>
          {/* The Unlogged badge above already says it. */}
          {detailed && status !== 'UNLOGGED' && <span className="tt-session__status">{statusLabel(status)}</span>}
        </span>
        {shown.cutBefore && (
          <ChevronUp size={12} strokeWidth={2.5} className="tt-session__more tt-session__more--before" aria-hidden="true" />
        )}
        {shown.cutAfter && (
          <ChevronDown size={12} strokeWidth={2.5} className="tt-session__more tt-session__more--after" aria-hidden="true" />
        )}
      </button>
    </div>
  )
}

/**
 * Monday-Sunday columns on a shared time axis. `items` come from
 * sessions.toGridItems; `free` (optional) is seven lists of {start_time,
 * end_time} shaded as the tutor's free time. Clicking a block calls
 * onOpen(session). On a phone one day shows at a time (`mobileDay`).
 *
 * `onlyDay` (0-6) shows that one day as a wide column with fuller blocks.
 * Only what falls inside `bounds` is drawn.
 */
export function SessionWeekGrid({
  weekStart,
  items,
  bounds,
  free,
  showTutor,
  todayIndex,
  nowMinutes,
  mobileDay,
  onlyDay = null,
  onOpen,
}) {
  const dates = weekDates(weekStart)
  const single = onlyDay !== null
  const columns = single ? WEEKDAYS.filter((w) => w.day === onlyDay) : WEEKDAYS
  const hiddenOnPhone = (day) => (single || day === mobileDay ? '' : ' tt-grid__hide-mobile')
  const hours = []
  for (let m = bounds.start; m < bounds.end; m += 60) hours.push(m)
  const showNow = todayIndex !== null && nowMinutes >= bounds.start && nowMinutes <= bounds.end

  return (
    <div className={`tt-grid${single ? ' tt-grid--day' : ''}`} style={{ '--tt-hours': (bounds.end - bounds.start) / 60 }}>
      <div className="tt-grid__corner" aria-hidden="true" />
      {columns.map(({ day, label, short }) => (
        <div
          key={label}
          className={`tt-grid__day-head${day === todayIndex ? ' tt-grid__day-head--today' : ''}${hiddenOnPhone(day)}`}
        >
          <span className="tt-grid__day-name">
            {day === todayIndex && (
              <span className="tt-grid__today-dot" title="Today">
                <span className="visually-hidden">Today, </span>
              </span>
            )}
            <span className="tt-grid__day-full">{label}</span>
            <span className="tt-grid__day-short" aria-hidden="true">
              {short}
            </span>
          </span>
          <span className="tt-grid__day-date">{formatShortDay(dates[day]).replace(/^\w+ /, '')}</span>
        </div>
      ))}

      <div className="tt-grid__gutter" aria-hidden="true">
        {hours.map((m) => (
          <span key={m} className="tt-grid__hour-label" style={{ top: pct(m, bounds) }}>
            {fromMinutes(m)}
          </span>
        ))}
      </div>

      {columns.map(({ day, label }) => {
        const dayItems = items.filter((item) => item.day === day && clipToWindow(item.start, item.end, bounds))
        const lanes = layoutLanes(dayItems)
        return (
          <div
            key={label}
            data-testid={`tt-day-${day}`}
            aria-label={`${label} ${formatShortDay(dates[day])}`}
            role="group"
            className={`tt-grid__column${day === todayIndex ? ' tt-grid__column--today' : ''}${hiddenOnPhone(day)}`}
          >
            {(free?.[day] ?? []).map((block) => {
              const shown = clipToWindow(toMinutes(block.start_time), toMinutes(block.end_time), bounds)
              if (!shown) return null
              return (
                <div
                  key={`${block.start_time}-${block.end_time}`}
                  className="tt-free"
                  data-testid="tt-free"
                  title={`Free ${block.start_time}–${block.end_time}`}
                  style={span(shown.start, shown.end, bounds)}
                />
              )
            })}
            {dayItems.map((item) => (
              <SessionBlock
                key={item.key}
                item={item}
                bounds={bounds}
                placement={lanes.get(item.key)}
                showTutor={showTutor}
                detailed={single}
                onOpen={onOpen}
              />
            ))}
            {day === todayIndex && showNow && (
              <div className="tt-grid__now" style={{ top: pct(nowMinutes, bounds) }} aria-hidden="true" />
            )}
          </div>
        )
      })}
    </div>
  )
}
