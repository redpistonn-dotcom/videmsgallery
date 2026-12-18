// Customer session store (framework-free, so it is unit-testable and shared by every tab).
//
// Token handling (PHASE3_PLAN I)
//  - access token (15 min JWT): memory only, never persisted, never in a URL or a log.
//  - refresh token: an HttpOnly cookie (`vg_rt`, SameSite=Strict, Path=/api/auth) that the API sets on login / OTP verify / refresh /
//    password change. Page scripts never see it, so an XSS bug cannot steal a 7-day login. Calls that set or use it go out with
//    `X-VG-Client: web` (the server's CSRF guard) and with credentials (see `cookie: true` in api.js).
//  - `videm-signed-in` = "1" in localStorage is a NON-secret hint that this browser holds a session cookie. It grants nothing; it only
//    lets guests skip a pointless refresh call on boot and tells other tabs about sign-in / sign-out (storage event).
//  - the phase-2 refresh token in localStorage (`videm-rt`) is deleted on boot and never written again.
//  - one refresh at a time: in-tab by a shared promise, across tabs by the Web Locks API (the cookie jar is shared, so serialised
//    refreshes always present the newest cookie and the server never sees a replay).
import { api, ApiError, request, setAuthHook } from './api'

export const HINT_KEY = 'videm-signed-in'
export const LEGACY_RT_KEY = 'videm-rt'
const LOCK = 'videm-auth-refresh'

const store = {
  get: (k) => { try { return localStorage.getItem(k) } catch { return null } },
  set: (k, v) => { try { localStorage.setItem(k, v) } catch { /* storage blocked: the hint lives in memory until reload */ } },
  del: (k) => { try { localStorage.removeItem(k) } catch { /* ignore */ } },
}

store.del(LEGACY_RT_KEY) // old tokens out of page-readable storage, once per page load

let state = { status: 'loading', customer: null, offline: false } // loading | authed | guest
let accessToken = null
let expiresAt = 0
let memHint = false // fallback when storage is blocked
const listeners = new Set()
const signOutHandlers = new Set()

const emit = () => listeners.forEach((l) => l())
const set = (patch) => { state = { ...state, ...patch }; emit() }

const hinted = () => memHint || store.get(HINT_KEY) === '1'
const setHint = () => { memHint = true; store.set(HINT_KEY, '1') }
const dropHint = () => { memHint = false; store.del(HINT_KEY) }

export const getState = () => state
export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn) }
/** Called after the session ends (logout or expiry) so other stores can clear sensitive local data. */
export const onSignOut = (fn) => { signOutHandlers.add(fn); return () => signOutHandlers.delete(fn) }

export const getToken = () => (accessToken && Date.now() < expiresAt - 5000 ? accessToken : null)
/** True when a refresh could succeed: an access token in memory or the signed-in hint (the cookie itself is invisible to us). */
export const hasSession = () => !!accessToken || hinted()

function setTokens(r) {
  accessToken = r.accessToken
  expiresAt = Date.now() + (Number(r.expiresIn) || 900) * 1000
  setHint() // any refreshToken still present in an old-style body is ignored on purpose: it is never stored
}

function endSession(reason) {
  accessToken = null
  expiresAt = 0
  dropHint()
  set({ status: 'guest', customer: null, offline: false, endedBy: reason })
  signOutHandlers.forEach((h) => { try { h(reason) } catch { /* a handler must never block logout */ } })
}

let inflight = null
/** Exchanges the refresh cookie for a new access token (the server rotates the cookie). Resolves to the token, or null when the session is over. Throws only on network trouble. */
export function refresh() {
  if (inflight) return inflight
  const run = async () => {
    try {
      const r = await request('POST', '/auth/refresh', { body: {}, auth: 'none', cookie: true, timeout: 15000 })
      setTokens(r)
      return r.accessToken
    } catch (e) {
      if (e instanceof ApiError && !e.isNetwork && (e.status === 401 || e.status === 403)) { endSession('expired'); return null }
      throw e
    }
  }
  const locks = typeof navigator !== 'undefined' ? navigator.locks : null
  inflight = (locks ? locks.request(LOCK, run) : run()).finally(() => { inflight = null })
  return inflight
}

setAuthHook({ getToken, refresh, hasSession })

/** Applies a login-style response { accessToken, expiresIn, customer } (the refresh token arrived as a cookie). */
export function applySession(res) {
  setTokens(res)
  set({ status: 'authed', customer: res.customer || state.customer, offline: false, endedBy: undefined })
  return res.customer
}

let initing = null
/** Boot: when this browser says it is signed in, turn the cookie into a session and load the profile. */
export function init() {
  if (initing) return initing
  initing = (async () => {
    if (!hinted()) { set({ status: 'guest' }); return }
    try {
      const token = await refresh()
      if (!token) { set({ status: 'guest' }); return }
      const me = await api.get('/me')
      set({ status: 'authed', customer: me, offline: false })
    } catch (e) {
      // API unreachable: stay signed-out visually but keep the hint so the next call can retry
      set({ status: state.status === 'authed' ? 'authed' : 'guest', offline: e instanceof ApiError && e.isNetwork })
    }
  })().finally(() => { initing = null })
  return initing
}

export async function login({ email, password }) {
  const res = await api.post('/auth/login', { email, password }, { auth: 'none', cookie: true })
  return applySession(res)
}

export async function loginWithGoogle({ credential, phone, whatsappOptIn }) {
  const res = await api.post('/auth/google', {
    credential,
    ...(phone ? { phone } : {}),
    ...(whatsappOptIn !== undefined ? { whatsappOptIn } : {}),
  }, { auth: 'none', cookie: true })
  if (!res.needsPhone) applySession(res)
  return res
}

// Sign-up is two calls: details -> the server e-mails a 6-digit code (always 202, it never says whether the e-mail is taken);
// e-mail + code -> the account exists and this tab is signed in (the refresh token arrives as a cookie, like /login).
export const startRegistration = (body) => api.post('/auth/register', body, { auth: 'none' })
export const resendRegistrationCode = (email) => api.post('/auth/register/resend', { email }, { auth: 'none' })
export async function verifyRegistration({ email, code }) {
  const res = await api.post('/auth/register/verify', { email, code }, { auth: 'none', cookie: true })
  applySession(res)
  return res
}

export async function logout({ all = false } = {}) {
  const had = hasSession()
  // "everywhere" needs a valid access token; renew it first if it ran out (best effort)
  const token = all ? getToken() || (had ? await refresh().catch(() => null) : null) : getToken()
  // end locally first: the UI must never wait on the network to sign someone out
  endSession('logout')
  if (!had) return
  try {
    await request('POST', '/auth/logout', { body: all ? { all: true } : {}, auth: 'none', cookie: true, timeout: 8000, ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}) })
  } catch { /* best effort: the server clears the cookie; locally the session is gone either way */ }
}

export const setCustomer = (customer) => set({ customer })

// Other tabs: the hint removed = signed out there; the hint appearing = signed in there.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== HINT_KEY && e.key !== null) return // null: storage cleared
    const on = store.get(HINT_KEY) === '1'
    if (!on && state.status === 'authed') endSession('other-tab')
    else if (on && state.status === 'guest') { initing = null; init() }
  })
}

/** test helper */
export function __resetForTests() {
  state = { status: 'loading', customer: null, offline: false }
  accessToken = null; expiresAt = 0; memHint = false; inflight = null; initing = null
}
