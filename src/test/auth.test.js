import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as auth from '../lib/auth'
import { api, credentialsFor, isCrossOrigin } from '../lib/api'
import { err, mockFetch, ok } from './helpers'

// Phase 3: the refresh token lives in an HttpOnly cookie the page cannot read. Bodies carry only the access token.
const session = (n, extra = {}) => ({ accessToken: `at${n}`, tokenType: 'Bearer', expiresIn: 900, customer: { id: 'c1', name: 'Asha', email: 'a@b.co' }, ...extra })
const signIn = async (s = session(1)) => { mockFetch(ok(s)); await auth.login({ email: 'a@b.co', password: 'pw' }) }
const secretsIn = () => JSON.stringify({ ...localStorage })

beforeEach(() => { localStorage.clear(); auth.__resetForTests() })

describe('auth store (refresh cookie)', () => {
  it('login keeps the access token in memory only and stores nothing secret; it sends the CSRF header with credentials', async () => {
    const m = mockFetch(ok(session(1, { refreshToken: 'old-style-' + 'x'.repeat(30) }))) // an old-style body must not be persisted either
    await auth.login({ email: 'a@b.co', password: 'pw' })
    expect(auth.getState().status).toBe('authed')
    expect(auth.getToken()).toBe('at1')
    expect(localStorage.getItem(auth.HINT_KEY)).toBe('1') // non-secret "signed in" hint
    expect(secretsIn()).not.toContain('at1')
    expect(secretsIn()).not.toContain('old-style-')
    expect(localStorage.getItem(auth.LEGACY_RT_KEY)).toBeNull()
    expect(m.calls[0].headers['X-VG-Client']).toBe('web')
    expect(m.calls[0].credentials).toBe('same-origin')
  })

  it('refresh is single-flight: five concurrent callers cause ONE /auth/refresh (cookie only, empty body) and share the result', async () => {
    await signIn()
    const m = mockFetch(async () => { await new Promise((r) => setTimeout(r, 15)); return ok({ accessToken: 'at2', expiresIn: 900 }) })
    const out = await Promise.all([auth.refresh(), auth.refresh(), auth.refresh(), auth.refresh(), auth.refresh()])
    expect(out).toEqual(['at2', 'at2', 'at2', 'at2', 'at2'])
    const calls = m.calls.filter((c) => c.url.endsWith('/auth/refresh'))
    expect(calls).toHaveLength(1)
    expect(calls[0].body).toEqual({})
    expect(calls[0].headers['X-VG-Client']).toBe('web')
    expect(calls[0].headers.Authorization).toBeUndefined()
    expect(calls[0].credentials).toBe('same-origin')
    expect(auth.getToken()).toBe('at2')
  })

  it('a rejected refresh (expired / replayed cookie) ends the session, drops the hint and runs sign-out handlers', async () => {
    await signIn()
    const onOut = vi.fn()
    auth.onSignOut(onOut)
    mockFetch(err(401, 'INVALID_REFRESH_TOKEN', 'Your session has expired'))
    expect(await auth.refresh()).toBeNull()
    expect(auth.getState().status).toBe('guest')
    expect(localStorage.getItem(auth.HINT_KEY)).toBeNull()
    expect(auth.getToken()).toBeNull()
    expect(onOut).toHaveBeenCalledWith('expired')
  })

  it('a network failure during refresh keeps the session (no accidental logout)', async () => {
    await signIn()
    mockFetch(new TypeError('offline'))
    await expect(auth.refresh()).rejects.toMatchObject({ isNetwork: true })
    expect(localStorage.getItem(auth.HINT_KEY)).toBe('1')
    expect(auth.getState().status).toBe('authed')
  })

  it('an API call after the access token expired refreshes transparently once, then succeeds', async () => {
    await signIn(session(1, { expiresIn: 1 })) // already inside the 5 s safety margin
    expect(auth.getToken()).toBeNull()
    const m = mockFetch((u) => (String(u).endsWith('/auth/refresh') ? ok({ accessToken: 'at9', expiresIn: 900 }) : ok({ items: [] })))
    await api.get('/me/orders')
    expect(m.calls.map((c) => c.url.split('/api')[1])).toEqual(['/auth/refresh', '/me/orders'])
    expect(m.calls[1].headers.Authorization).toBe('Bearer at9')
    expect(m.calls[1].headers['X-VG-Client']).toBeUndefined() // only cookie calls carry the CSRF header
  })

  it('logout clears memory + hint immediately and asks the server to revoke the cookie (no token in the body)', async () => {
    await signIn()
    const m = mockFetch(ok({ ok: true }))
    await auth.logout()
    expect(auth.getState()).toMatchObject({ status: 'guest', customer: null })
    expect(localStorage.getItem(auth.HINT_KEY)).toBeNull()
    expect(m.calls[0].url).toMatch(/\/auth\/logout$/)
    expect(m.calls[0].body).toEqual({})
    expect(m.calls[0].headers['X-VG-Client']).toBe('web')
  })

  it('"sign out everywhere" sends { all: true } with the bearer token', async () => {
    await signIn()
    const m = mockFetch(ok({ ok: true }))
    await auth.logout({ all: true })
    expect(m.calls[0].body).toEqual({ all: true })
    expect(m.calls[0].headers.Authorization).toBe('Bearer at1')
  })

  it('logout still signs out locally when the server is unreachable', async () => {
    await signIn()
    mockFetch(new TypeError('offline'))
    await auth.logout()
    expect(auth.getState().status).toBe('guest')
    expect(localStorage.getItem(auth.HINT_KEY)).toBeNull()
  })

  it('init: no hint = guest without any network call; hint = refresh via cookie + profile; stale hint = guest', async () => {
    const m0 = mockFetch(ok({}))
    await auth.init()
    expect(auth.getState().status).toBe('guest')
    expect(m0.calls).toHaveLength(0) // guests never hit /auth/refresh (no 401 noise)

    auth.__resetForTests()
    localStorage.setItem(auth.HINT_KEY, '1')
    mockFetch((u) => (String(u).endsWith('/auth/refresh') ? ok({ accessToken: 'a', expiresIn: 900 }) : ok({ id: 'c1', name: 'Asha' })))
    await auth.init()
    expect(auth.getState()).toMatchObject({ status: 'authed', customer: { name: 'Asha' } })

    auth.__resetForTests()
    localStorage.setItem(auth.HINT_KEY, '1')
    mockFetch(err(401, 'INVALID_REFRESH_TOKEN', 'expired'))
    await auth.init()
    expect(auth.getState().status).toBe('guest')
    expect(localStorage.getItem(auth.HINT_KEY)).toBeNull()
  })

  it('boot deletes a phase-2 refresh token left in localStorage', async () => {
    localStorage.setItem('videm-rt', 'rt0-' + 'q'.repeat(30))
    vi.resetModules()
    await import('../lib/auth')
    expect(localStorage.getItem('videm-rt')).toBeNull()
  })
})

describe('credentials mode', () => {
  it('same-origin API: same-origin for every call; cross-origin API: include only for cookie calls', () => {
    expect(isCrossOrigin('/api', 'https://shop.example.com/')).toBe(false)
    expect(isCrossOrigin('https://shop.example.com/api', 'https://shop.example.com/cart')).toBe(false)
    expect(isCrossOrigin('https://api.example.com/api', 'https://shop.example.com/')).toBe(true)
    expect([credentialsFor(true, false), credentialsFor(false, false)]).toEqual(['same-origin', 'same-origin'])
    expect([credentialsFor(true, true), credentialsFor(false, true)]).toEqual(['include', 'omit'])
  })
})

describe('e-mail sign-up (6-digit code)', () => {
  it('start and resend carry no session; they only post the details / address with no bearer token', async () => {
    const m = mockFetch(ok({ ok: true, expiresInSeconds: 600, resendAfterSeconds: 60 }))
    const r = await auth.startRegistration({ name: 'Asha', email: 'a@b.co', phone: '9876501234', password: 'Teak-Wood-2024!' })
    expect(r.resendAfterSeconds).toBe(60)
    await auth.resendRegistrationCode('a@b.co')
    expect(m.calls.map((c) => c.url.split('/api')[1])).toEqual(['/auth/register', '/auth/register/resend'])
    expect(m.calls[1].body).toEqual({ email: 'a@b.co' })
    expect(m.calls.every((c) => c.headers.Authorization === undefined)).toBe(true)
    expect(auth.getState().status).not.toBe('authed')
  })

  it('verifying the code signs the tab in (access token in memory, cookie for the refresh token) and nothing secret is stored', async () => {
    const m = mockFetch(ok(session(7, { isNewAccount: true })))
    await auth.verifyRegistration({ email: 'a@b.co', code: '123456' })
    expect(m.calls[0].url.endsWith('/auth/register/verify')).toBe(true)
    expect(m.calls[0].body).toEqual({ email: 'a@b.co', code: '123456' })
    expect(m.calls[0].credentials).toBe('same-origin')
    expect(auth.getState().status).toBe('authed')
    expect(auth.getToken()).toBe('at7')
    expect(secretsIn()).not.toContain('at7')
    expect(secretsIn()).not.toContain('123456')
  })

  it('a wrong code stays signed out and surfaces the server error', async () => {
    mockFetch(err(400, 'OTP_INVALID', 'That code is not valid'))
    await expect(auth.verifyRegistration({ email: 'a@b.co', code: '000000' })).rejects.toMatchObject({ status: 400, code: 'OTP_INVALID' })
    expect(auth.getState().status).not.toBe('authed')
  })
})
