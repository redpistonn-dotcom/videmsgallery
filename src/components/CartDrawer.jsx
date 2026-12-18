import { useEffect, useRef, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import FurnitureArt from './FurnitureArt'
import { CartAlert, CheckoutCta, CouponBox, DeliveryLabel, Fig, FreeNote, LineIssue, LineThumb, comboLines, lineMeta, lineName } from './CartParts'
import { useCart } from '../context/CartContext'

// true on narrow phones, where the drawer footer folds the coupon field and the price breakdown
const NARROW = '(max-width: 480px)'
const useNarrow = () => useSyncExternalStore(
  (cb) => { const m = window.matchMedia(NARROW); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb) },
  () => window.matchMedia(NARROW).matches,
  () => false,
)

export default function CartDrawer() {
  const { open, setOpen, lines, qty, remove, subtotal, discount, total, totalNote, code, couponMsg } = useCart()
  const closeRef = useRef(null)
  const asideRef = useRef(null)
  const narrow = useNarrow()
  const lastFocus = useRef(null)

  // Esc closes and Tab stays inside; focus moves into the drawer on open and returns to the trigger on close.
  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false)
      if (e.key === 'Tab') {
        const f = asideRef.current?.querySelectorAll('button:not(:disabled), a[href], input, summary')
        if (!f?.length) return
        const first = f[0]; const last = f[f.length - 1]
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, setOpen])

  useEffect(() => {
    if (open) {
      lastFocus.current = document.activeElement
      const t = setTimeout(() => closeRef.current?.focus({ preventScroll: true }), 60)
      return () => clearTimeout(t)
    }
    if (lastFocus.current instanceof HTMLElement) { lastFocus.current.focus(); lastFocus.current = null }
    return undefined
  }, [open])

  return (
    <>
      <div className={`scrim ${open ? 'show' : ''}`} onClick={() => setOpen(false)} />
      <aside ref={asideRef} className={`drawer ${open ? 'open' : ''}`} inert={!open} role="dialog" aria-modal="true" aria-label="Shopping cart">
        <div className="drawer-head">
          <h2 ref={closeRef} tabIndex={-1}>Your cart</h2>
          <button className="icon-btn" onClick={() => setOpen(false)} aria-label="Close cart">✕</button>
        </div>

        {lines.length === 0 ? (
          <div className="drawer-empty">
            <div className="empty-art" aria-hidden="true"><FurnitureArt kind="sofa" tone="#7B1E2E" /></div>
            <p className="serif">Your cart is empty</p>
            <p>Browse our collections and add pieces you love.</p>
            <button className="btn btn-primary" onClick={() => setOpen(false)}>Continue shopping</button>
          </div>
        ) : (
          <>
            <FreeNote />
            <div className="drawer-alert"><CartAlert /></div>
            <ul className="cart-list">
              {lines.map((l) => (
                <li key={l.key}>
                  <LineThumb l={l} />
                  <div className="cart-info">
                    <h3>{lineName(l)}</h3>
                    {lineMeta(l) && <p className="mono-label">{lineMeta(l)}</p>}
                    {comboLines(l) && <ul className="cart-lines">{comboLines(l).map((x) => <li key={x}>{x}</li>)}</ul>}
                    <LineIssue l={l} />
                    <div className="qty-row">
                      <div className="qty" role="group" aria-label={`Quantity of ${lineName(l)}`}>
                        <button onClick={() => qty(l.key, -1)} aria-label="Decrease quantity" disabled={l.qty <= 1}>−</button>
                        <span aria-live="polite">{l.qty}</span>
                        <button onClick={() => qty(l.key, 1)} aria-label="Increase quantity" disabled={l.qty >= 20}>+</button>
                      </div>
                      <strong>{l.q ? <Fig v={l.q.lineTotal} /> : l.problem ? '—' : <Fig v={null} />}</strong>
                    </div>
                    <button className="link-btn" onClick={() => remove(l.key)}>Remove</button>
                  </div>
                </li>
              ))}
            </ul>

            <div className="drawer-foot">
              {narrow && !code ? (
                <details className="cp-fold" open={!!couponMsg || undefined}>
                  <summary>Have a coupon?</summary>
                  <CouponBox id="coupon-drawer" />
                </details>
              ) : <CouponBox id="coupon-drawer" />}

              {narrow ? (
                <details className="sum-fold">
                  <summary className="sum total"><span>Total</span><span><Fig v={total} /> <i aria-hidden="true">▾</i></span></summary>
                  <div className="sum"><span>Subtotal</span><Fig v={subtotal} /></div>
                  {discount > 0 && <div className="sum disc"><span>Coupon discount</span><Fig v={discount} signedNeg /></div>}
                  <div className="sum"><span>Delivery</span><DeliveryLabel /></div>
                </details>
              ) : (
                <>
                  <div className="sum"><span>Subtotal</span><Fig v={subtotal} /></div>
                  {discount > 0 && <div className="sum disc"><span>Coupon discount</span><Fig v={discount} signedNeg /></div>}
                  <div className="sum"><span>Delivery</span><DeliveryLabel /></div>
                  <div className="sum total"><span>Total</span><Fig v={total} /></div>
                </>
              )}
              {totalNote && <p className="fine" role="note">{totalNote}</p>}
              <CheckoutCta onClick={() => setOpen(false)} />
              <Link to="/cart" className="link-arrow center" onClick={() => setOpen(false)}>View full cart</Link>
              <p className="fine">Exact delivery charges are confirmed at checkout.</p>
            </div>
          </>
        )}
      </aside>
    </>
  )
}
