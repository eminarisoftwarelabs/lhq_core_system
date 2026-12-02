import { CheckCircle2, ChevronDown, Send } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { ChoiceSheet } from '../components/checklist/ChoiceSheet'
import { TopicPicker } from '../components/checklist/TopicPicker'
import { checklistApi } from '../lib/api'
import { ApiError } from '../lib/apiClient'
import {
  blankChecklist,
  blankSubject,
  clearDraft,
  COVERS,
  DAYS,
  examSeries,
  GRADE_BASES,
  gradeMonths,
  GRADES,
  keepAllowed,
  levelForYear,
  loadDraft,
  MAX_SUBJECTS,
  MIN_FILL_MS,
  monthLabel,
  PAPERS,
  PLACES,
  RELATIONSHIPS,
  remapForYear,
  saveDraft,
  subjectsById,
  topicSummary,
  toPayload,
  validateChecklist,
} from '../lib/checklist'

const THANKS = 'Thank you. LHQ will contact you shortly to confirm your tutor and times.'
const TOO_MANY =
  'Too many checklists have been sent from this connection. Please try again in an hour, or call LHQ on 0992 525 250.'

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

function Panel({ number, title, children }) {
  const id = useId()
  return (
    <section className="checklist-panel" aria-labelledby={id}>
      <h2 id={id}>
        <span className="checklist-panel__number" aria-hidden="true">
          {number}
        </span>
        {title}
      </h2>
      {children}
    </section>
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

function Review({ form, catalog }) {
  const byId = subjectsById(catalog)
  const days = DAYS.filter((d) => form.days.includes(d.value)).map((d) => d.label.slice(0, 3))
  return (
    <dl className="checklist-review">
      <dt>Student</dt>
      <dd>
        {form.student.name || '—'}
        {form.student.year ? `, Year ${form.student.year}` : ''}
        {form.student.exam ? ` · ${form.student.exam}` : ''}
      </dd>
      <dt>Parent</dt>
      <dd>
        {form.parent.name || '—'}
        {form.parent.relationship ? ` (${labelOf(RELATIONSHIPS, form.parent.relationship)})` : ''}
        {form.parent.phone ? ` · ${form.parent.phone}` : ''}
      </dd>
      <dt>Subjects</dt>
      <dd>
        {form.subjects.length ? (
          <ul>
            {form.subjects.map((s) => (
              <li key={s.id}>
                {byId.get(s.id)?.name}
                {s.paper ? ` (${labelOf(PAPERS, s.paper)})` : ''}: {topicSummary(s)}
              </li>
            ))}
          </ul>
        ) : (
          '—'
        )}
      </dd>
      <dt>When</dt>
      <dd>
        {days.length ? days.join(', ') : '—'}
        {form.from && form.to ? `, ${form.from} to ${form.to}` : ''}
        {form.place ? ` · ${labelOf(PLACES, form.place)}` : ''}
      </dd>
    </dl>
  )
}

/**
 * /checklist: the public topic checklist (no login). A parent or student
 * says who they are, which subjects and topics, and when they are free;
 * submitting saves it straight into the system as a New tuition card.
 * A draft is kept on the device until it is sent.
 */
export function ChecklistPage() {
  const [catalog, setCatalog] = useState(null)
  const [loadError, setLoadError] = useState(false)
  const [form, setForm] = useState(blankChecklist)
  const [showErrors, setShowErrors] = useState(false)
  const [openSubject, setOpenSubject] = useState(null)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState(null)
  const [sent, setSent] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const token = useRef({ value: '', loadedAt: 0 })
  const honeypot = useRef(null)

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
          <CheckCircle2 size={36} strokeWidth={1.75} aria-hidden="true" />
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

  const errors = showErrors ? validateChecklist(form, catalog) : {}
  const byId = subjectsById(catalog)
  const level = levelForYear(catalog, form.student.year)
  const subjectOptions = (level?.subjects ?? []).map((s) => ({ value: s.id, label: s.name, hint: s.code || undefined }))
  const months = gradeMonths()

  const set = (part, changes) => setForm((f) => ({ ...f, [part]: { ...f[part], ...changes } }))
  const setEntry = (id, next) =>
    setForm((f) => ({ ...f, subjects: f.subjects.map((s) => (s.id === id ? next : s)) }))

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
    const added = ids.filter((id) => !keep.some((s) => s.id === id)).map(blankSubject)
    const subjects = ids.map((id) => keep.find((s) => s.id === id) ?? added.find((s) => s.id === id))
    setForm((f) => ({ ...f, subjects: subjects.slice(0, MAX_SUBJECTS) }))
  }

  function toggleDay(day) {
    setForm((f) => ({
      ...f,
      days: f.days.includes(day) ? f.days.filter((d) => d !== day) : [...f.days, day].sort((a, b) => a - b),
    }))
  }

  function goToFirstProblem(found) {
    const first = Object.keys(found)[0]
    if (!first) return
    if (first.startsWith('topics-')) setOpenSubject(Number(first.slice(7)))
    const target = first === 'time' ? 'time-from' : first
    // After the topics section has had a chance to open.
    setTimeout(() => {
      const el = document.getElementById(target)
      el?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
      el?.focus?.({ preventScroll: true })
    }, 0)
  }

  async function submit(event) {
    event.preventDefault()
    if (sending) return
    const found = validateChecklist(form, catalog)
    setShowErrors(true)
    setSendError(null)
    if (Object.keys(found).length) {
      goToFirstProblem(found)
      return
    }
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

  return (
    <ChecklistShell>
      <form className="checklist-form" noValidate onSubmit={submit} aria-label="Topic checklist">
        <Panel number={1} title="About you">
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
            <span className="field__label" id="parent-relationship-label">
              You are the student&rsquo;s
            </span>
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
        </Panel>

        <Panel number={2} title="The student">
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
        </Panel>

        <Panel number={3} title="Subjects">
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
                      onChange={(grade) =>
                        setEntry(entry.id, grade ? { ...entry, grade } : { ...entry, grade, basis: '', month: '' })
                      }
                    />
                  </div>
                </div>
                {entry.grade && (
                  <div className="checklist-grid">
                    <div className="field">
                      <span className="field__label">When was that?</span>
                      <ChoiceSheet
                        id={`month-${entry.id}`}
                        label={`${subject.name} grade month`}
                        title="When was that?"
                        options={months}
                        value={entry.month}
                        display={monthLabel(entry.month)}
                        onChange={(month) => setEntry(entry.id, { ...entry, month })}
                      />
                    </div>
                    <div className="field">
                      <span className="field__label">Where it came from</span>
                      <ChoiceSheet
                        id={`basis-${entry.id}`}
                        label={`${subject.name} grade source`}
                        title="Where the grade came from"
                        options={GRADE_BASES.map((b) => ({ value: b, label: b }))}
                        value={entry.basis}
                        onChange={(basis) => setEntry(entry.id, { ...entry, basis })}
                      />
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </Panel>

        <Panel number={4} title="Topics">
          {!form.subjects.length && <p className="form-note">Choose your subjects in step 3 first.</p>}
          {form.subjects.map((entry) => {
            const subject = byId.get(entry.id)
            const open = openSubject === entry.id
            const error = errors[`topics-${entry.id}`]
            return (
              <div key={entry.id} className={`checklist-topics${error ? ' checklist-topics--invalid' : ''}`}>
                <button
                  type="button"
                  id={`topics-${entry.id}`}
                  className="checklist-topics__head"
                  aria-expanded={open}
                  onClick={() => setOpenSubject(open ? null : entry.id)}
                >
                  <span>
                    <b>{subject.name}</b>
                    {entry.paper && entry.paper !== 'NOT_SURE' && <small> {labelOf(PAPERS, entry.paper)}</small>}
                    <span className="checklist-topics__summary">{topicSummary(entry)}</span>
                  </span>
                  <ChevronDown size={18} strokeWidth={2} aria-hidden="true" />
                </button>
                <FieldError id={`topics-${entry.id}`} message={error} />
                {open && (
                  <div className="checklist-topics__body">
                    <div className="cover-options" role="radiogroup" aria-label={`${subject.name}: what to cover`}>
                      {COVERS.map((cover) => (
                        <button
                          key={cover.value}
                          type="button"
                          role="radio"
                          aria-checked={entry.cover === cover.value}
                          className={`cover-option${entry.cover === cover.value ? ' cover-option--on' : ''}`}
                          onClick={() => setEntry(entry.id, { ...entry, cover: cover.value })}
                        >
                          <span>{cover.label}</span>
                          <small>{cover.hint}</small>
                        </button>
                      ))}
                    </div>
                    {entry.cover === 'FULL' && (
                      <p className="form-note">Your tutor will start from the beginning and work through the whole course.</p>
                    )}
                    {entry.cover === 'UNSURE' && (
                      <p className="form-note">That&rsquo;s fine. Your tutor will check where you are in the first session.</p>
                    )}
                    {entry.cover === 'SELECTED' && (
                      <TopicPicker
                        subject={subject}
                        entry={entry}
                        errorId={error ? `topics-${entry.id}-error` : undefined}
                        onChange={(next) => setEntry(entry.id, next)}
                      />
                    )}
                    <div className="field field--full">
                      <label htmlFor={`note-${entry.id}`}>Note for {subject.name} (optional)</label>
                      <textarea
                        id={`note-${entry.id}`}
                        rows={2}
                        maxLength={500}
                        value={entry.note}
                        onChange={(e) => setEntry(entry.id, { ...entry, note: e.target.value })}
                      />
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </Panel>

        <Panel number={5} title="When and where">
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
                  onClick={() => toggleDay(day.value)}
                >
                  {day.short}
                </button>
              ))}
            </div>
            <FieldError id="days" message={errors.days} />
          </div>
          <div className="checklist-grid">
            <TextField
              id="time-from"
              label="From"
              required
              type="time"
              value={form.from}
              error={errors.time}
              onChange={(e) => setForm((f) => ({ ...f, from: e.target.value }))}
            />
            <TextField
              id="time-to"
              label="To"
              required
              type="time"
              value={form.to}
              onChange={(e) => setForm((f) => ({ ...f, to: e.target.value }))}
            />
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
        </Panel>

        <Panel number={6} title="Anything else?">
          <div className="field field--full">
            <label htmlFor="notes">Anything we should know (optional)</label>
            <textarea
              id="notes"
              rows={3}
              maxLength={1000}
              placeholder="For example: away the last week of December, or only after 4 pm on Fridays."
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </div>
          {/* People never see or fill this in; bots usually do. */}
          <div className="checklist-honeypot" aria-hidden="true">
            <label htmlFor="website">Website</label>
            <input id="website" name="website" ref={honeypot} tabIndex={-1} autoComplete="off" defaultValue="" />
          </div>
          <h3 className="checklist-review__title">Your checklist</h3>
          <Review form={form} catalog={catalog} />
          {sendError && (
            <div className="form-error" role="alert">
              {sendError.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          )}
          <button type="submit" className="checklist-submit" disabled={sending}>
            <Send size={16} strokeWidth={2} aria-hidden="true" />
            {sending ? 'Sending…' : 'Submit'}
          </button>
        </Panel>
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
