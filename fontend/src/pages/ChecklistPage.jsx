import { ArrowLeft, ArrowRight, CheckCircle2, CircleHelp, ListChecks, Send, Sun, Sunrise } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ChecklistReview } from '../components/checklist/ChecklistReview'
import { ChoiceSheet } from '../components/checklist/ChoiceSheet'
import { TopicPicker } from '../components/checklist/TopicPicker'
import { checklistApi } from '../lib/api'
import { ApiError } from '../lib/apiClient'
import {
  blankChecklist,
  blankSubject,
  bracketHours,
  BRACKETS,
  checklistSubjectId,
  clearDraft,
  COVERS,
  DAYS,
  examSeries,
  firstInvalidStep,
  GRADES,
  keepAllowed,
  levelForYear,
  loadDraft,
  MAX_SUBJECTS,
  MIN_FILL_MS,
  nextStep,
  PAPERS,
  PLACES,
  prevStep,
  progressOf,
  RELATIONSHIPS,
  remapForYear,
  saveDraft,
  selectedSubjects,
  setCoverForAll,
  STEPS,
  subjectsById,
  toPayload,
  validateStep,
} from '../lib/checklist'

const THANKS = 'Thank you. LHQ will contact you shortly to confirm your tutor and times.'
const TOO_MANY =
  'Too many checklists have been sent from this connection. Please try again in an hour, or call LHQ on 0992 525 250.'
const BRACKET_ICONS = { MORNING: Sunrise, AFTERNOON: Sun }

function labelOf(options, value) {
  return options.find((o) => o.value === value)?.label ?? ''
}

function FieldError({ id, message }) {
  if (!message) return null
  return (
    <p id={`${id}-error`} className="field-error" role="alert">
      {message}
    </p>
  )
}

function TextField({ id, label, required = false, error, ...input }) {
  return (
    <div className={`field${required ? ' field--required' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        {...input}
      />
      <FieldError id={id} message={error} />
    </div>
  )
}

/** What the server said, as plain lines. */
function serverMessages(err) {
  if (err instanceof ApiError && err.status === 429) return [TOO_MANY]
  if (err instanceof ApiError && err.status === 413) return ['This checklist is too long to send. Please shorten the notes.']
  if (err instanceof ApiError && err.status === 400 && err.data) {
    const lines = []
    const walk = (value) => {
      if (typeof value === 'string') lines.push(value)
      else if (Array.isArray(value)) value.forEach(walk)
      else if (value && typeof value === 'object') Object.values(value).forEach(walk)
    }
    walk(err.data)
    return ['Some answers need another look.', ...lines.slice(0, 5)]
  }
  return ['Could not send your checklist. Check your connection and try again. Your answers are kept on this device.']
}

/** The step's heading; focused on each step change so it is read out. */
function StepTitle({ headingRef, children, lead }) {
  return (
    <>
      <h2 id="checklist-step-title" ref={headingRef} tabIndex={-1}>
        {children}
      </h2>
      {lead && <p className="checklist-step__lead">{lead}</p>}
    </>
  )
}

/** "Step 2 of 6 · Student" with a six part bar. */
function Progress({ step }) {
  const { number, total, label } = progressOf(step)
  return (
    <div className="checklist-progress">
      <p className="checklist-progress__text">
        <b>
          Step {number} of {total}
        </b>
        {` · ${label}`}
      </p>
      <ol className="checklist-progress__bar" aria-hidden="true">
        {STEPS.map((s, i) => (
          <li
            key={s.key}
            className={`checklist-progress__part${i + 1 < number ? ' checklist-progress__part--done' : ''}${i + 1 === number ? ' checklist-progress__part--now' : ''}`}
          />
        ))}
      </ol>
    </div>
  )
}

/**
 * /checklist: the public topic checklist (no login), one step per screen.
 * A parent or student says who they are, which subjects and topics, and
 * when they are free; submitting saves it straight into the system as a
 * New tuition card. A draft, current step included, is kept on the
 * device until it is sent.
 */
export function ChecklistPage() {
  const [catalog, setCatalog] = useState(null)
  const [loadError, setLoadError] = useState(false)
  const [form, setForm] = useState(blankChecklist)
  const [showErrors, setShowErrors] = useState(false)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState(null)
  const [sent, setSent] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const token = useRef({ value: '', loadedAt: 0 })
  const honeypot = useRef(null)
  const heading = useRef(null)
  const moved = useRef(false)

  useEffect(() => {
    document.title = 'Topic checklist · LHQ'
  }, [])

  useEffect(() => {
    let cancelled = false
    checklistApi
      .catalog()
      .then((data) => {
        if (cancelled) return
        token.current = { value: data.form_token, loadedAt: Date.now() }
        setCatalog(data)
        setForm(loadDraft(data))
        setLoadError(false)
      })
      .catch(() => {
        if (!cancelled) setLoadError(true)
      })
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  useEffect(() => {
    if (catalog && !sent) saveDraft(form)
  }, [form, catalog, sent])

  // A new step starts at the top, with its heading read out.
  useEffect(() => {
    if (!moved.current) return
    moved.current = false
    window.scrollTo?.(0, 0)
    heading.current?.focus({ preventScroll: true })
  }, [form.step])

  if (loadError) {
    return (
      <ChecklistShell>
        <section className="checklist-panel" role="alert">
          <p>Could not load the checklist. Check your connection and try again.</p>
          <button type="button" onClick={() => setReloadKey((k) => k + 1)}>
            Try again
          </button>
        </section>
      </ChecklistShell>
    )
  }
  if (!catalog) {
    return (
      <ChecklistShell>
        <p className="form-note">Loading the checklist…</p>
      </ChecklistShell>
    )
  }

  if (sent) {
    return (
      <ChecklistShell>
        <section className="checklist-panel checklist-thanks" role="status">
          <CheckCircle2 size={40} strokeWidth={1.75} aria-hidden="true" />
          <p>{THANKS}</p>
          <button
            type="button"
            onClick={() => {
              setSent(false)
              setForm(blankChecklist())
              setShowErrors(false)
              setCatalog(null)
              setReloadKey((k) => k + 1)
              window.scrollTo?.(0, 0)
            }}
          >
            Start a new checklist
          </button>
        </section>
      </ChecklistShell>
    )
  }

  const step = form.step
  const errors = showErrors ? validateStep(form, catalog, step) : {}
  const blocked = Object.keys(errors).length > 0
  const byId = subjectsById(catalog)
  const level = levelForYear(catalog, form.student.year)
  const subjectOptions = (level?.subjects ?? []).map((s) => ({ value: s.id, label: s.name, hint: s.code || undefined }))

  const set = (part, changes) => setForm((f) => ({ ...f, [part]: { ...f[part], ...changes } }))
  const setEntry = (id, changes) =>
    setForm((f) => ({ ...f, subjects: f.subjects.map((s) => (s.id === id ? { ...s, ...changes } : s)) }))

  function goTo(target) {
    moved.current = true
    setShowErrors(false)
    setSendError(null)
    setForm((f) => ({ ...f, step: target }))
  }

  function focusFirst(found) {
    const first = Object.keys(found)[0]
    // After the error messages have rendered.
    setTimeout(() => {
      const el = document.getElementById(first)
      el?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
      el?.focus?.({ preventScroll: true })
    }, 0)
  }

  function next() {
    const found = validateStep(form, catalog, step)
    if (Object.keys(found).length) {
      setShowErrors(true)
      focusFirst(found)
      return
    }
    goTo(nextStep(form, step))
  }

  function chooseYear(year) {
    if (year === form.student.year) return
    const { subjects, dropped, losesTopics } = remapForYear(catalog, form, year)
    if (dropped.length || losesTopics) {
      const lost = [
        dropped.length ? `${dropped.join(', ')} ${dropped.length === 1 ? 'is' : 'are'} not offered for Year ${year}` : '',
        losesTopics ? 'the topics you ticked will be cleared' : '',
      ]
        .filter(Boolean)
        .join(', and ')
      if (!window.confirm(`Change to Year ${year}? ${lost[0].toUpperCase()}${lost.slice(1)}.`)) return
    }
    setForm((f) => ({ ...f, student: { ...f.student, year }, subjects }))
  }

  function chooseSubjects(ids) {
    const keep = form.subjects.filter((s) => ids.includes(s.id))
    const removed = form.subjects.filter((s) => !ids.includes(s.id) && (s.topics.length || s.custom.length))
    if (removed.length) {
      const names = removed.map((s) => byId.get(s.id)?.name).join(', ')
      if (!window.confirm(`Remove ${names} and the topics you ticked?`)) return
    }
    const subjects = ids.map((id) => keep.find((s) => s.id === id) ?? blankSubject(id))
    setForm((f) => ({ ...f, subjects: subjects.slice(0, MAX_SUBJECTS) }))
  }

  const toggle = (list, value) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value])

  async function submit() {
    if (sending) return
    const bad = firstInvalidStep(form, catalog)
    if (bad) {
      goTo(bad)
      setShowErrors(true)
      return
    }
    setSendError(null)
    setSending(true)
    try {
      // The server ignores anything sent within seconds of opening the page.
      const wait = token.current.loadedAt + MIN_FILL_MS - Date.now()
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
      await checklistApi.submit(toPayload(form, token.current.value, honeypot.current?.value ?? ''))
      clearDraft()
      setSent(true)
      window.scrollTo?.(0, 0)
    } catch (err) {
      setSendError(serverMessages(err))
    } finally {
      setSending(false)
    }
  }

  function onSubmit(event) {
    event.preventDefault()
    if (step === 'review') submit()
    else next()
  }

  let body = null
  if (step === 'parent') {
    body = (
      <>
        <StepTitle headingRef={heading} lead="So LHQ can contact you about tutors and times.">About you</StepTitle>
        <TextField
          id="parent-name"
          label="Your name"
          required
          autoComplete="name"
          maxLength={120}
          value={form.parent.name}
          error={errors['parent-name']}
          onChange={(e) => set('parent', { name: e.target.value })}
        />
        <TextField
          id="parent-phone"
          label="Phone"
          required
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          maxLength={30}
          placeholder="0991 234 567"
          value={form.parent.phone}
          error={errors['parent-phone']}
          onChange={(e) => set('parent', { phone: e.target.value })}
        />
        <div className="field field--required">
          <span className="field__label">You are the student&rsquo;s</span>
          <ChoiceSheet
            id="parent-relationship"
            label="You are the student's"
            title="You are the student's"
            options={RELATIONSHIPS}
            value={form.parent.relationship}
            invalid={Boolean(errors['parent-relationship'])}
            describedBy={errors['parent-relationship'] ? 'parent-relationship-error' : undefined}
            onChange={(relationship) => set('parent', { relationship })}
          />
          <FieldError id="parent-relationship" message={errors['parent-relationship']} />
        </div>
        <TextField
          id="parent-email"
          label="Email (optional)"
          type="email"
          autoComplete="email"
          maxLength={254}
          value={form.parent.email}
          error={errors['parent-email']}
          onChange={(e) => set('parent', { email: e.target.value })}
        />
      </>
    )
  } else if (step === 'student') {
    body = (
      <>
        <StepTitle headingRef={heading}>The student</StepTitle>
        <TextField
          id="student-name"
          label="Student's name"
          required
          maxLength={120}
          value={form.student.name}
          error={errors['student-name']}
          onChange={(e) => set('student', { name: e.target.value })}
        />
        <div className="checklist-grid">
          <div className="field field--required">
            <span className="field__label">Year</span>
            <ChoiceSheet
              id="student-year"
              label="Year"
              title="Which year?"
              options={catalog.year_groups.map((y) => ({ value: y, label: `Year ${y}` }))}
              value={form.student.year}
              invalid={Boolean(errors['student-year'])}
              describedBy={errors['student-year'] ? 'student-year-error' : undefined}
              onChange={chooseYear}
            />
            <FieldError id="student-year" message={errors['student-year']} />
          </div>
          <div className="field">
            <span className="field__label">Exams</span>
            <ChoiceSheet
              id="student-exam"
              label="Exams"
              title="When are the exams?"
              options={examSeries().map((x) => ({ value: x, label: x }))}
              value={form.student.exam}
              placeholder="Not sure"
              onChange={(exam) => set('student', { exam })}
            />
          </div>
        </div>
        <TextField
          id="student-school"
          label="School"
          maxLength={150}
          value={form.student.school}
          onChange={(e) => set('student', { school: e.target.value })}
        />
      </>
    )
  } else if (step === 'subjects') {
    body = (
      <>
        <StepTitle headingRef={heading} lead={level ? `The Year ${form.student.year} subjects you'd like help with.` : undefined}>Subjects</StepTitle>
        <div className="field field--required">
          <span className="field__label">Subjects</span>
          <ChoiceSheet
            id="subjects"
            label="Subjects"
            title="Your subjects"
            multiple
            options={subjectOptions}
            value={form.subjects.map((s) => s.id)}
            disabled={!level}
            placeholder={level ? 'Choose your subjects' : 'Choose the year first'}
            invalid={Boolean(errors.subjects)}
            describedBy={errors.subjects ? 'subjects-error' : undefined}
            onChange={chooseSubjects}
          />
          <FieldError id="subjects" message={errors.subjects} />
        </div>
        {form.subjects.map((entry) => {
          const subject = byId.get(entry.id)
          return (
            <div key={entry.id} className="checklist-subject">
              <p className="checklist-subject__name">
                {subject.name}
                {subject.code && <small>{subject.code}</small>}
              </p>
              <div className="checklist-grid">
                {subject.has_paper && (
                  <div className="field">
                    <span className="field__label">Paper</span>
                    <ChoiceSheet
                      id={`paper-${entry.id}`}
                      label={`${subject.name} paper`}
                      title={`${subject.name}: which paper?`}
                      options={PAPERS}
                      value={entry.paper}
                      placeholder="Not sure"
                      onChange={(paper) => setEntry(entry.id, keepAllowed({ ...entry, paper }, subject))}
                    />
                  </div>
                )}
                <div className="field">
                  <span className="field__label">Latest grade (optional)</span>
                  <ChoiceSheet
                    id={`grade-${entry.id}`}
                    label={`${subject.name} latest grade`}
                    title={`${subject.name}: latest grade`}
                    options={[...GRADES.map((g) => ({ value: g, label: g })), { value: '', label: "I don't know" }]}
                    value={entry.grade}
                    placeholder="I don't know"
                    onChange={(grade) => setEntry(entry.id, { grade })}
                  />
                </div>
              </div>
            </div>
          )
        })}
      </>
    )
  } else if (step === 'topics') {
    const allAre = (cover) => form.subjects.length > 0 && form.subjects.every((s) => s.cover === cover)
    const some = selectedSubjects(form).length
    body = (
      <>
        <StepTitle headingRef={heading} lead="For each subject, what should the tutor cover?">What to cover</StepTitle>
        <div className="checklist-cover-all" role="group" aria-label="Set every subject at once">
          <button
            type="button"
            className="checklist-cover-all__button"
            aria-pressed={allAre('FULL')}
            onClick={() => setForm((f) => setCoverForAll(f, 'FULL'))}
          >
            <ListChecks size={18} strokeWidth={2} aria-hidden="true" />
            Whole course for all
          </button>
          <button
            type="button"
            className="checklist-cover-all__button"
            aria-pressed={allAre('UNSURE')}
            onClick={() => setForm((f) => setCoverForAll(f, 'UNSURE'))}
          >
            <CircleHelp size={18} strokeWidth={2} aria-hidden="true" />
            Not sure yet for all
          </button>
        </div>
        <ul className="checklist-cover-list">
          {form.subjects.map((entry) => {
            const subject = byId.get(entry.id)
            const error = errors[`cover-${entry.id}`]
            return (
              <li key={entry.id} className={`checklist-cover${error ? ' checklist-cover--invalid' : ''}`}>
                <p className="checklist-cover__name" id={`cover-${entry.id}-name`}>
                  {subject.name}
                  {entry.paper && entry.paper !== 'NOT_SURE' && <small>{labelOf(PAPERS, entry.paper)}</small>}
                </p>
                <div
                  id={`cover-${entry.id}`}
                  className="checklist-cover__options"
                  role="radiogroup"
                  aria-labelledby={`cover-${entry.id}-name`}
                  aria-describedby={error ? `cover-${entry.id}-error` : undefined}
                  tabIndex={-1}
                >
                  {COVERS.map((cover) => (
                    <button
                      key={cover.value}
                      type="button"
                      role="radio"
                      aria-checked={entry.cover === cover.value}
                      className="checklist-cover__option"
                      onClick={() => setEntry(entry.id, { cover: cover.value })}
                    >
                      {cover.label}
                    </button>
                  ))}
                </div>
                <FieldError id={`cover-${entry.id}`} message={error} />
              </li>
            )
          })}
        </ul>
        {some > 0 && (
          <p className="form-note">
            Next you&rsquo;ll tick the topics for {some === 1 ? 'the subject' : `the ${some} subjects`} set to Some topics.
          </p>
        )}
      </>
    )
  } else if (checklistSubjectId(step) !== null) {
    const id = checklistSubjectId(step)
    const entry = form.subjects.find((s) => s.id === id)
    const subject = byId.get(id)
    const selected = selectedSubjects(form)
    const error = errors[`topics-${id}`]
    if (entry && subject) {
      body = (
        <>
          <StepTitle headingRef={heading}>
            {subject.name}{' '}
            <span className="checklist-step__count">
              ({selected.findIndex((s) => s.id === id) + 1} of {selected.length})
            </span>
          </StepTitle>
          <div id={`topics-${id}`} tabIndex={-1} className="checklist-step__topics">
            <TopicPicker
              subject={subject}
              entry={entry}
              errorId={error ? `topics-${id}-error` : undefined}
              onChange={(changed) => setEntry(id, changed)}
            />
          </div>
          <FieldError id={`topics-${id}`} message={error} />
          <div className="field field--full">
            <label htmlFor={`note-${id}`}>Note for {subject.name} (optional)</label>
            <textarea
              id={`note-${id}`}
              rows={2}
              maxLength={500}
              value={entry.note}
              onChange={(e) => setEntry(id, { note: e.target.value })}
            />
          </div>
        </>
      )
    }
  } else if (step === 'when') {
    body = (
      <>
        <StepTitle headingRef={heading}>When and where</StepTitle>
        <div className="field field--required">
          <span className="field__label" id="days-label">
            Days you could usually come
          </span>
          <div
            id="days"
            className="day-buttons"
            role="group"
            aria-labelledby="days-label"
            aria-describedby={errors.days ? 'days-error' : undefined}
            tabIndex={-1}
          >
            {DAYS.map((day) => (
              <button
                key={day.value}
                type="button"
                className="day-button"
                aria-pressed={form.days.includes(day.value)}
                aria-label={day.label}
                onClick={() => setForm((f) => ({ ...f, days: toggle(f.days, day.value).sort((a, b) => a - b) }))}
              >
                {day.short}
              </button>
            ))}
          </div>
          <FieldError id="days" message={errors.days} />
        </div>
        <div className="field field--required">
          <span className="field__label" id="brackets-label">
            Times
          </span>
          <div
            id="brackets"
            className="checklist-brackets"
            role="group"
            aria-labelledby="brackets-label"
            aria-describedby={errors.brackets ? 'brackets-error' : 'brackets-hint'}
            tabIndex={-1}
          >
            {BRACKETS.map((bracket) => {
              const Icon = BRACKET_ICONS[bracket.value]
              return (
                <button
                  key={bracket.value}
                  type="button"
                  className="checklist-bracket"
                  aria-pressed={form.brackets.includes(bracket.value)}
                  onClick={() => setForm((f) => ({ ...f, brackets: toggle(f.brackets, bracket.value) }))}
                >
                  <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
                  <span className="checklist-bracket__label">{bracket.label}</span>
                  <small>{bracketHours(catalog, bracket.value)}</small>
                </button>
              )
            })}
          </div>
          <FieldError id="brackets" message={errors.brackets} />
          {!errors.brackets && (
            <p className="form-note" id="brackets-hint">
              Choose both if either works.
            </p>
          )}
        </div>
        <div className="field field--required">
          <span className="field__label">Where</span>
          <ChoiceSheet
            id="place"
            label="Where"
            title="Where would you like your sessions?"
            options={PLACES}
            value={form.place}
            invalid={Boolean(errors.place)}
            describedBy={errors.place ? 'place-error' : undefined}
            onChange={(place) => setForm((f) => ({ ...f, place }))}
          />
          <FieldError id="place" message={errors.place} />
        </div>
        <div className="field field--full">
          <label htmlFor="notes">Notes (optional)</label>
          <textarea
            id="notes"
            rows={3}
            maxLength={1000}
            placeholder="For example: only after 4 pm on Fridays, or away the last week of December."
            value={form.notes}
            onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
          />
        </div>
      </>
    )
  } else if (step === 'review') {
    body = (
      <>
        <StepTitle headingRef={heading} lead="Check your answers. Tap Edit to change anything.">Check and send</StepTitle>
        <ChecklistReview form={form} catalog={catalog} onEdit={goTo} />
        {sendError && (
          <div className="form-error" role="alert">
            {sendError.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        )}
      </>
    )
  }

  return (
    <ChecklistShell>
      <Progress step={step} />
      <form className="checklist-form" noValidate onSubmit={onSubmit} aria-label="Topic checklist">
        <section className="checklist-panel checklist-step" aria-labelledby="checklist-step-title">
          {body}
        </section>
        {/* People never see or fill this in; bots usually do. Always mounted. */}
        <div className="checklist-honeypot" aria-hidden="true">
          <label htmlFor="website">Website</label>
          <input id="website" name="website" ref={honeypot} tabIndex={-1} autoComplete="off" defaultValue="" />
        </div>
        <div className="checklist-actions">
          {blocked && (
            <p className="checklist-actions__error" role="alert">
              Please answer the questions marked in red before going on.
            </p>
          )}
          <div className="checklist-actions__buttons">
            {step !== 'parent' && (
              <button type="button" className="button--secondary checklist-actions__back" onClick={() => goTo(prevStep(form, step))}>
                <ArrowLeft size={18} strokeWidth={2} aria-hidden="true" />
                Back
              </button>
            )}
            {step === 'review' ? (
              <button type="submit" className="checklist-actions__next" disabled={sending}>
                <Send size={18} strokeWidth={2} aria-hidden="true" />
                {sending ? 'Sending…' : 'Submit'}
              </button>
            ) : (
              <button type="submit" className="checklist-actions__next">
                Next
                <ArrowRight size={18} strokeWidth={2} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </form>
    </ChecklistShell>
  )
}

function ChecklistShell({ children }) {
  return (
    <div className="checklist-page">
      <header className="checklist-header">
        <div className="checklist-header__inner">
          <span className="checklist-header__logo">
            <img src="/logo.png" alt="LHQ Learning Solutions" width="320" height="167" />
          </span>
          <div>
            <h1>Topic checklist</h1>
            <p>Tell us what you&rsquo;d like help with. It takes about 3 minutes.</p>
          </div>
        </div>
      </header>
      <main className="checklist-main">{children}</main>
      <footer className="checklist-footer">Your checklist goes only to LHQ Learning Solutions.</footer>
    </div>
  )
}
