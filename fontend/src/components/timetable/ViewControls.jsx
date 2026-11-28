import { ChevronDown, SlidersHorizontal } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { HOUR_MODES } from '../../lib/timetableGrid'

const VIEWS = [
  { value: 'week', label: 'Week' },
  { value: 'day', label: 'Day' },
]

function Segmented({ label, options, value, onChange }) {
  return (
    <div className="view-switch" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="view-switch__option"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

/**
 * The timetable's View (Week / Day) and Hours choices. Side by side on a
 * wide screen; on a phone both sit behind one "View options" button (the
 * CSS decides which, so there is only one set of controls).
 */
export function ViewControls({ view, hours, onView, onHours }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const toggleRef = useRef(null)
  const panelId = useId()

  useEffect(() => {
    if (!open) return undefined
    function onPointer(event) {
      if (!rootRef.current?.contains(event.target)) setOpen(false)
    }
    function onKey(event) {
      if (event.key === 'Escape') {
        setOpen(false)
        toggleRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="tt-view" ref={rootRef}>
      <button
        ref={toggleRef}
        type="button"
        className="button button--secondary button--compact tt-view__toggle"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
      >
        <SlidersHorizontal size={14} strokeWidth={2} aria-hidden="true" />
        View options
        <ChevronDown size={14} strokeWidth={2.25} className="tt-view__chevron" aria-hidden="true" />
      </button>
      <div id={panelId} className={`tt-view__panel${open ? ' tt-view__panel--open' : ''}`}>
        <Segmented label="View" options={VIEWS} value={view} onChange={onView} />
        <Segmented label="Hours" options={HOUR_MODES} value={hours} onChange={onHours} />
      </div>
    </div>
  )
}
