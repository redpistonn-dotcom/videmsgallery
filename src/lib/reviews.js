// Reviews: verified-purchase only (a delivered order containing the product), moderated before they show (PHASE3_PLAN C).
import { api, ApiError } from './api'

export const REVIEW_LIMITS = { title: 80, bodyMin: 10, bodyMax: 2000 }
export const SORTS = [['recent', 'Most recent'], ['highest', 'Highest rated'], ['lowest', 'Lowest rated']]
export const RATING_WORDS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent']
export const REVIEW_STATUS = { pending: ['Awaiting approval', 'wait'], approved: ['Published', 'ok'], rejected: ['Not published', 'bad'] }

const str = (v) => (typeof v === 'string' ? v.trim() : '')
const rating = (v) => (Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 5 ? Number(v) : null)

/** One public review as the UI uses it (bad rows are dropped, never shown half-empty). */
export function toReview(r) {
  if (!r || typeof r !== 'object' || !rating(r.rating) || !str(r.body)) return null
  const reply = r.reply && typeof r.reply === 'object' && str(r.reply.body) ? { body: str(r.reply.body), at: r.reply.at || null } : null
  return { id: r.id, rating: rating(r.rating), title: str(r.title), body: str(r.body), author: str(r.author) || 'Verified buyer', verified: r.verified !== false, createdAt: r.createdAt || null, reply, product: r.product && str(r.product.name) ? { name: str(r.product.name), slug: str(r.product.slug) } : null }
}

/** { average, count, rows: [{ star, count, pct }] } from the API summary (5 -> 1). */
export function summarize(summary) {
  const count = Math.max(0, Number(summary?.count) || 0)
  const hist = summary?.histogram || {}
  const rows = [5, 4, 3, 2, 1].map((star) => {
    const n = Math.max(0, Number(hist[star] ?? hist[String(star)]) || 0)
    return { star, count: n, pct: count ? Math.round((n / count) * 100) : 0 }
  })
  const avg = Number(summary?.average)
  return { count, average: count && avg > 0 ? Math.round(avg * 10) / 10 : null, rows }
}

export const fmtAvg = (n) => (Number(n) > 0 ? (Math.round(Number(n) * 10) / 10).toFixed(1) : null)
export const fmtDay = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '')

export const getProductReviews = (slug, { page = 1, limit = 5, sort = 'recent' } = {}, signal) =>
  api.get(`/products/${encodeURIComponent(slug)}/reviews`, { query: { page, limit, sort }, signal }).then((r) => ({
    summary: summarize(r?.summary),
    items: (Array.isArray(r?.items) ? r.items : []).map(toReview).filter(Boolean),
    total: Number(r?.total) || 0,
    page: Number(r?.page) || page,
    limit: Number(r?.limit) || limit,
  }))

export const getFeaturedReviews = (limit = 6, signal) =>
  api.get('/reviews/featured', { query: { limit }, signal }).then((r) => (Array.isArray(r?.items) ? r.items : []).map(toReview).filter(Boolean))

export const getEligible = (signal) => api.get('/me/reviews/eligible', { signal }).then((r) => (Array.isArray(r?.items) ? r.items : []))
export const getMyReviews = (signal) => api.get('/me/reviews', { signal }).then((r) => (Array.isArray(r?.items) ? r.items : []))

export const postReview = ({ productId, rating: stars, title, body }) =>
  api.post('/me/reviews', { productId, rating: stars, ...(str(title) ? { title: str(title) } : {}), body: str(body) })

/** Client-side checks that mirror the API; the server validates again. */
export function validateReview({ rating: stars, title, body }) {
  const e = {}
  if (!rating(stars)) e.rating = 'Choose a star rating from 1 to 5'
  if (str(title).length > REVIEW_LIMITS.title) e.title = `Keep the title to ${REVIEW_LIMITS.title} characters`
  const n = str(body).length
  if (n < REVIEW_LIMITS.bodyMin) e.body = n ? `Write at least ${REVIEW_LIMITS.bodyMin} characters (you have ${n})` : 'Tell other customers about this piece'
  else if (n > REVIEW_LIMITS.bodyMax) e.body = `Keep your review to ${REVIEW_LIMITS.bodyMax} characters`
  return e
}

/** What went wrong when posting a review, in plain words. { field?, message } */
export function reviewError(e) {
  if (!(e instanceof ApiError)) return { message: "We couldn't send your review. Please try again." }
  if (e.code === 'NOT_ELIGIBLE' || e.status === 403) return { message: 'Only customers whose order with this piece has been delivered can review it.' }
  if (e.code === 'ALREADY_REVIEWED' || e.status === 409) return { message: 'You have already reviewed this piece. Thank you!' }
  if (e.isNetwork) return { message: "We couldn't reach the shop. Your review is still here: try again in a moment." }
  if (e.isRateLimited) return { message: 'Too many attempts. Please wait a few minutes and try again.' }
  if (e.status === 400 && Array.isArray(e.details)) {
    const d = e.details.find((x) => ['rating', 'title', 'body'].includes(String(x?.path)))
    if (d) return { field: String(d.path), message: d.message }
  }
  if (e.status === 404 || e.status === 501) return { message: "Reviews can't be sent right now. Please try again later." }
  return { message: e.message || "We couldn't send your review. Please try again." }
}
