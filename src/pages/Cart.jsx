import { Link } from 'react-router-dom'
import Steps from '../components/Steps'
import { EmptyState } from '../components/ui/States'
import { CartAlert, CheckoutCta, CouponBox, DeliveryLabel, Fig, FreeNote, LineIssue, LineThumb, comboLines, lineMeta, lineName } from '../components/CartParts'
import { useCart } from '../context/CartContext'
import { useSeo } from '../lib/seo'

export default function Cart() {
  const { lines, qty, remove, count } = useCart()
  useSeo({ title: 'Your cart', noindex: true })

  if (!lines.length) {
    return (
      <main className="wrap shop">
        <EmptyState title="Your cart is empty" action={<Link to="/shop" className="btn btn-primary">Browse furniture</Link>}>Add pieces you love and they'll appear here.</EmptyState>
      </main>
    )
  }

  return (
    <main className="wrap cart-page">
      <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link><span>/</span><span>Cart</span></nav>
      <Steps current={1} />
      <header className="shop-head"><h1>Your cart</h1><p>{count} {count === 1 ? 'item' : 'items'}</p></header>

      <div className="co-grid">
        <section aria-labelledby="cart-items-h">
          <h2 id="cart-items-h" className="sr-only">Items in your cart</h2>
          <CartAlert />
          <FreeNote flat />
          <ul className="cp-list">
            {lines.map((l) => (
              <li key={l.key} className={l.problem || l.stock ? 'has-issue' : ''}>
                <LineThumb l={l} />
                <div className="cp-main">
                  <h3>{lineName(l)}</h3>
                  {lineMeta(l) && <p className="mono-label">{lineMeta(l)}</p>}
                  {comboLines(l) && <ul className="cart-lines">{comboLines(l).map((x) => <li key={x}>{x}</li>)}</ul>}
                  <LineIssue l={l} />
                  <button className="link-btn" onClick={() => remove(l.key)}>Remove</button>
                </div>
                <div className="qty" role="group" aria-label={`Quantity of ${lineName(l)}`}>
                  <button onClick={() => qty(l.key, -1)} aria-label="Decrease quantity" disabled={l.qty <= 1}>−</button>
                  <span aria-live="polite">{l.qty}</span>
                  <button onClick={() => qty(l.key, 1)} aria-label="Increase quantity" disabled={l.qty >= 20}>+</button>
                </div>
                <strong className="cp-price">{l.q ? <Fig v={l.q.lineTotal} /> : l.problem ? '—' : <Fig v={null} />}</strong>
              </li>
            ))}
          </ul>
          <Link to="/shop" className="link-arrow">← Continue shopping</Link>
        </section>

        <Summary cta={<CheckoutCta />} />
      </div>
    </main>
  )
}

/** Order summary: every figure is the server's quote. `children` renders extra rows/items above the coupon. */
export function Summary({ cta, children, withCoupon = true, deliveryOverride }) {
  const { subtotal, discount, total, totalNote, code } = useCart()
  return (
    <aside className="co-summary" aria-label="Order summary">
      <h2>Order summary</h2>
      {children}
      {withCoupon ? <CouponBox id="coupon-sum" /> : code && <p className="applied"><span><b>{code}</b> applied</span><Link to="/cart" className="link-btn">Change in cart</Link></p>}
      <div className="sum"><span>Subtotal</span><Fig v={subtotal} /></div>
      {discount > 0 && <div className="sum disc"><span>Coupon discount</span><Fig v={discount} signedNeg /></div>}
      <div className="sum"><span>Delivery</span>{deliveryOverride || <DeliveryLabel />}</div>
      <div className="sum total"><span>Total</span><Fig v={total} /></div>
      {totalNote && <p className="fine" role="note">{totalNote}</p>}
      {cta}
      <p className="fine">Inclusive of all taxes.</p>
    </aside>
  )
}
