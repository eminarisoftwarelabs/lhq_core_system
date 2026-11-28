import { afterEach, describe, expect, it, vi } from 'vitest'
import { changeRequestsApi, sessionChangeRequestsApi } from './api'

const mockFetch = vi.fn()
vi.mock('./apiClient', async (original) => ({ ...(await original()), apiFetch: (...a) => mockFetch(...a) }))

afterEach(() => vi.clearAllMocks())

describe('approving a request', () => {
  it('sends the note when filled, trimmed', () => {
    sessionChangeRequestsApi.approve(5, false, '  Thanks  ')
    changeRequestsApi.approve(7, 'Welcome')
    expect(mockFetch.mock.calls).toEqual([
      ['/session-change-requests/5/approve/', { method: 'POST', body: { allow_clash: false, note: 'Thanks' } }],
      ['/change-requests/7/approve/', { method: 'POST', body: { note: 'Welcome' } }],
    ])
  })

  it('leaves it out when empty or blank', () => {
    sessionChangeRequestsApi.approve(5, true, '   ')
    changeRequestsApi.approve(7)
    expect(mockFetch.mock.calls).toEqual([
      ['/session-change-requests/5/approve/', { method: 'POST', body: { allow_clash: true } }],
      ['/change-requests/7/approve/', { method: 'POST' }],
    ])
  })
})
