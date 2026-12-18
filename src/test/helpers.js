import { vi } from 'vitest'

/** Queue of canned fetch responses: each is { status, body, headers }, a function returning one, or an Error (network failure). The last one repeats. */
export function mockFetch(...responses) {
  const calls = []
  const queue = [...responses]
  const fn = vi.fn(async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || 'GET', headers: init.headers || {}, credentials: init.credentials, body: init.body ? JSON.parse(init.body) : undefined })
    const r = queue.length > 1 ? queue.shift() : queue[0]
    const resp = typeof r === 'function' ? await r(url, init) : r
    if (resp instanceof Error) throw resp
    const status = resp.status ?? 200
    return {
      ok: status >= 200 && status < 300,
      status,
      headers: { get: (k) => (resp.headers || {})[k.toLowerCase()] ?? null },
      text: async () => (resp.body === undefined ? '' : JSON.stringify(resp.body)),
    }
  })
  vi.stubGlobal('fetch', fn)
  return { fn, calls }
}
export const err = (status, code, message = 'm', details) => ({ status, body: { error: { code, message, ...(details ? { details } : {}) } } })
export const ok = (body, status = 200) => ({ status, body })
