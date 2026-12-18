import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { InvoiceLink, OrderBody, PAYMENT_LABEL, PayBox, PaymentNote, StatusChip, fmtDate } from '../../components/OrderView'
import { Async, EmptyState, ErrorState, Skel } from '../../components/ui/States'
import { Field } from '../../components/ui/Field'
import { useAuth } from '../../context/AuthContext'
import { useQuery } from '../../hooks/useQuery'
import { api, ApiError } from '../../lib/api'
import { inr } from '../../lib/money'
import { useSeo } from '../../lib/seo'
import { authMessage } from '../Login'

export function OrdersList() {
  const [sp, setSp] = useSearchParams()
  const page = Math.max(1, Number(sp.get('page')) || 1)
  const q = useQuery(['orders', page], (signal) => api.get('/me/orders', { query: { page, limit: 8 }, signal }), { staleTime: 10_000 })
  useSeo({ title: 'My orders', noindex: true })

  return (
    <section className="acct-card" aria-labelledby="h-ord">
      <h2 id="h-ord">My orders</h2>
      <Async q={q} compact skeleton={<div role="status" aria-busy="true" aria-label="Loading orders" className="ord-list"><Skel h={110} r="18px" className="fill-w" /><Skel h={110} r="18px" className="fill-w" /></div>}>
        {(d) => (
          <>
            {d.items.length === 0 ? (
              <EmptyState art={false} title="No orders yet" action={<Link to="/shop" className="btn btn-primary">Browse furniture</Link>}>Orders you place while signed in appear here.</EmptyState>
            ) : (
              <ul className="ord-list">
                {d.items.map((o) => (
                  <li key={o.orderNo} className="ord-card">
                    <div className="ord-top">
                      <Link to={`/account/orders/${o.orderNo}`} className="ord-no">{o.orderNo}</Link>
                      <StatusChip status={o.status} />
                    </div>
                    <p className="ord-items">{o.items.slice(0, 3).map((i) => `${i.qty > 1 ? `${i.qty}× ` : ''}${i.name}`).join(', ')}{o.items.length > 3 ? ` +${o.items.length - 3} more` : ''}</p>
                    <div className="ord-meta"><span>{fmtDate(o.placedAt)}</span><span>{PAYMENT_LABEL[o.paymentStatus] || o.paymentStatus}</span><strong>{inr(o.total)}{o.shippingToBeConfirmed ? ' + delivery' : ''}</strong></div>
                  </li>
                ))}
              </ul>
            )}
            {d.totalPages > 1 && (
              <nav className="pager" aria-label="Orders pages">
                <button className="btn btn-ghost" disabled={d.page <= 1} onClick={() => setSp(d.page - 1 > 1 ? { page: d.page - 1 } : {})}>← Newer</button>
                <span>Page {d.page} of {d.totalPages}</span>
                <button className="btn btn-ghost" disabled={d.page >= d.totalPages} onClick={() => setSp({ page: d.page + 1 })}>Older →</button>
              </nav>
            )}
          </>
        )}
      </Async>
      <ClaimOrders />
    </section>
  )
}

/** Attach earlier guest orders. Needs a VERIFIED mobile number (OTP), which depends on WhatsApp being configured on the server. */
function ClaimOrders() {
  const { customer } = useAuth()
  const [step, setStep] = useState('idle') // idle | busy | done | verify | code | off
  const [result, setResult] = useState(null)
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')

  const claim = async () => {
    setStep('busy'); setErr('')
    try {
      const r = await api.post('/me/orders/claim', {})
      setResult(r); setStep('done')
    } catch (e) {
      if (e instanceof ApiError && e.code === 'VERIFICATION_REQUIRED') setStep('verify')
      else { setErr(authMessage(e, "We couldn't check for earlier orders.")); setStep('idle') }
    }
  }
  const sendCode = async () => {
    setStep('busy'); setErr('')
    try { await api.post('/auth/otp/request', { phone: customer.phone, purpose: 'verify_phone' }); setStep('code') } catch (e) {
      if (e instanceof ApiError && e.isNotConfigured) setStep('off'); else { setErr(authMessage(e, "We couldn't send a code.")); setStep('verify') }
    }
  }
  const verify = async (e) => {
    e.preventDefault(); setErr('')
    if (!/^\d{6}$/.test(code)) { setErr('Enter the 6-digit code'); return }
    setStep('busy')
    try { await api.post('/auth/otp/verify', { phone: customer.phone, code, purpose: 'verify_phone' }); setCode(''); await claim() } catch (e2) {
      setErr(e2 instanceof ApiError && e2.status < 500 && !e2.isRateLimited ? 'That code is not right or has expired.' : authMessage(e2)); setCode(''); setStep('code')
    }
  }

  return (
    <div className="claim-box" aria-live="polite">
      <h3>Ordered before as a guest?</h3>
      <p>Attach orders placed with your verified mobile number (+91 {customer?.phone}) to this account.</p>
      {err && <p className="cp-msg bad" role="alert">{err}</p>}
      {step === 'done' && <p className="auth-notice" role="status">{result.claimed ? `Added ${result.claimed} earlier ${result.claimed === 1 ? 'order' : 'orders'} to your account. Refresh the list above to see ${result.claimed === 1 ? 'it' : 'them'}.` : 'No earlier guest orders were found for this number.'}</p>}
      {(step === 'idle' || step === 'done' || step === 'busy') && <button className="btn btn-ghost" onClick={claim} disabled={step === 'busy'}>{step === 'busy' ? 'Checking…' : 'Find my earlier orders'}</button>}
      {step === 'verify' && (
        <div>
          <p>First we need to verify this mobile number. We'll send a code on WhatsApp.</p>
          <button className="btn btn-primary" onClick={sendCode}>Send verification code</button>
        </div>
      )}
      {step === 'code' && (
        <form className="auth-form" onSubmit={verify} noValidate>
          <Field id="claim-code" label="6-digit code" required>
            <input id="claim-code" className="otp-input" inputMode="numeric" maxLength={6} autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} autoFocus />
          </Field>
          <div><button className="btn btn-primary" type="submit">Verify and attach orders</button></div>
        </form>
      )}
      {step === 'off' && <p className="auth-notice" role="status">Mobile verification isn't available yet, so we can't attach earlier guest orders automatically. Orders you place while signed in appear here straight away.</p>}
    </div>
  )
}

export function OrderDetail() {
  const { orderNo } = useParams()
  const q = useQuery(['order', 'me', orderNo], (signal) => api.get(`/me/orders/${encodeURIComponent(orderNo)}`, { signal }), { staleTime: 0 })
  useSeo({ title: `Order ${orderNo}`, noindex: true })
  if (q.loading) return <div role="status" aria-busy="true" aria-label="Loading order"><Skel h={40} w="50%" /><Skel h={260} r="26px" className="fill-w" /></div>
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} title={q.error.status === 404 ? 'We could not find that order' : undefined} />
  const o = q.data
  return (
    <div className="ord-detail">
      <p><Link to="/account/orders" className="link-arrow">← All orders</Link></p>
      <header className="ord-head">
        <div><p className="mono-label">Order</p><h2>{o.orderNo}</h2><p className="acct-muted">Placed {fmtDate(o.placedAt)}{o.deliveryDate ? ` · Delivery ${o.deliveryDate}` : ''}</p></div>
        <StatusChip status={o.status} />
      </header>
      <PaymentNote order={o} />
      <PayBox order={o} />
      <p className="ord-actions"><InvoiceLink order={o} /></p>
      <OrderBody order={o} wide={false} />
    </div>
  )
}
