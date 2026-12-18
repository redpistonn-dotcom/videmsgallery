import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, api, fieldErrors, setAuthHook } from '../lib/api'
import { err, mockFetch, ok } from './helpers'

afterEach(() => { vi.useRealTimers(); setAuthHook(null) })

describe('api client: errors', () => {
  it('turns { error: { code, message, details } } into an ApiError', async () => {
    mockFetch(err(400, 'VALIDATION_ERROR', 'Invalid request body', [{ path: 'address.pincode', message: 'Enter a valid 6-digit pincode' }, { path: 'address.pincode', message: 'second' }, { path: 'customer.phone', message: 'bad phone' }]))
    const e = await api.post('/orders', {}).catch((x) => x)
    expect(e).toBeInstanceOf(ApiError)
    expect([e.status, e.code, e.message]).toEqual([400, 'VALIDATION_ERROR', 'Invalid request body'])
    expect(fieldErrors(e)).toEqual({ 'address.pincode': 'Enter a valid 6-digit pincode', 'customer.phone': 'bad phone' }) // first message wins per path
  })

  it('flags 501 NOT_CONFIGURED and 429 rate limiting', async () => {
    mockFetch(err(501, 'NOT_CONFIGURED', 'WhatsApp (Twilio) is not configured on this server'))
    expect((await api.post('/auth/otp/request', { phone: '9876543210' }).catch((x) => x)).isNotConfigured).toBe(true)
    mockFetch({ status: 429, body: { error: { code: 'RATE_LIMITED', message: 'slow down' } }, headers: { 'retry-after': '30' } })
    const e = await api.post('/orders', {}).catch((x) => x)
    expect([e.isRateLimited, e.retryAfter]).toEqual([true, 30])
  })

  it('maps network failure and non-JSON bodies to friendly errors', async () => {
    mockFetch(new TypeError('Failed to fetch'))
    const e = await api.post('/x', {}).catch((x) => x)
    expect([e.isNetwork, e.code]).toEqual([true, 'NETWORK_ERROR'])
    mockFetch({ status: 502, body: undefined })
    const e2 = await api.post('/x', {}).catch((x) => x)
    expect(e2.status).toBe(502)
    expect(e2.message).toMatch(/could not complete/)
  })
})

describe('api client: retry rules', () => {
  it('retries safe GETs on 503 and on network errors, then succeeds', async () => {
    const m = mockFetch(err(503, 'X'), new TypeError('offline'), ok({ items: [1] }))
    const data = await api.get('/categories', { retries: 2 })
    expect(data).toEqual({ items: [1] })
    expect(m.calls).toHaveLength(3)
  })

  it('honours Retry-After on 429 for GET (bounded)', async () => {
    const m = mockFetch({ status: 429, body: { error: { code: 'RATE_LIMITED', message: 'x' } }, headers: { 'retry-after': '0' } }, ok({ ok: 1 }))
    expect(await api.get('/products')).toEqual({ ok: 1 })
    expect(m.calls).toHaveLength(2)
  })

  it('never retries POST/PUT/PATCH/DELETE (an order must not be placed twice)', async () => {
    for (const verb of ['post', 'put', 'patch']) {
      const m = mockFetch(err(503, 'X'), ok({}))
      await api[verb]('/orders', {}).catch(() => {})
      expect(m.calls).toHaveLength(1)
    }
    const m = mockFetch(err(503, 'X'), ok({}))
    await api.del('/me/wishlist/x').catch(() => {})
    expect(m.calls).toHaveLength(1)
  })

  it('does not retry 4xx on GET', async () => {
    const m = mockFetch(err(404, 'NOT_FOUND', 'Product not found'), ok({}))
    const e = await api.get('/products/nope').catch((x) => x)
    expect(e.status).toBe(404)
    expect(m.calls).toHaveLength(1)
  })

  it('stops after the retry budget', async () => {
    const m = mockFetch(err(503, 'X'))
    const e = await api.get('/categories', { retries: 1 }).catch((x) => x)
    expect(e.status).toBe(503)
    expect(m.calls).toHaveLength(2)
  })
})

describe('api client: abort + timeout', () => {
  const hang = async (_u, init) => new Promise((_res, rej) => init.signal.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))))

  it('aborting the signal rejects with an abort error', async () => {
    mockFetch(hang)
    const ctl = new AbortController()
    const p = api.get('/products', { signal: ctl.signal }).catch((x) => x)
    ctl.abort()
    expect((await p).isAbort).toBe(true)
  })

  it('times out slow requests', async () => {
    mockFetch(hang)
    const e = await api.post('/orders', {}, { timeout: 20 }).catch((x) => x)
    expect([e.kind, e.code]).toEqual(['timeout', 'TIMEOUT'])
  })
})

describe('api client: bearer + refresh', () => {
  it('sends the access token and replays ONCE after a 401, with the refreshed token', async () => {
    let token = 'old'
    const refresh = vi.fn(async () => { token = 'new'; return token })
    setAuthHook({ getToken: () => token, refresh, hasSession: () => true })
    const m = mockFetch(err(401, 'TOKEN_EXPIRED', 'Access token expired'), ok({ id: 1 }))
    expect(await api.get('/me')).toEqual({ id: 1 })
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(m.calls.map((c) => c.headers.Authorization)).toEqual(['Bearer old', 'Bearer new'])
  })

  it('gives up after one refresh (no loop) and when the refresh fails', async () => {
    setAuthHook({ getToken: () => 't', refresh: async () => 't2', hasSession: () => true })
    const m = mockFetch(err(401, 'INVALID_TOKEN'))
    const e = await api.get('/me').catch((x) => x)
    expect(e.status).toBe(401)
    expect(m.calls).toHaveLength(2)
    setAuthHook({ getToken: () => 't', refresh: async () => null, hasSession: () => false })
    const m2 = mockFetch(err(401, 'INVALID_TOKEN'))
    await api.get('/me').catch(() => {})
    expect(m2.calls).toHaveLength(1)
  })

  it('refreshes before sending when the token is gone from memory but a session exists (page reload)', async () => {
    let tok = null
    const refresh = vi.fn(async () => { tok = 'fresh'; return tok })
    setAuthHook({ getToken: () => tok, refresh, hasSession: () => true })
    const m = mockFetch(ok({ ok: 1 }))
    await api.get('/me')
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(m.calls[0].headers.Authorization).toBe('Bearer fresh')
  })

  it('auth: "none" never attaches a token', async () => {
    setAuthHook({ getToken: () => 'secret-token', refresh: async () => null, hasSession: () => true })
    const m = mockFetch(ok({}))
    await api.post('/auth/login', {}, { auth: 'none' })
    expect(m.calls[0].headers.Authorization).toBeUndefined()
  })
})
