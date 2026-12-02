import { ClipboardList } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CardStatusBadge } from '../components/onboarding/CardStatusBadge'
import { tuitionCardsApi } from '../lib/api'
import { formatDateTime } from '../lib/dateWindow'
import { errorText } from '../lib/sessions'
import { usePageTitle } from '../lib/usePageTitle'

/** Staff: tuition cards from the public topic checklist, newest first. */
export function TuitionCardsPage() {
  usePageTitle('Tuition cards')
  const [cards, setCards] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelled = false
    tuitionCardsApi
      .list({ status: 'NEW' })
      .then((res) => {
        if (!cancelled) setCards(res)
      })
      .catch((err) => {
        if (!cancelled) setError(errorText(err, 'Could not load the tuition cards.'))
      })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <div className="page">
      <section className="recent-enrollments directory-card" aria-label="Tuition cards">
        <div className="recent-enrollments__header">
          <div className="recent-enrollments__title">
            <ClipboardList size={16} strokeWidth={1.75} aria-hidden="true" />
            <h2>New tuition cards</h2>
            {cards && <span className="onboarding-section__count">{cards.length}</span>}
          </div>
          <span className="recent-enrollments__date">From the topic checklist at /checklist</span>
        </div>
        {!cards && !error && <p className="recent-enrollments__status">Loading…</p>}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {cards?.length === 0 && (
          <div className="empty-state">
            <span className="empty-state__icon">
              <ClipboardList size={22} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <p>No new checklists.</p>
          </div>
        )}
        {cards?.length > 0 && (
          <ul className="session-list">
            {cards.map((card) => (
              <li key={card.id}>
                <Link to={`/tuition-cards/${card.id}`} className="session-row session-row--link card-row">
                  <span className="session-row__body">
                    <span className="session-row__title">
                      {card.student_name} · Year {card.year_group}
                    </span>
                    <span className="session-row__sub">
                      {card.subjects_count} {card.subjects_count === 1 ? 'subject' : 'subjects'} · {card.parent_name},{' '}
                      {card.parent_phone}
                    </span>
                  </span>
                  <span className="session-row__end">
                    <span className="card-row__when">{formatDateTime(new Date(card.submitted_at))}</span>
                    <CardStatusBadge status={card.status} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
