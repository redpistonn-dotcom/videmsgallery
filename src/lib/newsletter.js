// Newsletter: single opt-in, unsubscribe by token. The API answers the same for new and existing addresses (no enumeration),
// so the storefront shows one success message whatever the address was.
import { api, ApiError } from './api'
import { isEmail } from './forms'

export const NEWSLETTER_OK = "Thank you. You're on the list for new arrivals and offers."

export const subscribe = (email, source = 'footer') =>
  api.post('/newsletter', { email: String(email).trim().toLowerCase(), source }, { auth: 'none', timeout: 12000 })

export const unsubscribe = (token) => api.post('/newsletter/unsubscribe', { token }, { auth: 'none', timeout: 12000 })

/** Client-side check (the server validates again). Returns an error message or ''. */
export const emailProblem = (email) => (!String(email || '').trim() ? 'Enter your email address' : !isEmail(email) || String(email).trim().length > 254 ? 'Enter a valid email address, e.g. name@example.com' : '')

/** Plain-language message for a failed sign-up / unsubscribe. */
export function newsletterError(e, what = 'sign you up') {
  if (!(e instanceof ApiError)) return `We couldn't ${what}. Please try again.`
  if (e.isNetwork) return "We couldn't reach the shop. Check your connection and try again."
  if (e.isRateLimited) return 'Too many attempts. Please wait a few minutes and try again.'
  if (e.status === 400) return e.details?.[0]?.message || 'Enter a valid email address, e.g. name@example.com'
  if (e.status === 404 || e.status === 501 || e.status >= 500) return `We couldn't ${what} right now. Please try again later.`
  return e.message || `We couldn't ${what}. Please try again.`
}
