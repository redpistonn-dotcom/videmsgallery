// Store details and home-page content edited in the admin (settings.store / settings.home), read from GET /settings/public.
// Everything here is defensive: the server validates on write, but the storefront still only prints what is well formed
// (https links only, 10-digit Indian numbers, plain-text fields). An empty or malformed field is hidden, never replaced by placeholder copy.

const str = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

/** 10-digit Indian number (mobile or landline with STD code) or null. Accepts "+91 98765 43210", "09876543210", "040-2345 6789". */
export function indianNumber(v) {
  const d = String(v ?? '').replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, '')
  return /^[1-9]\d{9}$/.test(d) ? d : null
}
export const telHref = (v) => { const d = indianNumber(v); return d ? `tel:+91${d}` : null }
export const waHref = (v) => { const d = indianNumber(v); return d ? `https://wa.me/91${d}` : null }
/** "+91 98765 43210" for mobiles, "+91 40 2345 6789"-style grouping is not guessable, so landlines keep 5+5 too. */
export const fmtIndian = (d) => `+91 ${d.slice(0, 5)} ${d.slice(5)}`

/** Absolute https URL (normalised) or null. Never http:, javascript:, data: … */
export function httpsUrl(v) {
  const s = str(v, 2000)
  if (!s) return null
  try { const u = new URL(s); return u.protocol === 'https:' && u.hostname ? u.href : null } catch { return null }
}

/** A link target that is either a same-site path ("/shop?sale=1") or an https URL. Returns { to } | { href } | null. */
export function siteLink(v) {
  const s = str(v, 2000)
  if (!s) return null
  if (/^\/(?!\/)/.test(s) && !/[\s\\]/.test(s)) return { to: s }
  const u = httpsUrl(s)
  return u ? { href: u } : null
}

const EMAIL = /^[^\s@<>()"]+@[^\s@<>()"]+\.[^\s@<>()"]{2,}$/

export const SOCIALS = [['instagram', 'Instagram'], ['facebook', 'Facebook'], ['youtube', 'YouTube'], ['pinterest', 'Pinterest']]

/**
 * settings.store -> what the footer / contact block prints. Every field is null / [] when missing so the UI can hide it.
 * { name, tagline, address: [lines] , hours: [lines], phone: { href, label }, whatsapp: { href, label }, email: { href, label },
 *   mapUrl, social: [{ key, label, href }], hasContact }
 */
export function storeInfo(settings) {
  const s = settings?.store && typeof settings.store === 'object' ? settings.store : {}
  const a = s.address && typeof s.address === 'object' ? s.address : {}
  const line1 = str(a.line1, 200)
  const line2 = str(a.line2, 200)
  const city = str(a.city, 80)
  const state = str(a.state, 80)
  const pin = /^[1-9]\d{5}$/.test(str(a.pincode, 6)) ? str(a.pincode, 6) : ''
  // a state alone (the admin form defaults it) is not an address
  const address = line1 || city ? [line1, line2, [city, state].filter(Boolean).join(', ') + (pin ? ` ${pin}` : '')].map((x) => x.trim()).filter(Boolean) : []
  const hours = str(s.hours, 400).split(/\r?\n/).map((x) => x.trim()).filter(Boolean).slice(0, 7)
  const ph = indianNumber(s.phone)
  const wa = indianNumber(s.whatsapp)
  const email = EMAIL.test(str(s.email, 254)) ? str(s.email, 254) : null
  const social = SOCIALS.map(([key, label]) => ({ key, label, href: httpsUrl(s.social?.[key]) })).filter((x) => x.href)
  const out = {
    name: str(s.name, 120) || null,
    tagline: str(s.tagline, 200) || null,
    address,
    hours,
    phone: ph ? { href: `tel:+91${ph}`, label: fmtIndian(ph) } : null,
    whatsapp: wa ? { href: `https://wa.me/91${wa}`, label: fmtIndian(wa) } : null,
    email: email ? { href: `mailto:${email}`, label: email } : null,
    mapUrl: httpsUrl(s.mapUrl),
    social,
  }
  out.hasContact = !!(out.address.length || out.hours.length || out.phone || out.whatsapp || out.email || out.mapUrl)
  return out
}

/**
 * settings.home -> { announcement: { text, link } | null, offerChips: [{ code, title, note }], trust: [string] }.
 * The API only publishes an active announcement; `active === false` is still honoured in case an older server sends it.
 */
export function homeContent(settings) {
  const h = settings?.home && typeof settings.home === 'object' ? settings.home : {}
  const a = h.announcement
  const text = a && typeof a === 'object' && a.active !== false ? str(a.text, 120) : ''
  const announcement = text ? { text, link: siteLink(a.href) } : null
  const offerChips = (Array.isArray(h.offerChips) ? h.offerChips : [])
    .map((c) => ({ code: str(c?.code, 20).toUpperCase(), title: str(c?.title, 60), note: str(c?.note, 120) }))
    .filter((c) => /^[A-Z0-9]{1,20}$/.test(c.code) && c.title)
    .slice(0, 6)
  const trust = (Array.isArray(h.trust) ? h.trust : []).map((t) => str(t, 40)).filter(Boolean).slice(0, 4)
  return { announcement, offerChips, trust }
}
