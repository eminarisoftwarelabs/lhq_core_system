import { Pencil } from 'lucide-react'
import {
  bracketHours,
  BRACKETS,
  checklistStep,
  DAYS,
  PAPERS,
  PLACES,
  RELATIONSHIPS,
  subjectsById,
  topicSummary,
} from '../../lib/checklist'

const labelOf = (options, value) => options.find((o) => o.value === value)?.label ?? ''
const MAX_NAMES = 6

/** "Number 1, Number 2, Bearings" (first few), for a Some topics subject. */
function topicNames(entry, subject) {
  const names = [
    ...subject.topics.filter((t) => entry.topics.includes(t.id)).map((t) => t.name),
    ...entry.custom,
  ]
  if (names.length <= MAX_NAMES) return names.join(', ')
  return `${names.slice(0, MAX_NAMES).join(', ')} and ${names.length - MAX_NAMES} more`
}

function Section({ title, step, onEdit, children }) {
  return (
    <section className="checklist-review__section" aria-label={title}>
      <div className="checklist-review__head">
        <h3>{title}</h3>
        <button
          type="button"
          className="checklist-review__edit"
          aria-label={`Edit ${title.toLowerCase()}`}
          onClick={() => onEdit(step)}
        >
          <Pencil size={14} strokeWidth={2} aria-hidden="true" />
          Edit
        </button>
      </div>
      {children}
    </section>
  )
}

function Rows({ rows }) {
  const shown = rows.filter(([, value]) => value)
  return (
    <dl className="checklist-review__rows">
      {shown.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * The checklist's review screen: a short summary of each step, each with
 * an Edit link that jumps back to it (`onEdit(stepKey)`).
 */
export function ChecklistReview({ form, catalog, onEdit }) {
  const byId = subjectsById(catalog)
  const days = DAYS.filter((d) => form.days.includes(d.value)).map((d) => d.label.slice(0, 3))
  const times = BRACKETS.filter((b) => form.brackets.includes(b.value)).map((b) => {
    const hours = bracketHours(catalog, b.value)
    return hours ? `${b.label} (${hours})` : b.label
  })

  return (
    <div className="checklist-review">
      <Section title="Parent" step="parent" onEdit={onEdit}>
        <Rows
          rows={[
            ['Name', form.parent.name],
            ['Relationship', labelOf(RELATIONSHIPS, form.parent.relationship)],
            ['Phone', form.parent.phone],
            ['Email', form.parent.email],
          ]}
        />
      </Section>
      <Section title="Student" step="student" onEdit={onEdit}>
        <Rows
          rows={[
            ['Name', form.student.name],
            ['Year', form.student.year ? `Year ${form.student.year}` : ''],
            ['Exams', form.student.exam],
            ['School', form.student.school],
          ]}
        />
      </Section>
      <Section title="Subjects" step="subjects" onEdit={onEdit}>
        <ul className="checklist-review__list">
          {form.subjects.map((s) => {
            const details = [s.paper ? labelOf(PAPERS, s.paper) : '', s.grade ? `latest grade ${s.grade}` : '']
              .filter(Boolean)
              .join(', ')
            return (
              <li key={s.id}>
                <b>{byId.get(s.id)?.name}</b>
                {details && ` · ${details}`}
              </li>
            )
          })}
        </ul>
      </Section>
      <Section title="Topics" step="topics" onEdit={onEdit}>
        <ul className="checklist-review__list">
          {form.subjects.map((s) => {
            const subject = byId.get(s.id)
            return (
              <li key={s.id}>
                <b>{subject?.name}</b>: {topicSummary(s)}
                {s.cover === 'SELECTED' && subject && (s.topics.length > 0 || s.custom.length > 0) && (
                  <>
                    <span className="checklist-review__topics">{topicNames(s, subject)}</span>
                    <button type="button" className="checklist-review__inline-edit" onClick={() => onEdit(checklistStep(s.id))}>
                      Change {subject.name} topics
                    </button>
                  </>
                )}
              </li>
            )
          })}
        </ul>
      </Section>
      <Section title="When and where" step="when" onEdit={onEdit}>
        <Rows
          rows={[
            ['Days', days.join(', ')],
            ['Times', times.join(', ')],
            ['Where', labelOf(PLACES, form.place)],
            ['Notes', form.notes.trim()],
          ]}
        />
      </Section>
    </div>
  )
}
