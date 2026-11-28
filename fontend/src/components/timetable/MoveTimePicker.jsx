import { AlertTriangle, CalendarPlus, CheckCircle2, Clock3, PencilLine } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { sessionsApi } from '../../lib/api'
import { parseDateOnly } from '../../lib/dateWindow'
import { addDays, CHECK_DELAY_MS, errorText, formatShortDay, moveSummary } from '../../lib/sessions'
import { DatePickerField } from '../ui/DatePickerField'
import { ConflictList } from './ConflictNotice'

// First load: the next two weeks. Show next week adds 7 days, up to 28.
const FIRST_DAYS = 14
const STEP_DAYS = 7
const MAX_DAYS = 28

function shiftIso(iso, days) {
  return addDays(parseDateOnly(iso), days)
}

function ManualTimeFields({ idBase, value, onChange, disabled }) {
  return (
    <div className="session-times">
      <div className="field">
        <label htmlFor={`${idBase}-date`}>New date</label>
        <DatePickerField id={`${idBase}-date`} value={value.date} onChange={(date) => onChange({ ...value, date })} />
      </div>
      <div className="field">
        <label htmlFor={`${idBase}-start`}>Start</label>
        <input
          id={`${idBase}-start`}
          type="time"
          step="300"
          required
          value={value.start}
          disabled={disabled}
          onChange={(e) => onChange({ ...value, start: e.target.value })}
        />
      </div>
      <div className="field">
        <label htmlFor={`${idBase}-end`}>End</label>
        <input
          id={`${idBase}-end`}
          type="time"
          step="300"
          required
          value={value.end}
          disabled={disabled}
          onChange={(e) => onChange({ ...value, end: e.target.value })}
        />
      </div>
    </div>
  )
}

function LiveCheck({ check, checking, asStaff }) {
  if (checking) {
    return (
      <p className="move-picker__check" aria-live="polite">
        Checking this time…
      </p>
    )
  }
  if (!check) return null
  if (check.ok) {
    return (
      <p className="move-picker__check move-picker__check--ok" aria-live="polite">
        <CheckCircle2 size={14} strokeWidth={2} aria-hidden="true" /> This time is free for the tutor and the student.
      </p>
    )
  }
  return (
    <div className="conflict-notice" aria-live="polite">
      <p className="conflict-notice__title">
        <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
        {check.can_override ? 'Check this time' : 'This time is not free'}
      </p>
      <ConflictList warnings={check.warnings} />
      <p className="form-note">
        {check.can_override
          ? 'You can still move it: you will be asked to Book anyway.'
          : asStaff
            ? 'Pick another time.'
            : 'Pick another time. A clashing time cannot be requested.'}
      </p>
    </div>
  )
}

/**
 * Where to move a session to: a Day and a Time dropdown of free times for
 * the tutor and the student (from GET move-options), or a time typed by hand with a
 * live clash check (POST check-move) shortly after typing stops.
 *
 * Controlled: `value` is {date, start, end} or null (nothing picked yet);
 * `onCheck` gets the latest check-move result (null while unknown) so the
 * form can block a submit that would be refused.
 */
export function MoveTimePicker({ session, asStaff, value, onChange, onCheck, disabled = false }) {
  const idBase = useId()
  const today = addDays(new Date(), 0)
  const limit = shiftIso(today, MAX_DAYS - 1)
  const [days, setDays] = useState([])
  const [loadedTo, setLoadedTo] = useState(null)
  const [length, setLength] = useState(null)
  const [note, setNote] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [manual, setManual] = useState(false)
  // The day chosen in the dropdown; the first free day until then.
  const [chosenDay, setChosenDay] = useState(null)
  // The last check-move answer and the typed time it was for.
  const [checked, setChecked] = useState({ key: null, result: null })

  function loaded(data, to) {
    setDays((prev) => [...prev, ...data.days])
    setLength(data.length_minutes)
    setNote(data.note ?? null)
    setLoadedTo(to)
    setLoading(false)
  }

  function failed(err) {
    setLoadError(errorText(err, 'Could not load free times.'))
    setLoading(false)
  }

  // The first two weeks, once per session; Show next week loads the rest.
  useEffect(() => {
    let cancelled = false
    const to = shiftIso(today, FIRST_DAYS - 1)
    sessionsApi
      .moveOptions(session.id, { from: today, to })
      .then((data) => {
        if (!cancelled) loaded(data, to)
      })
      .catch((err) => {
        if (!cancelled) failed(err)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.id])

  function showMore() {
    const from = shiftIso(loadedTo, 1)
    const to = [shiftIso(loadedTo, STEP_DAYS), limit].sort()[0]
    setLoading(true)
    setLoadError(null)
    sessionsApi.moveOptions(session.id, { from, to }).then((data) => loaded(data, to), failed)
  }

  // Live check of a time typed by hand, once typing pauses. Only the
  // answer for the time currently typed is shown.
  const typed = manual && value ? value : null
  const typedKey = typed && typed.date && typed.start && typed.end && typed.start < typed.end ? `${typed.date}|${typed.start}|${typed.end}` : null
  const check = typedKey && checked.key === typedKey ? checked.result : null
  const checking = Boolean(typedKey) && checked.key !== typedKey
  useEffect(() => {
    if (!typedKey) return undefined
    const [date, start, end] = typedKey.split('|')
    let live = true
    const timer = setTimeout(async () => {
      let result = null
      try {
        result = await sessionsApi.checkMove(session.id, { new_date: date, new_start_time: start, new_end_time: end })
      } catch {
        // The real submit still checks; say nothing here.
      }
      if (!live) return
      setChecked({ key: typedKey, result })
      onCheck?.(result)
    }, CHECK_DELAY_MS)
    return () => {
      live = false
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typedKey, session.id])

  function typeTime(next) {
    onChange(next)
    // Unknown until the new time is checked.
    onCheck?.(null)
  }

  const day = days.find((d) => d.date === chosenDay) ?? days[0] ?? null
  // The picked start, only while it belongs to the day on show.
  const pickedStart = !manual && value && day && value.date === day.date ? value.start : ''

  function pickDay(date) {
    setChosenDay(date)
    // The old time belonged to another day.
    onChange(null)
    onCheck?.(null)
  }

  function pickTime(start) {
    const time = day.times.find((t) => t.start === start)
    onChange(time ? { date: day.date, start: time.start, end: time.end } : null)
    // A suggested time is free by construction.
    onCheck?.(time ? { ok: true, warnings: [], can_override: false } : null)
  }

  function openManual() {
    setManual(true)
    typeTime({ date: value?.date ?? session.date, start: value?.start ?? session.start_time, end: value?.end ?? session.end_time })
  }

  function backToSuggestions() {
    setManual(false)
    onChange(null)
    onCheck?.(null)
  }

  const canLoadMore = loadedTo !== null && loadedTo < limit

  return (
    <div className="move-picker">
      {!manual && (
        <section className="move-picker__suggestions" aria-labelledby={`${idBase}-title`}>
          <div className="move-picker__head">
            <h4 id={`${idBase}-title`} className="move-picker__title">
              <CalendarPlus size={15} strokeWidth={2} aria-hidden="true" /> Suggested times
            </h4>
            {length && (
              <span className="move-picker__length">
                <Clock3 size={13} strokeWidth={2} aria-hidden="true" /> {length} minute lesson
              </span>
            )}
          </div>
          <p className="form-note">Free for both the tutor and the student.</p>

          {loadError && (
            <p className="form-error" role="alert">
              {loadError}
            </p>
          )}
          {note && <p className="form-note">{note}</p>}
          {!loading && !loadError && !note && days.length === 0 && (
            <p className="move-picker__empty">
              No free times in the next {loadedTo && loadedTo > shiftIso(today, FIRST_DAYS - 1) ? 'few weeks' : 'two weeks'}.
            </p>
          )}

          {day && (
            <div className="move-picker__selects">
              <div className="field">
                <label htmlFor={`${idBase}-day`}>Day</label>
                <select id={`${idBase}-day`} value={day.date} disabled={disabled} onChange={(e) => pickDay(e.target.value)}>
                  {days.map((d) => (
                    <option key={d.date} value={d.date}>
                      {formatShortDay(d.date)} ({d.times.length} {d.times.length === 1 ? 'time' : 'times'})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor={`${idBase}-time`}>Time</label>
                <select id={`${idBase}-time`} value={pickedStart} disabled={disabled} onChange={(e) => pickTime(e.target.value)}>
                  <option value="">Choose a time</option>
                  {day.times.map((t) => (
                    <option key={t.start} value={t.start}>
                      {t.start} to {t.end}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {loading && (
            <p className="form-note" aria-live="polite">
              Finding free times…
            </p>
          )}
          <div className="move-picker__more">
            {canLoadMore && (
              <button type="button" className="button button--secondary button--compact" onClick={showMore} disabled={loading || disabled}>
                Show next week
              </button>
            )}
            <button type="button" className="button button--secondary button--compact" onClick={openManual} disabled={disabled}>
              <PencilLine size={14} strokeWidth={2} aria-hidden="true" /> Pick another time
            </button>
          </div>
        </section>
      )}

      {manual && (
        <section className="move-picker__manual" aria-label="Pick another time">
          <ManualTimeFields idBase={idBase} value={value ?? { date: '', start: '', end: '' }} onChange={typeTime} disabled={disabled} />
          <LiveCheck check={check} checking={checking} asStaff={asStaff} />
          <button type="button" className="button button--secondary button--compact move-picker__back" onClick={backToSuggestions} disabled={disabled}>
            Back to suggested times
          </button>
        </section>
      )}

      {value && value.date && value.start && value.end && value.start < value.end && (
        <p className="move-picker__summary" aria-live="polite">
          {moveSummary(value)}
        </p>
      )}
    </div>
  )
}
