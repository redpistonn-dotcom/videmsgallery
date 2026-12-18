// Pure cart logic (no React, no network): line identity, merging, and mapping the server quote back onto local lines.
// A local line holds ONLY what the server needs to price it: { type, productId | comboSlug, finish?, picks?, qty }
// plus a display hint { name, kind, tone, image } used until the first quote arrives. No price is ever stored or sent.

export const MAX_QTY = 20
export const MAX_LINES = 40

const sortedPicks = (picks) => Object.entries(picks || {}).sort(([a], [b]) => (a < b ? -1 : 1))

export function lineKey(item) {
  if (item.type === 'combo') return `c:${item.comboSlug}:${sortedPicks(item.picks).map(([s, p]) => `${s}=${p}`).join(',')}`
  return `p:${item.productId}:${(item.finish || '').toLowerCase()}`
}

/** The wire shape for /cart/quote, /cart/sync and /orders (no key, no hint, no price). */
export const toWireItems = (items) => items.map((i) => {
  const w = { type: i.type, qty: i.qty }
  if (i.type === 'combo') { w.comboSlug = i.comboSlug; if (i.picks && Object.keys(i.picks).length) w.picks = i.picks } else { w.productId = i.productId; if (i.finish) w.finish = i.finish }
  return w
})

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const validPicks = (p) => !!p && typeof p === 'object' && Object.entries(p).every(([k, v]) => UUID.test(k) && UUID.test(v))

const clampQty = (n) => Math.max(1, Math.min(MAX_QTY, Math.floor(Number(n) || 1)))

export function normalizeLine(raw) {
  if (!raw || typeof raw !== 'object') return null
  const qty = clampQty(raw.qty)
  if (raw.type === 'combo' && typeof raw.comboSlug === 'string' && SLUG.test(raw.comboSlug) && (raw.picks === undefined || validPicks(raw.picks))) {
    const line = { type: 'combo', comboSlug: raw.comboSlug, qty }
    if (raw.picks && typeof raw.picks === 'object' && Object.keys(raw.picks).length) line.picks = raw.picks
    if (raw.hint) line.hint = raw.hint
    return { ...line, key: lineKey(line) }
  }
  if (raw.type === 'product' && typeof raw.productId === 'string' && UUID.test(raw.productId)) {
    const line = { type: 'product', productId: raw.productId, qty }
    if (raw.finish) line.finish = raw.finish
    if (raw.hint) line.hint = raw.hint
    return { ...line, key: lineKey(line) }
  }
  return null // old demo-cart shapes (no productId) and junk are dropped
}

export function normalizeCart(list) {
  if (!Array.isArray(list)) return []
  const out = []
  for (const raw of list) {
    const line = normalizeLine(raw)
    if (!line) continue
    const hit = out.find((l) => l.key === line.key)
    if (hit) hit.qty = clampQty(hit.qty + line.qty)
    else out.push(line)
  }
  return out.slice(0, MAX_LINES)
}

/**
 * Conflict-safe merge of a guest cart into the account cart (login, new device).
 * Same line in both: keep the larger quantity (NOT the sum: the same cart may already have been synced from this device, summing would
 * double it). Lines only on one side are kept. Order: account lines first.
 */
export function mergeCarts(server, local) {
  const out = normalizeCart(server)
  for (const l of normalizeCart(local)) {
    const hit = out.find((x) => x.key === l.key)
    if (hit) hit.qty = Math.max(hit.qty, l.qty)
    else out.push(l)
  }
  return out.slice(0, MAX_LINES)
}

/**
 * Attach the server quote to local lines. The quote skips lines it could not price (`problems[].index`), so walk both lists together.
 * Returns [{ ...localLine, q: quoteLine|null, problem: {code,message}|null, stock: {requested, available}|null }]
 */
export function mapQuote(items, quote, exact = true) {
  if (!quote) return items.map((l) => ({ ...l, q: null, problem: null, stock: null }))
  const bad = new Map((quote.problems || []).map((p) => [p.index, p]))
  const stock = new Map((quote.stockProblems || []).map((p) => [p.productId, p]))
  const stockOf = (q) => {
    const ids = q.type === 'combo' ? (q.config || []).map((c) => c.productId) : [q.productId]
    return ids.map((id) => stock.get(id)).find(Boolean) || null
  }
  if (!exact) {
    // the cart changed after this quote was computed: pair by identity (stale prices are shown dimmed until the new quote lands)
    const same = (l, q) => (l.type === 'combo' ? q.type === 'combo' && q.comboSlug === l.comboSlug : q.type === 'product' && q.productId === l.productId && (q.finish || '').toLowerCase() === (l.finish || '').toLowerCase())
    return items.map((l) => { const q = (quote.lines || []).find((x) => same(l, x)) || null; return { ...l, q, problem: null, stock: q ? stockOf(q) : null } })
  }
  let qi = 0
  return items.map((l, i) => {
    if (bad.has(i)) return { ...l, q: null, problem: bad.get(i), stock: null }
    const q = quote.lines?.[qi++] || null
    return { ...l, q, problem: null, stock: q ? stockOf(q) : null }
  })
}

/** Is the cart safe to send to checkout? (every line priced, no stock problems, quote present) */
export const canCheckout = (quote, quoteState) => !!quote && quote.ok === true && quoteState !== 'error'

export const stockMessage = (s) => (s.available <= 0 ? `${s.name} is out of stock` : `Only ${s.available} of ${s.name} left (you have ${s.requested})`)

export const countItems = (items) => items.reduce((t, i) => t + i.qty, 0)
