import { ArrowLeft, BookOpen, CalendarClock, ClipboardList, UserRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CardStatusBadge } from '../components/onboarding/CardStatusBadge'
import { tuitionCardsApi } from '../lib/api'
import { ApiError } from '../lib/apiClient'
import { formatDateTime } from '../lib/dateWindow'
import { errorText } from '../lib/sessions'
import {
  COVER_LABELS,
  daysText,
  gradeText,
  hhmm,
  PAPER_LABELS,
  PLACE_LABELS,
  RELATIONSHIP_LABELS,
} from '../lib/tuitionCards'
import { usePageTitle } from '../lib/usePageTitle'

function Facts({ rows }) {
  return (
    <dl className="request-detail__facts">
      {rows
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div key={label} className="card-facts__row">
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
    </dl>
  )
}

function Block({ icon: Icon, title, children }) {
  return (
    <section className="request-detail__block card-block" aria-label={title}>
      <h3>
        <Icon size={14} strokeWidth={2} aria-hidden="true" /> {title}
      </h3>
      {children}
    </section>
  )
}

function SubjectSection({ item }) {
  const { subject } = item
  return (
    <section className="card-subject" aria-label={subject.display_name}>
      <h3 className="card-subject__name">
        {subject.display_name}
        {subject.code && <small>{subject.code}</small>}
      </h3>
      <Facts
        rows={[
          ['Paper', PAPER_LABELS[item.paper]],
          ['Latest grade', gradeText(item)],
          ['What to cover', COVER_LABELS[item.cover]],
        ]}
      />
      {item.chapters.length > 0 && (
        <ul className="card-chapters">
          {item.chapters.map((group) => (
            <li key={group.chapter || 'topics'}>
              {group.chapter && (
                <p className="card-chapters__name">
                  {group.chapter}
                  {group.whole && <span className="stage-badge">Whole chapter</span>}
                </p>
              )}
              {!group.whole && (
                <ul className="card-chapters__topics">
                  {group.topics.map((topic) => (
                    <li key={topic.id}>
                      {topic.number && <span className="card-chapters__number">{topic.number}</span>}
                      {topic.name}
                      {topic.extended_only && <span className="card-chapters__extended"> (Extended)</span>}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      {item.custom_topics.length > 0 && (
        <div className="card-custom">
          <p className="request-detail__label">Typed in</p>
          <ul className="card-chapters__topics">
            {item.custom_topics.map((topic) => (
              <li key={topic}>{topic}</li>
            ))}
          </ul>
        </div>
      )}
      {item.note && <p className="request-detail__text card-subject__note">Note: {item.note}</p>}
    </section>
  )
}

/** Staff: one tuition card exactly as the parent sent it. Read only. */
export function TuitionCardDetailPage() {
  const { id } = useParams()
  usePageTitle('Tuition card')
  const [card, setCard] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelled = false
    tuitionCardsApi
      .get(id)
      .then((res) => {
        if (!cancelled) setCard(res)
      })
      .catch((err) => {
        if (cancelled) return
        setError(err instanceof ApiError && err.status === 404 ? 'This tuition card does not exist.' : errorText(err, 'Could not load this tuition card.'))
      })
    return () => {
      cancelled = true
    }
  }, [id])

  return (
    <div className="page">
      <section className="recent-enrollments directory-card" aria-label="Tuition card">
        <div className="recent-enrollments__header">
          <div className="recent-enrollments__title">
            <ClipboardList size={16} strokeWidth={1.75} aria-hidden="true" />
            <h2>{card ? `${card.student_name}, Year ${card.year_group}` : 'Tuition card'}</h2>
            {card && <CardStatusBadge status={card.status} />}
          </div>
          <Link to="/tuition-cards" className="button button--secondary button--compact">
            <ArrowLeft size={14} strokeWidth={2} aria-hidden="true" />
            All tuition cards
          </Link>
        </div>
        {!card && !error && <p className="recent-enrollments__status">Loading…</p>}
        {error && (
          <p className="recent-enrollments__status" role="alert">
            {error}
          </p>
        )}
        {card && (
          <div className="request-detail">
            <p className="form-note">Sent {formatDateTime(new Date(card.submitted_at))} from the topic checklist.</p>
            <div className="card-blocks">
              <Block icon={UserRound} title="Parent">
                <Facts
                  rows={[
                    ['Name', card.parent_name],
                    ['Relationship', RELATIONSHIP_LABELS[card.parent_relationship]],
                    ['Phone', card.parent_phone],
                    ['Email', card.parent_email],
                  ]}
                />
              </Block>
              <Block icon={BookOpen} title="Student">
                <Facts
                  rows={[
                    ['Name', card.student_name],
                    ['Year', `Year ${card.year_group}`],
                    ['School', card.school],
                    ['Exams', card.exam_series],
                  ]}
                />
              </Block>
              <Block icon={CalendarClock} title="Availability">
                <Facts
                  rows={[
                    ['Days', daysText(card.days)],
                    ['Time', `${hhmm(card.time_from)} to ${hhmm(card.time_to)}`],
                    ['Where', PLACE_LABELS[card.place]],
                  ]}
                />
              </Block>
            </div>
            {card.notes && (
              <div className="request-detail__block">
                <h3>Notes</h3>
                <p className="request-detail__text">{card.notes}</p>
              </div>
            )}
            {card.subjects.map((item) => (
              <SubjectSection key={item.id} item={item} />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
