import { AlertTriangle, ChevronDown, Clock, TimerOff } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { formatShortDay, timeLeft } from '../../lib/sessions'

const KINDS = {
  unlogged: { count: (n) => `${n} unlogged`, title: 'Waiting to be logged', Icon: Clock },
  missed: { count: (n) => `${n} missed`, title: 'Missed logs: the 24 hour window has closed', Icon: TimerOff },
}

/**
 * "N unlogged" / "N missed" as a button on the timetable toolbar. It opens
 * a small panel listing those sessions (student, subject, tutor for
 * staff, day and time, and time left to log); choosing one calls
 * onOpen(session) and closes the panel. Escape and a click outside close
 * it too. Renders nothing when there are none.
 */
export function SessionAlertMenu({ kind, sessions, showTutor = false, onOpen, now = new Date() }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const buttonRef = useRef(null)
  const panelId = useId()
  const meta = KINDS[kind]

  useEffect(() => {
    if (!open) return undefined
    function onPointer(event) {
      if (!rootRef.current?.contains(event.target)) setOpen(false)
    }
    function onKey(event) {
      if (event.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!sessions?.length) return null
  const { Icon } = meta

  return (
    <div className="tt-alert" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`tt-alert__toggle tt-alert__toggle--${kind}`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
      >
        <AlertTriangle size={14} strokeWidth={2.25} aria-hidden="true" />
        {meta.count(sessions.length)}
        <ChevronDown size={14} strokeWidth={2.25} className="tt-alert__chevron" aria-hidden="true" />
      </button>
      {open && (
        <div id={panelId} className={`tt-alert__panel tt-alert__panel--${kind}`} role="region" aria-label={meta.title}>
          <p className="tt-alert__title">
            <Icon size={14} strokeWidth={2} aria-hidden="true" />
            {meta.title}
          </p>
          <ul className="tt-alert__list">
            {sessions.map((session) => {
              const left = kind === 'unlogged' ? timeLeft(session.log_deadline, now) : null
              const when = `${formatShortDay(session.date)} ${session.start_time}–${session.end_time}`
              return (
                <li key={session.id}>
                  <button
                    type="button"
                    className="tt-alert__item"
                    onClick={() => {
                      setOpen(false)
                      onOpen(session)
                    }}
                  >
                    <span className="tt-alert__line">
                      <span className="tt-alert__student">{session.student.name}</span>
                      <span className={`tt-alert__left${left?.urgent ? ' tt-alert__left--urgent' : ''}`}>
                        {left ? left.label : 'Logging closed'}
                      </span>
                    </span>
                    <span className="tt-alert__detail">
                      {session.subject.display_name}
                      {showTutor && ` · ${session.tutor.name}`}
                    </span>
                    <span className="tt-alert__detail tt-alert__when">{when}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
