import { Check, ChevronDown, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'

/**
 * A field that opens a list of choices: a bottom sheet on a phone, a small
 * centred panel on a wide screen. Single choice closes on a tap; multiple
 * choice (`multiple`) collects ticks until Done. `options` are
 * {value, label, hint?}; `value` is one value, or an array when multiple.
 */
export function ChoiceSheet({
  id,
  label,
  title,
  options,
  value,
  onChange,
  multiple = false,
  placeholder = 'Choose',
  display,
  disabled = false,
  invalid = false,
  describedBy,
}) {
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState([])
  const titleId = useId()
  const buttonRef = useRef(null)
  const sheetRef = useRef(null)

  const selected = multiple ? (value ?? []) : value
  const labelOf = (v) => options.find((o) => o.value === v)?.label ?? ''
  const text =
    display ?? (multiple ? selected.map(labelOf).filter(Boolean).join(', ') : selected !== '' && selected != null ? labelOf(selected) : '')

  useEffect(() => {
    if (!open) return undefined
    sheetRef.current?.focus()
    function onKey(event) {
      if (event.key === 'Escape') close()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  function show() {
    setPicked(multiple ? [...selected] : [])
    setOpen(true)
  }

  function close() {
    setOpen(false)
    buttonRef.current?.focus()
  }

  function choose(option) {
    if (multiple) {
      setPicked((current) =>
        current.includes(option.value) ? current.filter((v) => v !== option.value) : [...current, option.value],
      )
      return
    }
    onChange(option.value)
    close()
  }

  function done() {
    // Keep the order the options are listed in.
    onChange(options.map((o) => o.value).filter((v) => picked.includes(v)))
    close()
  }

  const isOn = (v) => (multiple ? picked.includes(v) : selected === v)

  return (
    <>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        className={`choice-field${text ? '' : ' choice-field--empty'}${invalid ? ' choice-field--invalid' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        aria-label={`${label}: ${text || placeholder}`}
        disabled={disabled}
        onClick={show}
      >
        <span className="choice-field__text">{text || placeholder}</span>
        <ChevronDown size={18} strokeWidth={2} aria-hidden="true" />
      </button>
      {open && (
        <div className="choice-sheet__backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
          <div
            ref={sheetRef}
            className="choice-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
          >
            <div className="choice-sheet__head">
              <h2 id={titleId}>{title ?? label}</h2>
              <button type="button" className="icon-button" aria-label="Close" onClick={close}>
                <X size={18} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
            <ul className="choice-sheet__list" aria-label={title ?? label}>
              {options.map((option) => (
                <li key={String(option.value)}>
                  <button
                    type="button"
                    className={`choice-sheet__option${isOn(option.value) ? ' choice-sheet__option--on' : ''}`}
                    aria-pressed={isOn(option.value)}
                    onClick={() => choose(option)}
                  >
                    {multiple && (
                      <span className="choice-sheet__box" aria-hidden="true">
                        {isOn(option.value) && <Check size={14} strokeWidth={3} />}
                      </span>
                    )}
                    <span className="choice-sheet__label">
                      {option.label}
                      {option.hint && <small>{option.hint}</small>}
                    </span>
                    {!multiple && isOn(option.value) && <Check size={18} strokeWidth={2.5} aria-hidden="true" />}
                  </button>
                </li>
              ))}
            </ul>
            {multiple && (
              <div className="choice-sheet__foot">
                <button type="button" onClick={done}>
                  Done{picked.length ? ` (${picked.length})` : ''}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
