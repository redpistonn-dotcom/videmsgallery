import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import Steps from '../components/Steps'
import { InvoiceLink, OrderBody, PayBox, PaymentNote, PaymentReturn, StatusChip, fmtDate } from '../components/OrderView'
import { ErrorState, Skel } from '../components/ui/States'
import { Field, fieldAria } from '../components/ui/Field'
import { useAuth } from '../context/AuthContext'
import { useQuery } from '../hooks/useQuery'
import { canPay, fetchOrder, paymentResult, recallOrder, rememberOrder } from '../lib/orders'
import { fmtPhone, isPhone } from '../lib/forms'
import { useSeo } from '../lib/seo'

/** Look an order up by number + mobile (guests). The phone is kept for this tab only and never put in the URL. */
function Lookup({ orderNo: initial = '', error, compact }) {
  const nav = useNavigate()
  const [no, setNo] = useState(initial)
  const [phone, setPhone] = useState('')
  const [err, setErr] = useState({})
  const submit = (e) => {
    e.preventDefault()
    const v = {}
    if (!/^VG-\d{8}-[A-Za-z0-9]{4}$/.test(no.trim())) v.no = 'Enter the order number, e.g. VG-20260101-AB12'
    if (!isPhone(phone)) v.phone = 'Enter the 10-digit mobile number used for the order'
    setErr(v)
    if (Object.keys(v).length) { document.getElementById(v.no ? 'trk-no' : 'trk-phone')?.focus(); return }
    rememberOrder(no.trim().toUpperCase(), phone)
    nav(`/order/${no.trim().toUpperCase()}`)
  }
  return (
    <form className={`auth-form track-form ${compact ? 'compact' : ''}`} onSubmit={submit} noValidate>
      {error && <p className="auth-error" role="alert">{error}</p>}
      <Field id="trk-no" label="Order number" required error={err.no}><input {...fieldAria('trk-no', err.no)} value={no} onChange={(e) => setNo(e.target.value.toUpperCase())} autoCapitalize="characters" autoComplete="off" maxLength={16} /></Field>
      <Field id="trk-phone" label="Mobile number used for the order" required error={err.phone}><input {...fieldAria('trk-phone', err.phone)} value={phone} onChange={(e) => setPhone(fmtPhone(e.target.value))} type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" /></Field>
      <div><button className="btn btn-primary" type="submit">Find my order</button></div>
    </form>
  )
}

export function Track() {
  useSeo({ title: 'Track your order', noindex: true })
  const { isAuthed } = useAuth()
  return (
    <main className="wrap acct-page narrow-page">
      <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link><span>/</span><span>Track your order</span></nav>
      <header className="shop-head"><h1>Track your order</h1></header>
      <section className="acct-card">
        <p className="acct-muted">Enter your order number and the mobile number you gave when ordering.{isAuthed ? <> Or open it from <Link to="/account/orders">My orders</Link>.</> : <> Have an account? <Link to="/login" state={{ from: '/account/orders' }}>Sign in</Link> to see all your orders.</>}</p>
        <Lookup />
      </section>
    </main>
  )
}

const WATCH_TRIES = 15 // about a minute of polling after "success" / "pending" from the payment page
const WATCH_MS = 4000

export default function Order() {
  const { orderNo: raw } = useParams()
  const orderNo = raw.toUpperCase()
  const loc = useLocation()
  const nav = useNavigate()
  const { isAuthed, loading: authLoading } = useAuth()
  const phone = recallOrder(orderNo)
  const ready = !authLoading && (isAuthed || !!phone)
  const q = useQuery(['order', orderNo, isAuthed ? 'me' : phone], (signal) => fetchOrder(orderNo, { phone, signedIn: isAuthed, signal }), { enabled: ready, staleTime: 0 })
  const [copied, setCopied] = useState(false)
  // ?payment=… from the payment page: read once, then dropped from the URL so a reload or a shared link never repeats it
  const [ret] = useState(() => paymentResult(loc.search))
  const [tries, setTries] = useState(0)
  useEffect(() => { if (paymentResult(loc.search)) nav({ pathname: loc.pathname, hash: loc.hash }, { replace: true, state: loc.state }) }, [loc, nav])
  const o0 = q.data
  const watching = (ret === 'success' || ret === 'pending') && !!o0 && o0.paymentStatus === 'pending' && tries < WATCH_TRIES
  const { refetch } = q
  useEffect(() => {
    if (!watching) return undefined
    const t = setTimeout(() => { refetch(); setTries((n) => n + 1) }, WATCH_MS)
    return () => clearTimeout(t)
  }, [watching, tries, refetch])
  useSeo({ title: `Order ${orderNo}`, noindex: true })

  const copy = async () => {
    try { await navigator.clipboard.writeText(orderNo) } catch { /* clipboard blocked */ }
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  if (authLoading || (ready && q.loading)) {
    return <main className="wrap cart-page order-page" role="status" aria-busy="true" aria-label="Loading your order"><Skel w="40%" h={44} /><Skel w="100%" h={260} r="26px" className="fill-w" /></main>
  }
  if (!ready) {
    return (
      <main className="wrap acct-page narrow-page">
        <header className="shop-head"><h1>Find your order</h1></header>
        <section className="acct-card"><p className="acct-muted">To keep your order private, enter the mobile number used for order <strong>{orderNo}</strong>.</p><Lookup orderNo={orderNo} compact /></section>
      </main>
    )
  }
  if (q.error) {
    const nf = q.error.status === 404
    return (
      <main className="wrap acct-page narrow-page">
        {nf ? (
          <section className="acct-card"><h1 className="serif">We couldn't find that order</h1><p className="acct-muted">Check the order number and the mobile number you used when ordering.</p><Lookup orderNo={orderNo} compact error={isAuthed ? 'It is not on this account. If you ordered as a guest, enter the mobile number used.' : undefined} /></section>
        ) : <ErrorState error={q.error} onRetry={q.refetch} />}
      </main>
    )
  }

  const o = q.data
  const fresh = !!loc.state?.fresh
  const pending = o.paymentStatus === 'pending'
  const confirming = (ret === 'success' || ret === 'pending') && pending
  const showReturn = !!ret && !['paid', 'refunded', 'partially_refunded'].includes(o.paymentStatus)
  return (
    <main className="wrap cart-page order-page">
      {fresh && <Steps current={4} />}
      <div className="ok-head">
        <span className={`ok-tick ${pending ? 'wait' : ''}`} aria-hidden="true"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5 9-10" /></svg></span>
        <p className="eyebrow"><i /> {fresh ? 'Order placed' : 'Your order'}</p>
        <h1>{fresh ? <>Thank you, <em>{o.customer.name.split(' ')[0]}.</em></> : <>Order <em>{o.orderNo}</em></>}</h1>
        <p className="oid">Order ID <strong>{o.orderNo}</strong> · <span className="oid-date">{fmtDate(o.placedAt)}</span></p>
        <p><StatusChip status={o.status} /></p>
        <div className="t-actions no-print">
          <button className="btn btn-ghost" onClick={copy} aria-live="polite">{copied ? 'Copied ✓' : 'Copy order ID'}</button>
          <button className="btn btn-ghost" onClick={() => window.print()}>Print / save PDF</button>
          <InvoiceLink order={o} />
        </div>
        {showReturn ? <PaymentReturn result={ret} order={o} watching={watching} onCheck={() => { setTries(0); q.refetch() }} /> : <PaymentNote order={o} />}
        {!confirming && <PayBox order={o} phone={phone} initial={fresh ? loc.state?.pay : undefined} retry={ret === 'failed'} />}
      </div>

      <OrderBody order={o} />
      <section className="next-steps">
        <h2 className="sub">What happens next</h2>
        <ol className="steps">
          <li><b>1</b><span>{canPay(o) ? 'Pay online above, or our team contacts you to confirm your order and arrange payment.' : pending ? 'Our team contacts you to confirm your order and complete payment.' : 'We confirm your order on WhatsApp.'}</span></li>
          <li><b>2</b><span>{o.zone === 'outside' ? 'We arrange delivery to your location and confirm the charge with you.' : 'We schedule delivery and assembly with you.'}</span></li>
          <li><b>3</b><span>Your furniture is delivered and assembled by our team.</span></li>
        </ol>
      </section>
    </main>
  )
}
