import { useState } from 'react'
import { Link } from 'react-router-dom'
import ProductArt from './ProductArt'
import { Skel } from './ui/States'
import { inr } from '../lib/money'
import { SIZES } from '../lib/images'
import { stockMessage } from '../lib/cartModel'
import { useCart } from '../context/CartContext'
import { useSettings, deliveryRule } from '../hooks/useShop'

/** A price from the server quote; a shimmer while there is none yet; dimmed while a fresh quote is loading. */
export function Fig({ v, signedNeg = false, className = '' }) {
  const { pricing } = useCart()
  if (v === null || v === undefined) return <Skel w={64} h={14} className="inline" />
  return <span className={`fig ${pricing ? 'stale' : ''} ${className}`}>{signedNeg ? '−' : ''}{inr(v)}</span>
}

export const lineName = (l) => l.q?.name || l.hint?.name || 'Item'
export const lineMeta = (l) => (l.q ? l.q.meta : l.hint?.meta) || ''
export const comboLines = (l) => (l.q?.type === 'combo' ? (l.q.config || []).map((c) => `${c.qty > 1 ? `${c.qty}× ` : ''}${c.name}`) : null)

export function LineThumb({ l, bare = false }) {
  const src = l.q?.image ?? l.hint?.image ?? null
  const art = <ProductArt image={src} kind={l.q?.kind || l.hint?.kind || 'sofa'} tone={l.q?.tone || l.hint?.tone || '#7B1E2E'} alt="" sizes={bare ? SIZES.mini : SIZES.line} />
  return bare ? art : <div className="cart-thumb">{art}</div>
}

/** Plain-language issue for a line: unavailable, out of stock, or fewer units than requested. */
export function LineIssue({ l }) {
  if (l.problem) return <p className="line-issue" role="alert"><strong>{l.problem.message || 'This item is no longer available'}.</strong> Remove it to continue.</p>
  if (l.stock) return <p className="line-issue" role="alert"><strong>{stockMessage(l.stock)}.</strong> {l.stock.available > 0 ? 'Lower the quantity to continue.' : 'Remove it to continue.'}</p>
  return null
}

export function FreeBar({ subtotal }) {
  const rule = deliveryRule(useSettings().data)
  if (!rule?.freeAbove || subtotal === null) return null
  const pct = Math.min(100, Math.round((subtotal / rule.freeAbove) * 100))
  return <span className={`free-bar ${pct >= 100 ? 'full' : ''}`} role="progressbar" aria-label="Progress to free delivery" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{ width: `${pct}%` }} /></span>
}

export function FreeNote({ flat = false }) {
  const { subtotal, delivery } = useCart()
  const rule = deliveryRule(useSettings().data)
  if (!rule?.freeAbove || subtotal === null || delivery?.toBeConfirmed) return null
  const toFree = Math.max(0, rule.freeAbove - subtotal)
  return (
    <div className={`free-note ${flat ? 'flat' : ''} ${toFree > 0 ? '' : 'ok'}`}>
      <p>{toFree > 0 ? <>Add <strong>{inr(toFree)}</strong> more for free delivery</> : "You've unlocked free delivery"}</p>
      <FreeBar subtotal={subtotal} />
    </div>
  )
}

/** Banner above the lines: stock / availability problems and quote failures, with a retry. */
export function CartAlert({ fixLink = false }) {
  const { problems, stockProblems, quoteState, quoteError, retryQuote, lines, remove } = useCart()
  const gone = lines.filter((l) => l.problem)
  if (quoteState === 'error') {
    return (
      <div className="cart-alert" role="alert">
        <p><strong>{quoteError?.isNetwork ? "We couldn't reach the shop to update your prices." : (quoteError?.message || "We couldn't update your prices.")}</strong> Your cart is saved. You can check out once prices load.</p>
        <button className="btn btn-ghost" onClick={retryQuote}>Try again</button>
      </div>
    )
  }
  if (!problems.length && !stockProblems.length) return null
  return (
    <div className="cart-alert" role="alert">
      <p><strong>Some items need your attention before checkout.</strong> {gone.length ? 'Unavailable items must be removed. ' : ''}{stockProblems.length ? 'Out-of-stock items must be removed or reduced.' : ''}</p>
      {stockProblems.length > 0 && <ul className="cart-alert-list">{stockProblems.map((s) => <li key={`${s.productId}-${s.finish || ''}`}>{stockMessage(s)}</li>)}</ul>}
      {gone.length > 0 && <button className="btn btn-ghost" onClick={() => gone.forEach((l) => remove(l.key))}>Remove unavailable items</button>}
      {fixLink && <Link to="/cart" className="btn btn-ghost">Fix in cart</Link>}
    </div>
  )
}

/** Why the checkout button is not available (or nothing). */
export function CheckoutCta({ onClick, className = '' }) {
  const { canCheckout, quoteState, items, problems, stockProblems } = useCart()
  if (canCheckout) return <Link to="/checkout" className={`btn btn-primary btn-cta block ${className}`} onClick={onClick}>Proceed to checkout <span className="arr" aria-hidden="true">→</span></Link>
  const why = !items.length ? '' : quoteState === 'error' ? 'Prices are unavailable right now.' : (problems.length || stockProblems.length) ? 'Resolve the items marked above to continue.' : 'Updating prices…'
  return (
    <>
      <button className={`btn btn-primary btn-cta block ${className}`} disabled aria-describedby="cta-why">Proceed to checkout <span className="arr" aria-hidden="true">→</span></button>
      {why && <p id="cta-why" className="cp-msg bad" role="status">{why}</p>}
    </>
  )
}

export function DeliveryLabel() {
  const { delivery, shipping } = useCart()
  if (!delivery) return <Skel w={56} h={14} className="inline" />
  if (delivery.toBeConfirmed) return <span className="fig">To be confirmed</span>
  if (shipping === 0) return <span className="fig">Free</span>
  return <Fig v={shipping} />
}

/** Coupon box shared by the drawer and the cart page. Result text comes from the server (POST /cart/quote). */
export function CouponBox({ id = 'coupon', listId }) {
  const { code, savedCode, couponMsg, discount, applyCoupon, removeCoupon } = useCart()
  const [input, setInput] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const apply = async (e) => {
    e.preventDefault()
    setBusy(true)
    const r = await applyCoupon(input)
    setBusy(false)
    setMsg(r)
    if (r.ok) setInput('')
  }
  if (code) {
    return (
      <div className="applied">
        <span><b>{code}</b> applied · you save <Fig v={discount} /></span>
        <button className="link-btn" onClick={() => { removeCoupon(); setMsg(null) }}>Remove</button>
      </div>
    )
  }
  return (
    <>
      <form className="coupon-form" onSubmit={apply}>
        <input id={id} value={input} onChange={(e) => { setInput(e.target.value); setMsg(null) }} placeholder="Coupon code" aria-label="Coupon code" list={listId} autoCapitalize="characters" autoComplete="off" maxLength={40} />
        <button className="btn btn-ghost" type="submit" disabled={busy}>{busy ? 'Checking…' : 'Apply'}</button>
      </form>
      <div aria-live="polite">
        {msg && !msg.ok && <p className="cp-msg bad">{msg.msg}</p>}
        {savedCode && couponMsg && <p className="cp-msg bad">{savedCode}: {couponMsg} <button className="link-btn" onClick={removeCoupon}>Remove</button></p>}
      </div>
    </>
  )
}
