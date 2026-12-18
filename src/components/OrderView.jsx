import { useState } from 'react'
import { Link } from 'react-router-dom'
import { inr } from '../lib/money'
import { canPay, invoiceReady, startPayment } from '../lib/orders'

export const STATUS_LABEL = {
  pending_payment: 'Order placed · payment pending',
  confirmed: 'Confirmed',
  processing: 'Being prepared',
  packed: 'Packed',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
}
export const PAYMENT_LABEL = { pending: 'Payment pending', paid: 'Paid', failed: 'Payment failed', refunded: 'Refunded', partially_refunded: 'Partly refunded' }
export const statusTone = (s) => (['delivered', 'confirmed'].includes(s) ? 'ok' : ['cancelled', 'refunded'].includes(s) ? 'bad' : s === 'pending_payment' ? 'wait' : 'go')

export const fmtDate = (d) => (d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '')

export const StatusChip = ({ status }) => <span className={`ochip ${statusTone(status)}`}>{STATUS_LABEL[status] || status}</span>

/** What the money status means, in plain words. Never says "paid" unless the server did. */
export function PaymentNote({ order }) {
  if (order.paymentStatus === 'paid' && order.paymentProvider === 'mock') return <p className="pay-note ok" role="status"><strong>Simulated test payment completed.</strong> No money was charged.</p>
  if (order.paymentStatus === 'paid') return <p className="pay-note ok" role="status"><strong>Payment received.</strong> Thank you.</p>
  if (order.paymentStatus === 'pending' && order.status === 'pending_payment') {
    return (
      <p className="pay-note" role="status">
        <strong>Payment pending.</strong> Your order is placed and your items are reserved, but <strong>no payment has been taken</strong> yet.
      </p>
    )
  }
  if (order.paymentStatus === 'failed') return <p className="pay-note bad" role="status"><strong>Payment not completed.</strong> The last payment attempt did not go through. {canPay(order) ? 'You can try again below.' : 'Please contact us.'}</p>
  if (order.paymentStatus === 'refunded' || order.paymentStatus === 'partially_refunded') return <p className="pay-note" role="status"><strong>{PAYMENT_LABEL[order.paymentStatus]}.</strong> Refunds reach your account in the time your bank takes.</p>
  return null
}

/**
 * Back from the payment page (?payment=…). Only what the server knows is shown: "success" in the URL is never taken as "paid".
 * watching = still polling the order; the page passes it while the payment is being confirmed.
 */
export function PaymentReturn({ result, order, watching, onCheck }) {
  if (!result || order.paymentStatus === 'paid' || order.paymentStatus === 'refunded' || order.paymentStatus === 'partially_refunded') return null
  if (result === 'failed' || order.paymentStatus === 'failed') {
    return <p className="pay-note bad" role="alert"><strong>The payment didn't go through.</strong> Your order is still saved. You can try again below, or our team will contact you.</p>
  }
  if (watching) {
    return <p className="pay-note" role="status"><strong>We are confirming your payment.</strong> This usually takes less than a minute and this page updates by itself. Please don't pay again.</p>
  }
  return (
    <div className="pay-note" role="status">
      <p><strong>Your payment is still being confirmed.</strong> If money left your account, this order shows as paid as soon as the bank confirms it. Please don't pay again; our team will contact you if anything is needed.</p>
      {onCheck && <p><button className="link-btn" onClick={onCheck}>Check again</button></p>}
    </div>
  )
}

/** "Pay now" for an order still waiting for its payment. 501 from the server = online payment is not set up yet (said plainly). */
export function PayBox({ order, phone, initial, retry = false }) {
  const [s, setS] = useState(() => (initial === 'unavailable' ? { state: 'unavailable' } : initial === 'error' ? { state: 'error', message: "We couldn't open the payment page. Please try again." } : { state: 'idle' }))
  if (!canPay(order)) return null
  const go = async () => {
    setS({ state: 'busy' })
    const r = await startPayment(order.orderNo, phone || order.customer?.phone)
    if (r.state === 'redirect') { window.location.assign(r.url); return } // stays "busy" while the browser leaves
    setS(r)
  }
  const total = inr(order.totals?.total)
  return (
    <section className="pay-box no-print" aria-labelledby="pay-h">
      <h2 id="pay-h">{retry || order.paymentStatus === 'failed' ? 'Try the payment again' : 'Complete your payment'}</h2>
      {s.state === 'unavailable' ? (
        <p className="pay-note" role="status"><strong>Online payment is not available yet.</strong> Nothing has been charged. Our team will contact you to complete the payment.</p>
      ) : (
        <>
          <p>Continue to the configured payment page to complete payment of {total}. You will return here when it's done.</p>
          {s.state === 'error' && <p className="pay-note bad" role="alert">{s.message}</p>}
          <button className="btn btn-primary btn-cta" onClick={go} disabled={s.state === 'busy'} aria-busy={s.state === 'busy' || undefined}>
            {s.state === 'busy' ? <><i className="spin" /> Opening the payment page…</> : <>Pay {total} now</>}
          </button>
        </>
      )}
    </section>
  )
}

/** Link to the printable GST invoice, once the order has one. */
export function InvoiceLink({ order, className = 'btn btn-ghost' }) {
  if (!invoiceReady(order)) return null
  return <Link to={`/order/${order.orderNo}/invoice`} className={`${className} inv-link`}>View tax invoice</Link>
}

/** Shared by the confirmation page and the account order detail. */
export function OrderBody({ order: o, wide = true }) {
  const a = o.address
  return (
    <div className={`co-grid ${wide ? '' : 'narrow'}`}>
      <section>
        <h2 className="sub">Items</h2>
        <ul className="cp-list order-list">
          {o.items.map((i, k) => (
            <li key={`${i.name}-${k}`}>
              <div className="cart-thumb plain" aria-hidden="true"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round"><path d="M3 8l9-5 9 5v8l-9 5-9-5z" /><path d="M3 8l9 5 9-5M12 13v8" /></svg></div>
              <div className="cp-main">
                <h3>{i.name}</h3>
                {i.meta && <p className="mono-label">{i.meta}</p>}
                {i.lines && <ul className="cart-lines">{i.lines.map((l) => <li key={l}>{l}</li>)}</ul>}
                <span className="cp-qty">Qty {i.qty} · {inr(i.unitPrice)} each</span>
              </div>
              <strong className="cp-price">{inr(i.lineTotal)}</strong>
            </li>
          ))}
        </ul>

        {o.timeline?.length > 0 && (
          <>
            <h2 className="sub">Progress</h2>
            <ol className="timeline">
              {o.timeline.map((t, k) => <li key={k}><b aria-hidden="true" /><span><strong>{STATUS_LABEL[t.to] || t.to}</strong><small>{fmtDate(t.at)}</small></span></li>)}
            </ol>
          </>
        )}
      </section>

      <aside className="co-summary" aria-label="Order totals">
        <h2>Delivering to</h2>
        <address>
          <strong>{o.customer.name}</strong><br />
          {a.line1}{a.line2 && <>, {a.line2}</>}<br />
          {a.landmark && <>Near {a.landmark}<br /></>}
          {a.city}, {a.state} — {a.pincode}<br />
          +91 {o.customer.phone}
        </address>
        <div className="sum"><span>Subtotal</span><span>{inr(o.totals.subtotal)}</span></div>
        {o.totals.discount > 0 && <div className="sum disc"><span>{o.totals.coupon ? `${o.totals.coupon} discount` : 'Discount'}</span><span>−{inr(o.totals.discount)}</span></div>}
        <div className="sum"><span>Delivery</span><span>{o.totals.shippingToBeConfirmed ? 'To be confirmed' : o.totals.shipping === 0 ? 'Free' : inr(o.totals.shipping)}</span></div>
        <div className="sum total"><span>Total</span><span>{inr(o.totals.total)}</span></div>
        {o.totals.shippingToBeConfirmed && <p className="fine">Delivery charge for your area is confirmed by our team and is not in this total.</p>}
        <Link to="/shop" className="btn btn-primary block">Continue shopping</Link>
      </aside>
    </div>
  )
}
