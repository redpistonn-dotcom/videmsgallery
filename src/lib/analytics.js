// First-party analytics -> POST /analytics/events (no third-party scripts, no cookies).
//  - anonymous random visitorId in localStorage (never derived from the person, never linked to name/phone/email/address by this code)
//  - events are batched (2 s / 10 events), flushed with keepalive when the tab is hidden; every failure is silent
//  - consent: there is no cookie banner, so the storefront honours the browser's Do-Not-Track / Global Privacy Control signal and a
//    local opt-out flag (localStorage `videm-analytics-optout` = "1"). When off, nothing is sent, no visitorId is created and carts
//    are not synced for abandoned-cart analytics.
import { BASE } from './api'

const VID_KEY = 'videm-vid'
const OPT_KEY = 'videm-analytics-optout'
const CTX_KEY = 'videm-ctx-sent'
const FLUSH_MS = 2000
const MAX_BATCH = 10
const TYPES = new Set(['page_view', 'product_view', 'product_click', 'category_view', 'combo_view', 'search', 'add_to_cart', 'remove_from_cart', 'begin_checkout', 'coupon_applied', 'order_placed', 'wishlist_add'])
const PROP_KEY = /^[A-Za-z0-9_]{1,40}$/
const PII_KEY = /^(phone|mobile|email|name|address|addr|pincode|zip|password|token|otp|card|aadhaar|pan)$/i

const ls = {
  get: (k) => { try { return localStorage.getItem(k) } catch { return null } },
  set: (k, v) => { try { localStorage.setItem(k, v) } catch { /* ignore */ } },
}

export function analyticsEnabled() {
  if (typeof navigator === 'undefined') return false
  if (navigator.doNotTrack === '1' || navigator.globalPrivacyControl === true || window?.doNotTrack === '1') return false
  return ls.get(OPT_KEY) !== '1'
}

export const setAnalyticsOptOut = (off) => { ls.set(OPT_KEY, off ? '1' : '0'); if (off) queue.length = 0 }

let memVid = null
/** The anonymous id. With analytics off it is null, unless `ephemeral` (functional cart sync for signed-in customers): then a per-page-load id that is never stored. */
export function visitorId({ ephemeral = false } = {}) {
  const on = analyticsEnabled()
  if (!on && !ephemeral) return null
  let v = on ? ls.get(VID_KEY) || memVid : memVid
  if (!v || !/^[A-Za-z0-9_-]{8,64}$/.test(v)) {
    const bytes = new Uint8Array(16)
    if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes)
    else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256)
    v = 'v' + Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 30)
  }
  if (on && ls.get(VID_KEY) !== v) ls.set(VID_KEY, v)
  memVid = v
  return v
}

const cleanProps = (p) => {
  const out = {}
  let n = 0
  for (const [k, v] of Object.entries(p || {})) {
    if (n >= 10 || !PROP_KEY.test(k) || PII_KEY.test(k)) continue
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v
    else if (typeof v === 'boolean') out[k] = v
    else if (typeof v === 'string') out[k] = v.slice(0, 100)
    else continue
    n += 1
  }
  return out
}

let queue = []
let timer = null

function context() {
  try {
    if (sessionStorage.getItem(CTX_KEY)) return undefined
    sessionStorage.setItem(CTX_KEY, '1')
  } catch { return undefined }
  const ctx = { landingPath: location.pathname.slice(0, 300) }
  try {
    const ref = document.referrer ? new URL(document.referrer) : null
    if (ref && ref.origin !== location.origin) ctx.referrer = `${ref.origin}${ref.pathname}`.slice(0, 500) // no query string
    const sp = new URLSearchParams(location.search)
    for (const [k, f] of [['utm_source', 'utmSource'], ['utm_medium', 'utmMedium'], ['utm_campaign', 'utmCampaign']]) if (sp.get(k)) ctx[f] = sp.get(k).slice(0, 80)
  } catch { /* ignore */ }
  return ctx
}

export function flush({ unloading = false } = {}) {
  clearTimeout(timer)
  timer = null
  if (!queue.length || !analyticsEnabled()) { queue = []; return }
  const events = queue.splice(0, 50)
  const body = { visitorId: visitorId(), events }
  const ctx = context()
  if (ctx) body.context = ctx
  const json = JSON.stringify(body)
  try {
    if (unloading && BASE.startsWith('/') && navigator.sendBeacon) { // same-origin: a JSON Blob needs no CORS preflight
      navigator.sendBeacon(`${BASE}/analytics/events`, new Blob([json], { type: 'application/json' }))
      return
    }
    fetch(`${BASE}/analytics/events`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: json, keepalive: true, credentials: 'omit' }).catch(() => {})
  } catch { /* analytics must never break the page */ }
}

/** track('add_to_cart', { productSlug, props: { qty: 1 } }) */
export function track(type, fields = {}) {
  if (!TYPES.has(type) || !analyticsEnabled()) return
  const e = { type }
  for (const k of ['productSlug', 'categorySlug', 'comboSlug']) if (typeof fields[k] === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(fields[k])) e[k] = fields[k]
  e.path = (fields.path || (typeof location !== 'undefined' ? location.pathname : '')).slice(0, 300) // pathname only, never the query string
  const props = cleanProps(fields.props)
  if (Object.keys(props).length) e.props = props
  queue.push(e)
  if (queue.length >= MAX_BATCH) flush()
  else if (!timer) timer = setTimeout(flush, FLUSH_MS)
}

/** Search term is only sent when it is plain words (no digits/@: could be a phone number or e-mail). */
export const safeTerm = (q) => (/^[\p{L} '-]{2,40}$/u.test(q.trim()) ? q.trim().toLowerCase() : undefined)

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush({ unloading: true }) })
  window.addEventListener('pagehide', () => flush({ unloading: true }))
}

/** test helper */
export const __queue = () => queue
