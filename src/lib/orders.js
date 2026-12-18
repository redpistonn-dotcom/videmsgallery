// Order placement + lookup. The request carries identity and addresses only: never a price, total, discount or shipping amount.
import { api, ApiError } from './api'
import { toWireItems } from './cartModel'
import { cleanPhone } from './forms'
import { visitorId } from './analytics'

const LAST = 'videm-last-order' // sessionStorage: { orderNo, phone } so a guest can re-open the confirmation after a refresh

export const rememberOrder = (orderNo, phone) => { try { sessionStorage.setItem(LAST, JSON.stringify({ orderNo, phone })) } catch { /* ignore */ } }
export const recallOrder = (orderNo) => {
  try { const v = JSON.parse(sessionStorage.getItem(LAST) || 'null'); return v && v.orderNo === orderNo ? v.phone : null } catch { return null }
}

/**
 * contact: { name, phone, email? } (omit for a signed-in customer using a saved address)
 * address: { line1, line2?, landmark?, city, state, pincode, location? }   OR  addressId (saved address)
 */
export function buildOrderBody({ items, code, contact, address, addressId, zone, notes, whatsappOptIn }) {
  const body = { items: toWireItems(items) }
  if (code) body.couponCode = code
  if (contact) body.customer = { name: contact.name.trim(), phone: cleanPhone(contact.phone), ...(contact.email?.trim() ? { email: contact.email.trim() } : {}) }
  if (address) body.address = { line1: address.line1.trim(), ...(address.line2?.trim() ? { line2: address.line2.trim() } : {}), ...(address.landmark?.trim() ? { landmark: address.landmark.trim() } : {}), city: address.city.trim(), state: address.state, pincode: address.pincode, ...(address.location ? { location: address.location } : {}) }
  if (addressId) body.addressId = addressId
  if (zone) body.zone = zone
  if (notes?.trim()) body.notes = notes.trim()
  if (typeof whatsappOptIn === 'boolean') body.whatsappOptIn = whatsappOptIn
  const vid = visitorId() // null when analytics is off (Do Not Track): the order is then not linked to an anonymous cart
  if (vid) body.visitorId = vid
  return body
}

export const placeOrder = (body) => api.post('/orders', body, { timeout: 30000 })

/** Confirmation / tracking lookup: the account endpoint when signed in, otherwise order number + the phone used. */
export const fetchOrder = (orderNo, { phone, signedIn, signal }) =>
  signedIn ? api.get(`/me/orders/${encodeURIComponent(orderNo)}`, { signal }) : api.get(`/orders/${encodeURIComponent(orderNo)}`, { query: { phone: cleanPhone(phone) }, signal })

/**
 * Payment hand-off to the provider configured by the backend. Only the server records payment outcomes.
 * -> { state: 'redirect', url, mode? } | { state: 'unavailable' } | { state: 'error', message }
 */
export async function startPayment(orderNo, phone) {
  try {
    const r = await api.post('/payments/session', { orderNo, phone: cleanPhone(phone) }, { timeout: 20000 })
    const url = [r?.paymentUrl, r?.redirectUrl, r?.url, r?.payment_links?.web].find((u) => typeof u === 'string' && /^https:\/\//i.test(u))
    const localUrl = [r?.paymentUrl, r?.redirectUrl, r?.url].find((u) => typeof u === 'string' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(u))
    return url || localUrl ? { state: 'redirect', url: url || localUrl, ...(r?.mode ? { mode: r.mode } : {}) } : { state: 'unavailable' }
  } catch (e) {
    if (e instanceof ApiError && (e.status === 501 || e.isNotConfigured)) return { state: 'unavailable' }
    return { state: 'error', message: payError(e) }
  }
}

export function payError(e) {
  if (!(e instanceof ApiError)) return "We couldn't open the payment page. Please try again."
  if (e.isNetwork) return "We couldn't reach the payment service. Check your connection and try again."
  if (e.isRateLimited) return 'Too many attempts. Please wait a few minutes and try again.'
  if (e.status === 404) return "We couldn't find this order for payment. Please contact us."
  if (e.status === 409 || e.status === 422) return e.message || 'This order cannot be paid online any more. Please contact us.'
  return "We couldn't open the payment page. Please try again."
}

/** ?payment=success|failed|pending from the payment page's return redirect; anything else is ignored. */
export function paymentResult(search) {
  const v = new URLSearchParams(search || '').get('payment')
  return v === 'success' || v === 'failed' || v === 'pending' ? v : null
}

/** An order the customer can still pay online for (the server decides again when the session is created). */
export const canPay = (o) => !!o && o.status === 'pending_payment' && (o.paymentStatus === 'pending' || o.paymentStatus === 'failed')

/** The GST invoice exists once the order has a number (`invoiceNo`, null until confirmed). Falls back to status/timeline only for an older API without the field. */
export const invoiceReady = (o) => !!o && (typeof o.invoiceNo === 'string' ? true : o.invoiceNo === null ? false : ['confirmed', 'processing', 'packed', 'out_for_delivery', 'delivered'].includes(o.status) || (Array.isArray(o.timeline) && o.timeline.some((t) => t?.to === 'confirmed')))

/** Invoice JSON: the account endpoint when signed in, otherwise order number + the phone used (never in the page URL). */
export const fetchInvoice = (orderNo, { phone, signedIn, signal }) =>
  (signedIn ? api.get(`/me/orders/${encodeURIComponent(orderNo)}/invoice`, { signal }) : api.get(`/orders/${encodeURIComponent(orderNo)}/invoice`, { query: { phone: cleanPhone(phone) }, signal }))
    .then((r) => r?.invoice ?? r)
