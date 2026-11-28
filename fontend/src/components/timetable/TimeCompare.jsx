import { ArrowRight } from 'lucide-react'
import { dayAndTime } from '../../lib/sessions'

/**
 * A request's session time next to the time asked for. Once a request is
 * decided the session may already have moved, so the page passes its own
 * label for the left side.
 */
export function TimeCompare({ request, nowLabel = 'Now' }) {
  const current = dayAndTime(request.current.date, request.current.start_time, request.current.end_time)
  const requested =
    request.kind === 'MOVE' ? dayAndTime(request.new_date, request.new_start_time, request.new_end_time) : 'Cancelled'
  return (
    <div className="time-compare">
      <div className="time-compare__side">
        <span className="time-compare__label">{nowLabel}</span>
        <span>{current}</span>
      </div>
      <ArrowRight className="time-compare__arrow" size={18} strokeWidth={1.75} aria-hidden="true" />
      <div className="time-compare__side">
        <span className="time-compare__label">Requested</span>
        <span>{requested}</span>
      </div>
    </div>
  )
}
