import { beforeEach, describe, expect, it } from 'vitest'
import { inr, off, signed } from '../lib/money'
import { safeNext } from '../components/AuthLayout'
import { cleanPhone, mapServerErrors, passwordChecks, passwordOk, validateCheckout } from '../lib/forms'
import { buildOrderBody } from '../lib/orders'
import { __queue, analyticsEnabled, flush, safeTerm, setAnalyticsOptOut, track, visitorId } from '../lib/analytics'
import { mockFetch, ok } from './helpers'

describe('money', () => {
  it('formats rupees with Indian grouping and handles gaps', () => {
    expect(inr(38900)).toBe('₹38,900')
    expect(inr(1234567)).toBe('₹12,34,567')
    expect(inr(0)).toBe('₹0')
    expect(inr(null)).toBe('—')
    expect(inr(-800)).toBe('−₹800')
    expect(inr(1499.6)).toBe('₹1,500')
  })
  it('percent off and signed deltas', () => {
    expect(off(38900, 52900)).toBe(26)
    expect(off(100, 100)).toBe(0)
    expect(off(120, 100)).toBe(0)
    expect(signed(0)).toBe('Included')
    expect(signed(1200)).toBe('+₹1,200')
    expect(signed(-800)).toBe('−₹800')
  })
})

describe('post-auth destination', () => {
  it('returns to home when no protected destination was requested', () => {
    expect(safeNext(undefined)).toBe('/')
    expect(safeNext('/login')).toBe('/')
  })
  it('preserves a safe in-app destination', () => {
    expect(safeNext('/account/orders')).toBe('/account/orders')
    expect(safeNext('/checkout')).toBe('/checkout')
  })
})

describe('forms', () => {
  it('normalises Indian phone numbers like the API', () => {
    expect(cleanPhone('+91 98765 43210')).toBe('9876543210')
    expect(cleanPhone('09876543210')).toBe('9876543210')
  })
  it('checkout validation messages', () => {
    const e = validateCheckout({ name: 'A', phone: '123', email: 'x', line1: 'ab', city: '', state: '', pincode: '12' })
    expect(Object.keys(e).sort()).toEqual(['city', 'email', 'line1', 'name', 'phone', 'pincode', 'state'])
    expect(validateCheckout({ name: 'Asha Rao', phone: '98765 43210', email: '', line1: '12 Main Road', city: 'Hyderabad', state: 'Telangana', pincode: '500034' })).toEqual({})
  })
  it('password rules mirror the API policy', () => {
    expect(passwordOk('short1')).toBe(false)
    expect(passwordOk('aaaaaaaaaaaa')).toBe(false) // one kind
    expect(passwordOk('correct horse 42')).toBe(true)
    expect(passwordChecks('asha.rao@example.com1', { email: 'asha.rao@example.com' }).find((c) => c.id === 'own').ok).toBe(false)
  })
  it('maps API field paths onto control ids', () => {
    expect(mapServerErrors({ 'address.pincode': 'bad', 'customer.name': 'short', newPassword: 'weak' }, { newPassword: 'pw' })).toEqual({ pincode: 'bad', name: 'short', pw: 'weak' })
  })
})

describe('order payload', () => {
  beforeEach(() => { localStorage.clear(); setAnalyticsOptOut(false) })
  it('carries identity, address and cart lines but never a price, total or discount', () => {
    const body = buildOrderBody({
      items: [{ type: 'product', productId: '11111111-1111-4111-8111-111111111111', qty: 1, price: 999, hint: { name: 'x', price: 1 } }],
      code: 'VIDEM10', contact: { name: ' Asha Rao ', phone: '+91 98765 43210', email: '' },
      address: { line1: '12 Main Road', line2: '', landmark: '', city: 'Hyderabad', state: 'Telangana', pincode: '500034' }, zone: 'in', notes: ' lift ',
    })
    expect(body.customer).toEqual({ name: 'Asha Rao', phone: '9876543210' })
    expect(body.address).toEqual({ line1: '12 Main Road', city: 'Hyderabad', state: 'Telangana', pincode: '500034' })
    expect(body.couponCode).toBe('VIDEM10')
    expect(body.visitorId).toMatch(/^[A-Za-z0-9_-]{8,64}$/)
    expect(JSON.stringify(body)).not.toMatch(/price|total|discount|shipping|hint/i)
  })
  it('sends an optional delivery pin with the address', () => {
    const location = { latitude: 17.385, longitude: 78.4867 }
    const body = buildOrderBody({
      items: [{ type: 'product', productId: '11111111-1111-4111-8111-111111111111', qty: 1 }],
      contact: { name: 'Asha Rao', phone: '9876543210' },
      address: { line1: '12 Main Road', city: 'Hyderabad', state: 'Telangana', pincode: '500034', location },
    })
    expect(body.address.location).toEqual(location)
  })
})

describe('analytics', () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); setAnalyticsOptOut(false); __queue().length = 0 })
  it('creates one persistent anonymous visitor id', () => {
    const a = visitorId()
    expect(a).toMatch(/^[A-Za-z0-9_-]{8,64}$/)
    expect(visitorId()).toBe(a)
    expect(localStorage.getItem('videm-vid')).toBe(a)
  })
  it('batches events, strips the query string from paths and drops PII-looking props', async () => {
    const m = mockFetch(ok({ accepted: 2 }, 202))
    track('search', { props: { term: 'sofa', phone: '9876543210', email: 'a@b.co', results: 4 }, path: '/shop?q=9876543210'.split('?')[0] })
    track('product_view', { productSlug: 'aria-3-seater-sofa' })
    track('not_an_event')
    flush()
    await Promise.resolve()
    const body = m.calls[0].body
    expect(m.calls[0].url).toMatch(/\/analytics\/events$/)
    expect(body.events).toHaveLength(2)
    expect(body.events[0].props).toEqual({ term: 'sofa', results: 4 })
    expect(body.events.every((e) => !e.path.includes('?'))).toBe(true)
    expect(JSON.stringify(body)).not.toMatch(/9876543210|a@b\.co/)
  })
  it('sends nothing when the visitor opted out or the browser says Do Not Track', () => {
    const m = mockFetch(ok({}, 202))
    setAnalyticsOptOut(true)
    expect(analyticsEnabled()).toBe(false)
    track('page_view')
    flush()
    expect(m.calls).toHaveLength(0)
    expect(visitorId()).toBeNull()
    setAnalyticsOptOut(false)
    Object.defineProperty(navigator, 'doNotTrack', { value: '1', configurable: true })
    expect(analyticsEnabled()).toBe(false)
    track('page_view')
    flush()
    expect(m.calls).toHaveLength(0)
    delete navigator.doNotTrack
  })
  it('search terms that could be a phone number or e-mail are not sent', () => {
    expect(safeTerm('Sofa')).toBe('sofa')
    expect(safeTerm('98765 43210')).toBeUndefined()
    expect(safeTerm('a@b.co')).toBeUndefined()
  })
})
