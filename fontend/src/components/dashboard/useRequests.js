import { useEffect, useState } from 'react'
import { sessionChangeRequestsApi } from '../../lib/api'

/** The requests for `params`; null while loading. `reload` refetches. */
export function useRequests(params, reload) {
  const [state, setState] = useState({ requests: null, failed: false })
  const query = JSON.stringify(params)

  useEffect(() => {
    let cancelled = false
    sessionChangeRequestsApi
      .list(JSON.parse(query))
      .then((requests) => {
        if (!cancelled) setState({ requests, failed: false })
      })
      .catch(() => {
        if (!cancelled) setState({ requests: null, failed: true })
      })
    return () => {
      cancelled = true
    }
  }, [query, reload])

  return state
}
