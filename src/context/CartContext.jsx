import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { api, ApiError } from '../lib/api'
import { onSignOut } from '../lib/auth'
import { analyticsEnabled, track, visitorId } from '../lib/analytics'
import { MAX_QTY, countItems, lineKey, mapQuote, mergeCarts, normalizeCart, normalizeLine, toWireItems } from '../lib/cartModel'
import { isPin } from '../lib/forms'
import { useAuth } from './AuthContext'
import { useToast } from '../components/ui/Toast'

const KEY = 'videm-cart'
const CKEY = 'videm-coupon'
const SKEY = 'videm-cart-synced' // JSON of the wire items last confirmed on the server (decides "adopt server cart" vs "merge")
const CartCtx = createContext(null)

const ls = {
  get: (k) => { try { return localStorage.getItem(k) } catch { return null } },
  set: (k, v) => { try { localStorage.setItem(k, v) } catch { /* storage blocked */ } },
  del: (k) => { try { localStorage.removeItem(k) } catch { /* ignore */ } },
}
const loadItems = () => { try { return normalizeCart(JSON.parse(ls.get(KEY) || '[]')) } catch { return [] } }

const QUOTE_DEBOUNCE = 300
const SYNC_DEBOUNCE = 1500

/**
 * The cart lives in the browser (guests) and on the server (signed in), but it never knows a price:
 * every amount shown comes from POST /cart/quote (lines, coupon, delivery, total, stock problems).
 */
export function CartProvider({ children }) {
  const { status, isAuthed } = useAuth()
  const toast = useToast()
  const [items, setItems] = useState(loadItems)
  const [open, setOpen] = useState(false)
  const [bump, setBump] = useState(0)
  const [code, setCode] = useState(() => ls.get(CKEY) || '')
  const [shipTo, setShipTo] = useState({ pincode: '', zone: '' }) // set by checkout only
  const [quote, setQuote] = useState(null)
  const [quoteWire, setQuoteWire] = useState('') // the items the current quote was computed for
  const [quoteState, setQuoteState] = useState('idle') // idle | loading | ok | error
  const [quoteError, setQuoteError] = useState(null)
  const [retry, setRetry] = useState(0)
  const [pulled, setPulled] = useState(false) // signed-in cart has been reconciled with the server
  const itemsRef = useRef(items)
  itemsRef.current = items

  useEffect(() => { if (items.length) ls.set(KEY, JSON.stringify(items.map(({ key: _key, ...rest }) => rest))); else ls.del(KEY) }, [items])
  useEffect(() => { if (code) ls.set(CKEY, code); else ls.del(CKEY) }, [code])

  // ---- server quote (debounced, latest wins) ------------------------------------------------------------------------
  const wire = useMemo(() => JSON.stringify(toWireItems(items)), [items])
  const pin = isPin(shipTo.pincode) ? shipTo.pincode : ''
  useEffect(() => {
    if (!items.length) { setQuote(null); setQuoteState('idle'); setQuoteError(null); return undefined }
    setQuoteState('loading')
    const ctl = new AbortController()
    const t = setTimeout(() => {
      api.post('/cart/quote', { items: JSON.parse(wire), ...(code ? { couponCode: code } : {}), ...(pin ? { pincode: pin } : {}), ...(pin && shipTo.zone ? { zone: shipTo.zone } : {}) }, { signal: ctl.signal })
        .then((q) => { setQuote(q); setQuoteWire(wire); setQuoteState('ok'); setQuoteError(null) })
        .catch((e) => {
          if (ctl.signal.aborted || (e instanceof ApiError && e.isAbort)) return
          setQuoteError(e instanceof ApiError ? e : new ApiError({ message: 'Something went wrong' }))
          setQuoteState('error')
        })
    }, QUOTE_DEBOUNCE)
    return () => { clearTimeout(t); ctl.abort() }
    // `wire` captures the items; status re-quotes when the customer signs in/out (per-customer coupon rules)
  }, [wire, code, pin, shipTo.zone, status, retry]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- signed in: reconcile with the account cart, then keep it synced -------------------------------------------------
  const pull = useCallback(async () => {
    try {
      const server = await api.get('/me/cart')
      const local = itemsRef.current
      const synced = ls.get(SKEY)
      const sameAsLastSync = synced !== null && synced === JSON.stringify(toWireItems(local))
      // local untouched since the last sync -> another device changed the account cart: adopt it. Otherwise (guest cart at login, or edits not
      // yet synced) merge, keeping the larger quantity of a shared line.
      const next = sameAsLastSync ? normalizeCart(server.items) : mergeCarts(server.items, local)
      if (JSON.stringify(toWireItems(next)) !== JSON.stringify(toWireItems(local))) setItems(next)
      setPulled(true)
    } catch { setPulled(true) /* offline: keep the local cart, sync later */ }
  }, [])

  useEffect(() => {
    if (status !== 'authed') { setPulled(false); return undefined }
    pull()
    const onVis = () => { if (document.visibilityState === 'visible') pull() } // another device may have changed it
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [status, pull])

  // PUT /cart/sync: account cart (signed in) and abandoned-cart analytics (when analytics is allowed). Debounced, silent on failure.
  useEffect(() => {
    const functional = isAuthed
    if (!(functional || analyticsEnabled())) return undefined
    if (isAuthed && !pulled) return undefined // never overwrite the account cart before reconciling it
    const vid = visitorId({ ephemeral: functional })
    if (!vid) return undefined
    const t = setTimeout(() => {
      api.put('/cart/sync', { visitorId: vid, items: JSON.parse(wire) })
        .then(() => { if (isAuthed) ls.set(SKEY, wire) })
        .catch(() => {})
    }, SYNC_DEBOUNCE)
    return () => clearTimeout(t)
  }, [wire, isAuthed, pulled])

  const reset = useCallback(() => { setItems([]); setCode(''); setQuote(null); ls.del(SKEY); ls.del(KEY); ls.del(CKEY) }, [])
  useEffect(() => onSignOut(() => { reset(); setShipTo({ pincode: '', zone: '' }); try { localStorage.removeItem('videm-checkout'); sessionStorage.removeItem('videm-last-order') } catch { /* ignore */ } }), [reset])

  // ---- actions ---------------------------------------------------------------------------------------------------------
  const add = useCallback((item, qty = 1) => {
    const line = normalizeLine({ ...item, qty })
    if (!line) return
    setItems((cur) => {
      const hit = cur.find((i) => i.key === line.key)
      if (hit) return cur.map((i) => (i.key === line.key ? { ...i, qty: Math.min(MAX_QTY, i.qty + line.qty) } : i))
      return [...cur, line]
    })
    setBump((b) => b + 1)
    setOpen(true)
    track('add_to_cart', { productSlug: line.type === 'product' ? line.hint?.slug : undefined, comboSlug: line.type === 'combo' ? line.comboSlug : undefined, props: { qty: line.qty } })
  }, [])

  const setQty = useCallback((key, qty) => setItems((cur) => cur.map((i) => (i.key === key ? { ...i, qty: Math.max(1, Math.min(MAX_QTY, qty)) } : i))), [])
  const qty = useCallback((key, d) => setItems((cur) => cur.map((i) => (i.key === key ? { ...i, qty: Math.max(1, Math.min(MAX_QTY, i.qty + d)) } : i))), [])
  const remove = useCallback((key) => {
    const gone = itemsRef.current.find((i) => i.key === key)
    setItems((cur) => cur.filter((i) => i.key !== key))
    if (gone) track('remove_from_cart', { productSlug: gone.type === 'product' ? gone.hint?.slug : undefined, comboSlug: gone.type === 'combo' ? gone.comboSlug : undefined })
  }, [])

  const applyCoupon = useCallback(async (raw) => {
    const v = raw.trim().toUpperCase()
    if (!v) return { ok: false, msg: 'Enter a coupon code' }
    try {
      const q = await api.post('/cart/quote', { items: toWireItems(itemsRef.current), couponCode: v, ...(pin ? { pincode: pin } : {}), ...(pin && shipTo.zone ? { zone: shipTo.zone } : {}) })
      if (q.coupon?.applied) {
        setCode(q.coupon.code || v)
        track('coupon_applied', { props: { code: q.coupon.code || v } })
        return { ok: true, msg: `${q.coupon.code || v} applied` }
      }
      return { ok: false, msg: q.coupon?.message || 'This code is not valid' }
    } catch (e) {
      return { ok: false, msg: e instanceof ApiError && !e.isNetwork ? e.message : "We couldn't check this code right now. Please try again." }
    }
  }, [pin, shipTo.zone])

  const value = useMemo(() => {
    const lines = mapQuote(items, quote, quoteWire === wire)
    const stockProblems = quote?.stockProblems || []
    const problems = quote?.problems || []
    const coupon = quote?.coupon || null
    const blocked = !quote || quoteState === 'error' || quote.ok !== true
    return {
      items, lines, open, setOpen, bump,
      count: countItems(items),
      quote, quoteState, quoteError, retryQuote: () => setRetry((r) => r + 1),
      pricing: quoteState === 'loading', // a fresh quote is on its way: dim the figures
      subtotal: quote?.subtotal ?? null,
      discount: quote?.discount ?? 0,
      shipping: quote?.shipping ?? null,
      delivery: quote?.delivery || null,
      total: quote?.total ?? null,
      totalNote: quote?.totalNote || null,
      code: coupon?.applied ? coupon.code : '',
      couponMsg: code && coupon && !coupon.applied ? coupon.message : '',
      savedCode: code,
      stockProblems, problems,
      canCheckout: !blocked && quoteState === 'ok',
      shipTo, setShipTo,
      applyCoupon, removeCoupon: () => setCode(''),
      add, qty, setQty, remove,
      clear: reset,
      addMany: (list) => list.forEach((i) => add(i, 1)),
      keyOf: lineKey,
      notify: toast.push,
    }
  }, [items, wire, quoteWire, open, bump, quote, quoteState, quoteError, code, shipTo, applyCoupon, add, qty, setQty, remove, reset, toast.push])

  return <CartCtx.Provider value={value}>{children}</CartCtx.Provider>
}

export const useCart = () => useContext(CartCtx)
