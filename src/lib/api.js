// One small fetch wrapper for the whole storefront.
//  - base URL from VITE_API_URL (default "/api", proxied to the backend in `vite dev`)
//  - JSON in/out, every failure becomes an ApiError built from { error: { code, message, details } }
//  - timeout + caller AbortSignal (hooks abort on route change / unmount)
//  - 429 and transient failures are retried for safe GETs only (never for POST/PUT/PATCH/DELETE)
//  - bearer token + one transparent refresh-and-retry on 401 come from the auth hook (see auth.js)
//  - `cookie: true` marks the calls that set or read the HttpOnly refresh cookie (login, OTP verify, refresh, logout, password change):
//    they send `X-VG-Client: web` (CSRF guard) and credentials ('same-origin', or 'include' when VITE_API_URL is another origin)
export const BASE = String(import.meta.env?.VITE_API_URL || '/api').replace(/\/$/, '')

/** True when the API lives on another origin than the page (VITE_API_URL=https://api.example.com/api). */
export function isCrossOrigin(base = BASE, here = typeof location !== 'undefined' ? location.href : undefined) {
  if (!here || !/^https?:\/\//i.test(base)) return false
  try { return new URL(base).origin !== new URL(here).origin } catch { return false }
}
const CROSS = isCrossOrigin()
/** Same-origin: 'same-origin' everywhere (the cookie's Path=/api/auth keeps it off other calls). Cross-origin: only cookie calls carry credentials. */
export const credentialsFor = (cookie, cross = CROSS) => (cross ? (cookie ? 'include' : 'omit') : 'same-origin')
export const CLIENT_HEADER = { 'X-VG-Client': 'web' }

export class ApiError extends Error {
  constructor({ status = 0, code = 'NETWORK_ERROR', message = 'Something went wrong', details, retryAfter, kind = 'http' } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
    this.retryAfter = retryAfter
    this.kind = kind // 'http' | 'network' | 'timeout' | 'abort'
  }
  get isNetwork() { return this.kind === 'network' || this.kind === 'timeout' }
  get isAbort() { return this.kind === 'abort' }
  get isNotConfigured() { return this.status === 501 || this.code === 'NOT_CONFIGURED' }
  get isRateLimited() { return this.status === 429 }
}

/** Field errors from a VALIDATION_ERROR response: { "address.pincode": "Enter a valid ..." } (first message wins per path). */
export function fieldErrors(err) {
  const out = {}
  if (!(err instanceof ApiError) || !Array.isArray(err.details)) return out
  for (const d of err.details) {
    if (d && typeof d === 'object' && d.path !== undefined && !(d.path in out)) out[d.path] = d.message
  }
  return out
}

// auth hook, installed by auth.js: { getToken(): string|null, refresh(): Promise<string|null>, hasSession(): boolean }
let authHook = null
export const setAuthHook = (h) => { authHook = h }

const abortError = () => new ApiError({ kind: 'abort', code: 'ABORTED', message: 'Request cancelled' })

const sleep = (ms, signal) => new Promise((res, rej) => {
  if (signal?.aborted) return rej(abortError())
  const t = setTimeout(res, ms)
  signal?.addEventListener('abort', () => { clearTimeout(t); rej(abortError()) }, { once: true })
})

const buildUrl = (path, query) => {
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(query || {})) if (v !== undefined && v !== null && v !== '') qs.set(k, String(v))
  const s = qs.toString()
  return `${BASE}${path}${s ? `?${s}` : ''}`
}

const RETRYABLE = new Set([502, 503, 504])
const DEFAULTS = { timeout: 15000, retries: 2 }

async function once(method, url, { body, signal, timeout, token, extraHeaders, cookie }) {
  const ctl = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; ctl.abort() }, timeout)
  const onAbort = () => ctl.abort()
  if (signal) { if (signal.aborted) ctl.abort(); else signal.addEventListener('abort', onAbort, { once: true }) }
  try {
    const res = await fetch(url, {
      method,
      signal: ctl.signal,
      credentials: credentialsFor(cookie),
      headers: { Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? CLIENT_HEADER : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extraHeaders },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    let data = null
    if (res.status !== 204) {
      const text = await res.text()
      if (text) { try { data = JSON.parse(text) } catch { data = null } }
    }
    if (res.ok) return { data, status: res.status }
    const e = data && typeof data === 'object' ? data.error : null
    throw new ApiError({
      status: res.status,
      code: e?.code || (res.status === 429 ? 'RATE_LIMITED' : `HTTP_${res.status}`),
      message: e?.message || (res.status === 429 ? 'Too many requests, please try again shortly' : 'The server could not complete this request'),
      details: e?.details,
      retryAfter: Number(res.headers.get('retry-after')) || (typeof e?.details?.retryAfterSeconds === 'number' ? e.details.retryAfterSeconds : undefined),
    })
  } catch (err) {
    if (err instanceof ApiError) throw err
    if (signal?.aborted) throw abortError()
    if (timedOut) throw new ApiError({ kind: 'timeout', code: 'TIMEOUT', message: 'The server took too long to respond' })
    throw new ApiError({ kind: 'network', code: 'NETWORK_ERROR', message: 'Could not reach the server. Check your connection and try again.' })
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

/**
 * request('GET', '/products', { query, signal, auth: 'auto'|'none', timeout, retries, headers, cookie })
 * auth 'auto' (default): attach the access token when signed in, refresh once on 401.
 */
export async function request(method, path, opts = {}) {
  const { query, body, signal, auth = 'auto', timeout = DEFAULTS.timeout, retries = method === 'GET' ? DEFAULTS.retries : 0, headers, cookie = false } = opts
  const url = buildUrl(path, query)
  const useAuth = auth !== 'none' && authHook
  let refreshed = false
  let attempt = 0
  let sentToken = null
  for (;;) {
    sentToken = null
    try {
      let token = null
      if (useAuth) {
        token = authHook.getToken()
        // expired / not loaded yet: renew first (a network failure here is a network failure of this request, not a silent guest call)
        if (!token && authHook.hasSession()) token = await authHook.refresh()
      }
      sentToken = token
      return (await once(method, url, { body, signal, timeout, token, extraHeaders: headers, cookie })).data
    } catch (err) {
      if (!(err instanceof ApiError) || err.isAbort) throw err
      // a rejected bearer token never executed the request, so one refresh + replay is safe for every method
      if (err.status === 401 && sentToken && !refreshed && authHook.hasSession()) {
        refreshed = true
        const fresh = await authHook.refresh().catch(() => null)
        if (fresh) continue
        throw err
      }
      const retryable = method === 'GET' && attempt < retries && (err.isNetwork || RETRYABLE.has(err.status) || err.status === 429)
      if (!retryable) throw err
      const wait = err.status === 429 ? Math.min((err.retryAfter || 1) * 1000, 3000) : 300 * 2 ** attempt
      attempt += 1
      await sleep(wait, signal)
    }
  }
}

export const api = {
  get: (path, opts) => request('GET', path, opts),
  post: (path, body, opts) => request('POST', path, { ...opts, body: body ?? {} }),
  put: (path, body, opts) => request('PUT', path, { ...opts, body: body ?? {} }),
  patch: (path, body, opts) => request('PATCH', path, { ...opts, body: body ?? {} }),
  del: (path, opts) => request('DELETE', path, opts),
}
