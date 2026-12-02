import { ChevronDown, X } from 'lucide-react'
import { useId, useState } from 'react'
import {
  chapterState,
  chaptersOf,
  hasChapters,
  MAX_CUSTOM_TOPICS,
  toggleChapter,
  toggleId,
} from '../../lib/checklist'

function Tick({ state }) {
  return <span className={`topic-tick topic-tick--${state}`} aria-hidden="true" />
}

/**
 * The topic checklist for one subject: chapters that open to "All of
 * [chapter]" and its topics, or a flat tick list for a subject without
 * chapters; then topics typed in by hand. Extended only topics carry an
 * E and are left out for a Core paper.
 */
export function TopicPicker({ subject, entry, onChange, errorId }) {
  const inputId = useId()
  const [openChapter, setOpenChapter] = useState(null)
  const [typed, setTyped] = useState('')
  const groups = chaptersOf(subject, entry.paper)
  const chaptered = hasChapters(subject)
  const anyExtended = entry.paper !== 'CORE' && subject.topics.some((t) => t.extended_only)
  const setTopics = (topics) => onChange({ ...entry, topics })

  function addTyped() {
    const value = typed.trim().slice(0, 120)
    if (!value || entry.custom.includes(value) || entry.custom.length >= MAX_CUSTOM_TOPICS) return
    onChange({ ...entry, custom: [...entry.custom, value] })
    setTyped('')
  }

  function topicButton(topic) {
    const on = entry.topics.includes(topic.id)
    return (
      <button
        key={topic.id}
        type="button"
        className={`topic-row topic-row--sub${on ? ' topic-row--on' : ''}`}
        aria-pressed={on}
        onClick={() => setTopics(toggleId(entry.topics, topic.id))}
      >
        <Tick state={on ? 'all' : 'none'} />
        {topic.number && <span className="topic-row__number">{topic.number}</span>}
        <span className="topic-row__name">{topic.name}</span>
        {topic.extended_only && (
          <span className="topic-row__extended" title="Extended only">
            E<span className="visually-hidden"> (Extended only)</span>
          </span>
        )}
      </button>
    )
  }

  return (
    <div className="topic-picker">
      {groups.length > 0 && (
        <>
          <div className="topic-picker__head">
            <span>
              {subject.code ? `${subject.code} ` : ''}
              {chaptered ? 'chapters' : 'topics'}
              {entry.paper === 'CORE' ? ' · Core' : entry.paper === 'EXTENDED' ? ' · Extended' : ''}
            </span>
            {anyExtended && <span>E = Extended only</span>}
          </div>
          <p className="form-note">
            {chaptered ? 'Tap a chapter to see its topics, then tick the ones you want.' : 'Tick the topics you want.'}
          </p>
          <div className="topic-picker__list">
            {groups.map((group) => {
              if (!group.chapter) return group.topics.map(topicButton)
              const state = chapterState(group.topics, entry.topics)
              const count = group.topics.filter((t) => entry.topics.includes(t.id)).length
              const open = openChapter === group.chapter
              return (
                <div key={group.chapter} className="topic-chapter">
                  <button
                    type="button"
                    className={`topic-row topic-row--chapter${count ? ' topic-row--on' : ''}`}
                    aria-expanded={open}
                    onClick={() => setOpenChapter(open ? null : group.chapter)}
                  >
                    {group.topics[0].number && (
                      <span className="topic-row__number">{group.topics[0].number.split('.')[0]}</span>
                    )}
                    <span className="topic-row__name">{group.chapter}</span>
                    <span className="topic-row__count">
                      {state === 'all' ? 'All' : count ? `${count} of ${group.topics.length}` : `${group.topics.length} ${group.topics.length === 1 ? 'topic' : 'topics'}`}
                    </span>
                    <ChevronDown size={16} strokeWidth={2} className="topic-row__chevron" aria-hidden="true" />
                  </button>
                  {open && (
                    <div className="topic-chapter__topics">
                      <button
                        type="button"
                        className={`topic-row topic-row--sub topic-row--all${state === 'all' ? ' topic-row--on' : ''}`}
                        aria-pressed={state === 'all' ? true : state === 'some' ? 'mixed' : false}
                        onClick={() => setTopics(toggleChapter(entry.topics, group.topics))}
                      >
                        <Tick state={state} />
                        <span className="topic-row__name">All of {group.chapter}</span>
                      </button>
                      {group.topics.map(topicButton)}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </>
      )}

      <div className="field field--full">
        <label htmlFor={inputId}>{groups.length ? 'Anything not on the list?' : 'Which topics?'}</label>
        {entry.custom.length > 0 && (
          <ul className="topic-custom" aria-label="Topics you typed">
            {entry.custom.map((topic) => (
              <li key={topic}>
                {topic}
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Remove ${topic}`}
                  onClick={() => onChange({ ...entry, custom: entry.custom.filter((t) => t !== topic) })}
                >
                  <X size={14} strokeWidth={2.5} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="topic-custom__add">
          <input
            id={inputId}
            value={typed}
            maxLength={120}
            placeholder="Type a topic"
            aria-describedby={errorId}
            disabled={entry.custom.length >= MAX_CUSTOM_TOPICS}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addTyped()
              }
            }}
          />
          <button type="button" className="button button--secondary" onClick={addTyped} disabled={!typed.trim()}>
            Add
          </button>
        </div>
      </div>
    </div>
  )
}
