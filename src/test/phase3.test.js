import { describe, expect, it } from 'vitest'
import { homeContent, indianNumber, siteLink, storeInfo } from '../lib/store'
import { firstImg, imgList, imgProps, toImg } from '../lib/images'
import { fmtAvg, getProductReviews, reviewError, summarize, toReview, validateReview } from '../lib/reviews'
import { NEWSLETTER_OK, emailProblem, newsletterError, subscribe } from '../lib/newsletter'
import { canPay, invoiceReady, paymentResult, startPayment } from '../lib/orders'
import { invoiceProblem, invoiceRows, money2, taxColumns } from '../lib/invoice'
import { ApiError } from '../lib/api'
import { err, mockFetch, ok } from './helpers'

describe('store info (settings.store)', () => {
  it('prints only well-formed fields and hides the rest', () => {
    const i = storeInfo({ store: {
      name: "Videm's Gallery", phone: '+91 98765 43210', whatsapp: '09876543210', email: 'hello@videms.in',
      address: { line1: '12 Road No. 36', line2: '', city: 'Hyderabad', state: 'Telangana', pincode: '500033' },
      hours: 'Mon-Sat 10:00-20:00\nSun 11:00-18:00', mapUrl: 'https://maps.app.goo.gl/abc',
      social: { instagram: 'https://instagram.com/videms', facebook: 'javascript:alert(1)', youtube: 'http://youtube.com/x' },
    } })
    expect(i.phone).toEqual({ href: 'tel:+919876543210', label: '+91 98765 43210' })
    expect(i.whatsapp.href).toBe('https://wa.me/919876543210')
    expect(i.email.href).toBe('mailto:hello@videms.in')
    expect(i.address).toEqual(['12 Road No. 36', 'Hyderabad, Telangana 500033'])
    expect(i.hours).toEqual(['Mon-Sat 10:00-20:00', 'Sun 11:00-18:00'])
    expect(i.social.map((s) => s.key)).toEqual(['instagram']) // javascript: and http: links are dropped
    expect(i.hasContact).toBe(true)
  })

  it('an empty store has nothing to show (no placeholder contact details)', () => {
    const i = storeInfo({ store: { address: { state: 'Telangana' } } })
    expect([i.address, i.hours, i.phone, i.email, i.mapUrl, i.social, i.hasContact]).toEqual([[], [], null, null, null, [], false])
    expect(storeInfo(undefined).hasContact).toBe(false)
    expect([indianNumber('12345'), indianNumber('0987654321')]).toEqual([null, null])
  })
})

describe('home content (settings.home)', () => {
  it('announcement with a safe link, chips and trust points', () => {
    const h = homeContent({ home: { announcement: { text: ' Festive offers ', href: '/shop?sale=1' }, offerChips: [{ code: 'diwali10', title: '10% off', note: null }, { code: 'bad code', title: 'x' }], trust: ['Free assembly', '', 'x'.repeat(60)] } })
    expect(h.announcement).toEqual({ text: 'Festive offers', link: { to: '/shop?sale=1' } })
    expect(h.offerChips).toEqual([{ code: 'DIWALI10', title: '10% off', note: '' }])
    expect(h.trust).toEqual(['Free assembly', 'x'.repeat(40)])
  })
  it('nothing configured = nothing shown; unsafe links are dropped', () => {
    expect(homeContent({})).toEqual({ announcement: null, offerChips: [], trust: [] })
    expect(homeContent({ home: { announcement: { text: 'Hi', active: false } } }).announcement).toBeNull()
    expect([siteLink('//evil.com'), siteLink('javascript:alert(1)'), siteLink('https://x.com/a')]).toEqual([null, null, { href: 'https://x.com/a' }])
  })
})

describe('images (media with variants)', () => {
  const p = {
    image: '/uploads/a-1600.webp',
    images: ['/uploads/a-1600.webp', '/uploads/b.jpg'],
    media: [{ url: '/uploads/a-1600.webp', alt: 'Sofa, front', width: 1600, height: 1200, srcset: '/uploads/a-480.webp 480w, /uploads/a-1600.webp 1600w' }],
  }
  it('prefers the media object (srcset, size) and keeps plain images as extra photos', () => {
    expect(imgList(p).map((i) => i.url)).toEqual(['/uploads/a-1600.webp', '/uploads/b.jpg'])
    expect(firstImg(p)).toMatchObject({ alt: 'Sofa, front', width: 1600, height: 1200 })
    expect(firstImg({ images: ['/uploads/b.jpg'] })).toEqual({ url: '/uploads/b.jpg' })
  })
  it('img attributes: lazy by default, eager + high priority for the main image, srcset only when valid', () => {
    expect(imgProps(firstImg(p), { sizes: '50vw' })).toMatchObject({ loading: 'lazy', srcSet: expect.stringContaining('480w'), sizes: '50vw', width: 1600, height: 1200 })
    expect(imgProps(firstImg(p), { priority: true })).toMatchObject({ loading: 'eager', fetchPriority: 'high' })
    expect(toImg({ url: '/x.jpg', srcset: 'javascript:alert(1) 480w' })).toEqual({ url: '/x.jpg' })
    expect([toImg('javascript:alert(1)'), toImg('//evil.com/a.jpg'), toImg({ url: 'data:image/png;base64,AA' })]).toEqual([null, null, null])
  })
})

describe('reviews', () => {
  it('summary: histogram rows 5 -> 1 with percentages; no average without reviews', () => {
    const s = summarize({ average: 4.25, count: 4, histogram: { 5: 2, 4: 1, 3: 1 } })
    expect(s.average).toBe(4.3)
    expect(s.rows.map((r) => [r.star, r.count, r.pct])).toEqual([[5, 2, 50], [4, 1, 25], [3, 1, 25], [2, 0, 0], [1, 0, 0]])
    expect(summarize({ average: 0, count: 0, histogram: {} }).average).toBeNull()
    expect([fmtAvg(4.25), fmtAvg(0), fmtAvg(null)]).toEqual(['4.3', null, null])
  })
  it('drops malformed reviews instead of showing them half-empty', () => {
    expect(toReview({ id: 1, rating: 6, body: 'x' })).toBeNull()
    expect(toReview({ id: 1, rating: 5, body: ' ' })).toBeNull()
    expect(toReview({ id: 1, rating: 5, body: 'Lovely', author: '', reply: { body: '' } })).toMatchObject({ author: 'Verified buyer', reply: null, verified: true })
  })
  it('validation mirrors the API (rating 1-5, title <= 80, body 10-2000)', () => {
    expect(Object.keys(validateReview({ rating: 0, title: 'x'.repeat(81), body: 'short' }))).toEqual(['rating', 'title', 'body'])
    expect(validateReview({ rating: 4, title: '', body: 'Solid and comfortable.' })).toEqual({})
  })
  it('server answers become plain messages', () => {
    expect(reviewError(new ApiError({ status: 403, code: 'NOT_ELIGIBLE' })).message).toMatch(/delivered/)
    expect(reviewError(new ApiError({ status: 409, code: 'ALREADY_REVIEWED' })).message).toMatch(/already reviewed/)
    expect(reviewError(new ApiError({ status: 400, code: 'VALIDATION_ERROR', details: [{ path: 'body', message: 'At least 10 characters' }] }))).toEqual({ field: 'body', message: 'At least 10 characters' })
  })
  it('GET /products/:slug/reviews passes page, limit and sort', async () => {
    const m = mockFetch(ok({ summary: { average: 5, count: 1, histogram: { 5: 1 } }, items: [{ id: 'r1', rating: 5, body: 'Beautiful finish', author: 'Asha K.', verified: true }], total: 1, page: 2, limit: 5 }))
    const r = await getProductReviews('aria-sofa', { page: 2, limit: 5, sort: 'highest' })
    expect(m.calls[0].url).toMatch(/\/products\/aria-sofa\/reviews\?page=2&limit=5&sort=highest$/)
    expect([r.total, r.items.length, r.summary.count]).toEqual([1, 1, 1])
  })
})

describe('newsletter', () => {
  it('sends a lower-cased address with its source and shows one message for every outcome', async () => {
    const m = mockFetch(ok({ ok: true }, 202))
    await subscribe(' Asha@Example.COM ', 'footer')
    expect(m.calls[0].body).toEqual({ email: 'asha@example.com', source: 'footer' })
    expect(NEWSLETTER_OK).toMatch(/on the list/)
    expect(emailProblem('')).toMatch(/Enter your email/)
    expect(emailProblem('nope')).toMatch(/valid email/)
    expect(newsletterError(new ApiError({ status: 501, code: 'NOT_CONFIGURED' }))).toMatch(/right now/)
  })
})

describe('payments', () => {
  it('reads ?payment= strictly', () => {
    expect([paymentResult('?payment=success'), paymentResult('?payment=failed'), paymentResult('?payment=pending'), paymentResult('?payment=paid'), paymentResult('')]).toEqual(['success', 'failed', 'pending', null, null])
  })
  it('only unpaid pending_payment orders can be paid; the invoice link follows confirmation', () => {
    expect(canPay({ status: 'pending_payment', paymentStatus: 'pending' })).toBe(true)
    expect(canPay({ status: 'pending_payment', paymentStatus: 'failed' })).toBe(true)
    expect(canPay({ status: 'confirmed', paymentStatus: 'pending' })).toBe(false)
    expect(canPay({ status: 'pending_payment', paymentStatus: 'paid' })).toBe(false)
    expect(invoiceReady({ status: 'pending_payment' })).toBe(false)
    expect(invoiceReady({ status: 'confirmed', invoiceNo: null })).toBe(false) // server says no number yet
    expect(invoiceReady({ status: 'cancelled', invoiceNo: 'VG/2026-27/00001' })).toBe(true)
    expect(invoiceReady({ status: 'delivered' })).toBe(true)
    expect(invoiceReady({ status: 'cancelled', timeline: [{ from: 'pending_payment', to: 'confirmed' }, { from: 'confirmed', to: 'cancelled' }] })).toBe(true)
  })
  it('session: provider URL = redirect, 501 = unavailable, other failures = error with a message', async () => {
    mockFetch(ok({ paymentUrl: 'https://sandbox.juspay.in/pay/abc' }))
    expect(await startPayment('VG-20261205-AB12', '98765 43210')).toEqual({ state: 'redirect', url: 'https://sandbox.juspay.in/pay/abc' })
    mockFetch(ok({ mode: 'mock', paymentUrl: 'http://localhost:5173/test-payment?token=short-lived' }))
    expect(await startPayment('VG-20261205-AB12', '98765 43210')).toEqual({ state: 'redirect', mode: 'mock', url: 'http://localhost:5173/test-payment?token=short-lived' })
    mockFetch(ok({ paymentUrl: 'http://insecure.example/pay' }))
    expect((await startPayment('VG-20261205-AB12', '9876543210')).state).toBe('unavailable')
    mockFetch(err(501, 'NOT_CONFIGURED', 'Juspay payments is not configured'))
    expect(await startPayment('VG-20261205-AB12', '9876543210')).toEqual({ state: 'unavailable' })
    const m = mockFetch(err(404, 'NOT_FOUND', 'Order not found'))
    const r = await startPayment('VG-20261205-AB12', '98765 43210')
    expect(r.state).toBe('error')
    expect(r.message).toMatch(/couldn't find/)
    expect(m.calls[0].body).toEqual({ orderNo: 'VG-20261205-AB12', phone: '9876543210' })
  })
})

describe('invoice view', () => {
  const inv = { taxType: 'intra', lines: [{ description: 'Aria sofa', hsn: '9401', qty: 1, unitPrice: 41300, discount: 0, taxableValue: 35000, gstRate: 18, cgst: 3150, sgst: 3150, igst: 0, total: 41300 }], shipping: { taxableValue: 423.73, gstRate: 18, cgst: 38.14, sgst: 38.13, igst: 0, total: 500 } }
  it('rows include delivery; tax columns follow the supply type; money has two decimals', () => {
    expect(invoiceRows(inv).map((r) => r.description)).toEqual(['Aria sofa', 'Delivery charges'])
    expect(taxColumns(inv).map((c) => c[1])).toEqual(['CGST', 'SGST'])
    expect(taxColumns({ taxType: 'inter' }).map((c) => c[1])).toEqual(['IGST'])
    expect(money2(123456.5)).toBe('₹1,23,456.50')
    expect(money2(null)).toBe('—')
  })
  it('409 = not ready yet, 404 = not found', () => {
    expect(invoiceProblem(new ApiError({ status: 409, code: 'INVOICE_NOT_AVAILABLE' })).kind).toBe('not-ready')
    expect(invoiceProblem(new ApiError({ status: 404, code: 'NOT_FOUND' })).kind).toBe('not-found')
    expect(invoiceProblem(new ApiError({ status: 500 })).kind).toBe('other')
  })
})
