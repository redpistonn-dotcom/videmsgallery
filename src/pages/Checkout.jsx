import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Steps from '../components/Steps'
import AddressMapPicker from '../components/AddressMapPicker'
import { Summary } from './Cart'
import { CartAlert, Fig, LineThumb, lineName } from '../components/CartParts'
import { Field, fieldAria } from '../components/ui/Field'
import { EmptyState } from '../components/ui/States'
import { useToast } from '../components/ui/Toast'
import { AddressLines, useAddresses } from './account/Addresses'
import { useCart } from '../context/CartContext'
import { useAuth } from '../context/AuthContext'
import { useQuery } from '../hooks/useQuery'
import { useSettings, deliveryRule } from '../hooks/useShop'
import { api, ApiError, fieldErrors } from '../lib/api'
import { track } from '../lib/analytics'
import { STATES, cleanPhone, fmtPhone, fmtPin, isPin, mapServerErrors, validateCheckout } from '../lib/forms'
import { inr } from '../lib/money'
import { buildOrderBody, placeOrder, rememberOrder, startPayment } from '../lib/orders'
import { checkDelivery } from '../lib/shop'
import { useSeo } from '../lib/seo'

const DRAFT = 'videm-checkout'
const blank = { name: '', phone: '', email: '', line1: '', line2: '', landmark: '', city: '', state: '', pincode: '', location: null, zone: 'in', notes: '', whatsappOptIn: true }

// API field path -> form control id
const PATHS = { 'customer.name': 'name', 'customer.phone': 'phone', 'customer.email': 'email', 'address.line1': 'line1', 'address.line2': 'line2', 'address.landmark': 'landmark', 'address.city': 'city', 'address.state': 'state', 'address.pincode': 'pincode', notes: 'notes', zone: 'zone' }

export default function Checkout() {
  const cart = useCart()
  const toast = useToast()
  const { items, lines, code, clear, removeCoupon, canCheckout, setShipTo, retryQuote } = cart
  const { isAuthed, customer, loading: authLoading } = useAuth()
  const nav = useNavigate()
  const rule = deliveryRule(useSettings().data)
  const addrQ = useAddresses(isAuthed)
  const [f, setF] = useState(blank)
  const [sel, setSel] = useState(null) // saved address id | 'new' (signed in only)
  const [saveAddr, setSaveAddr] = useState(true)
  const [touched, setTouched] = useState({})
  const [tried, setTried] = useState(false)
  const [serverErr, setServerErr] = useState({})
  const [alert, setAlert] = useState(null) // { title, text, items? }
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const alertRef = useRef(null)
  useSeo({ title: 'Checkout', noindex: true })

  const saved = addrQ.data || []
  // signed in: preselect the default saved address; with none saved, show the form prefilled from the profile
  useEffect(() => {
    if (!isAuthed || sel || addrQ.loading) return
    if (saved.length) setSel((saved.find((a) => a.isDefault) || saved[0]).id)
    else {
      setSel('new')
      setF((s) => ({ ...s, name: s.name || customer?.name || '', phone: s.phone || fmtPhone(customer?.phone || ''), email: s.email || customer?.email || '' }))
    }
  }, [isAuthed, sel, addrQ.loading, saved.length]) // eslint-disable-line react-hooks/exhaustive-deps
  const usingSaved = isAuthed && sel && sel !== 'new'
  const addr = usingSaved ? saved.find((a) => a.id === sel) : null

  // Remove address details from older guest-checkout drafts now that checkout requires an account.
  useEffect(() => { try { localStorage.removeItem(DRAFT) } catch { /* storage blocked */ } }, [])
  useEffect(() => { if (items.length) track('begin_checkout', { props: { lines: items.length } }) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- delivery area: by pincode when the server knows it, otherwise the manual in/out choice -------------------------------
  const pin = usingSaved ? addr?.pincode : f.pincode
  const dz = useQuery(['delivery', pin], (signal) => checkDelivery(pin, undefined, signal), { enabled: isPin(pin), staleTime: 5 * 60_000 })
  const mapped = dz.data?.zoneSource === 'pincode'
  const unserviceable = mapped && dz.data.serviceable === false
  const manual = !mapped
  useEffect(() => { setShipTo({ pincode: isPin(pin) ? pin : '', zone: isPin(pin) && manual ? f.zone : '' }) }, [pin, manual, f.zone, setShipTo])
  useEffect(() => () => setShipTo({ pincode: '', zone: '' }), [setShipTo])

  const errors = usingSaved ? {} : { ...validateCheckout(f) }
  const all = { ...errors, ...serverErr }
  const show = (k) => ((tried || touched[k]) && errors[k]) || serverErr[k]
  const set = (k) => (e) => {
    const v = k === 'pincode' ? fmtPin(e.target.value) : k === 'phone' ? fmtPhone(e.target.value) : e.target.value
    setF({ ...f, [k]: v })
    if (serverErr[k]) setServerErr(({ [k]: _drop, ...rest }) => rest)
  }
  const okf = (k) => !!f[k] && !all[k] && (tried || touched[k])
  const aria = (k) => ({ ...fieldAria(k, show(k)), onBlur: () => setTouched((t) => ({ ...t, [k]: true })) })

  if (!items.length && !busy) {
    return (
      <main className="wrap shop"><EmptyState art={false} title="Nothing to check out" action={<Link to="/shop" className="btn btn-primary">Browse furniture</Link>}>Your cart is empty.</EmptyState></main>
    )
  }

  const fail = (title, text, list, cart = true) => { setAlert({ title, text, list, cart }); setTimeout(() => alertRef.current?.focus(), 0) }

  const place = async (e) => {
    e.preventDefault()
    if (lock.current) return
    setTried(true)
    setAlert(null)
    const keys = Object.keys(errors)
    if (keys.length) { document.getElementById(keys[0])?.focus(); return }
    if (isAuthed && !usingSaved && !sel) return
    if (!canCheckout) { fail('Your cart needs attention', 'Prices are still updating, or an item is unavailable. Review your cart, then try again.'); return }
    if (unserviceable) { fail('We cannot deliver here yet', `We do not deliver to ${pin} yet. Please use a different address.`); return }
    lock.current = true
    setBusy(true)
    const phoneForPay = usingSaved ? addr.phone : cleanPhone(f.phone)
    try {
      const body = buildOrderBody({
        items, code,
        contact: usingSaved ? null : { name: f.name, phone: f.phone, email: f.email },
        address: usingSaved ? null : f,
        addressId: usingSaved ? addr.id : undefined,
        zone: isPin(pin) && manual ? f.zone : undefined,
        notes: f.notes,
        whatsappOptIn: isAuthed ? undefined : f.whatsappOptIn,
      })
      const order = await placeOrder(body)
      // best effort: keep a new address for next time
      if (isAuthed && !usingSaved && saveAddr) api.post('/me/addresses', { label: 'Home', name: f.name.trim(), phone: cleanPhone(f.phone), line1: f.line1.trim(), line2: f.line2.trim() || null, landmark: f.landmark.trim() || null, city: f.city.trim(), state: f.state, pincode: f.pincode, location: f.location, isDefault: !saved.length }).catch(() => toast.push("Your order was placed, but we couldn't save this address. You can add it later under My addresses.", { tone: 'error' }))
      if (!isAuthed) rememberOrder(order.orderNo, phoneForPay)
      try { localStorage.removeItem(DRAFT) } catch { /* ignore */ }
      clear()
      const pay = await startPayment(order.orderNo, phoneForPay) // 501 today: stays "payment pending"
      if (pay.state === 'redirect') { window.location.assign(pay.url); return }
      nav(`/order/${order.orderNo}`, { replace: true, state: { fresh: true, order, pay: pay.state } })
    } catch (err) {
      lock.current = false
      setBusy(false)
      if (!(err instanceof ApiError)) return fail('Something went wrong', 'We could not place your order. Please try again.')
      const d = err.details
      if (err.code === 'INSUFFICIENT_STOCK') {
        retryQuote()
        return fail('Some items are no longer in stock', 'Nothing was charged and no order was placed. Please adjust your cart.', Array.isArray(d) ? d.map((x) => (x.available > 0 ? `${x.name}: only ${x.available} left (you have ${x.requested})` : `${x.name}: out of stock`)) : undefined)
      }
      if (err.code === 'CART_INVALID') { retryQuote(); return fail('Some items are no longer available', 'No order was placed. Please remove the unavailable items from your cart.', Array.isArray(d) ? d.map((x) => x.message) : undefined) }
      if (err.code === 'COUPON_INVALID') { removeCoupon(); retryQuote(); return fail('Your coupon could not be applied', `${err.message}. We removed it so you can continue without it.`) }
      if (err.code === 'NOT_SERVICEABLE') return fail('We cannot deliver here yet', 'We do not deliver to this area yet. Please use a different address.')
      if (err.code === 'ADDRESS_REQUIRED') return fail('Choose a delivery address', 'Select a saved address or enter a new one.')
      if (err.status === 400) {
        const mapped = mapServerErrors(fieldErrors(err), PATHS)
        if (Object.keys(mapped).length) { setServerErr(mapped); setTried(true); setTimeout(() => document.getElementById(Object.keys(mapped)[0])?.focus(), 0); return fail('Please check the highlighted fields', 'Some details were not accepted.', undefined, false) }
      }
      if (err.isRateLimited) return fail('Too many attempts', 'Please wait a minute and try again. Your cart is safe.')
      if (err.isNetwork) return fail("We couldn't reach the shop", "Your cart is saved. If you're not sure the order went through, check Track your order before placing it again.")
      return fail('We could not place your order', err.message)
    }
  }

  const errList = Object.entries(errors)
  const zoneText = mapped ? dz.data : null

  return (
    <main className="wrap cart-page">
      <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link><span>/</span><Link to="/cart">Cart</Link><span>/</span><span>Checkout</span></nav>
      <Steps current={2} />
      <header className="shop-head"><h1>Checkout</h1><p>Delivery details</p></header>

      <form className="co-grid" onSubmit={place} noValidate>
        <div className="co-form">
          {alert && (
            <div className="err-sum" role="alert" tabIndex={-1} ref={alertRef}>
              <strong>{alert.title}</strong>
              <p>{alert.text}</p>
              {alert.list && <ul>{alert.list.map((l) => <li key={l}>{l}</li>)}</ul>}
              {alert.cart && <Link to="/cart" className="link-arrow">Review your cart →</Link>}
            </div>
          )}
          {tried && errList.length > 0 && (
            <div className="err-sum" role="alert">
              <strong>Please fix {errList.length} {errList.length === 1 ? 'field' : 'fields'}:</strong>
              <ul>{errList.map(([k, m]) => <li key={k}><a href={`#${k}`} onClick={(e) => { e.preventDefault(); document.getElementById(k)?.focus() }}>{m}</a></li>)}</ul>
            </div>
          )}
          <CartAlert fixLink />

          {isAuthed && (
            <fieldset>
              <legend>1 · Delivery address</legend>
              {addrQ.loading || authLoading ? <p className="acct-muted" role="status">Loading your saved addresses…</p> : (
                <div className="addr-pick" role="radiogroup" aria-label="Saved addresses">
                  {saved.map((a) => (
                    <label key={a.id} className={`addr-opt ${sel === a.id ? 'on' : ''}`}>
                      <input type="radio" name="addr" checked={sel === a.id} onChange={() => { setSel(a.id); setAlert(null) }} />
                      <span><strong>{a.label}{a.isDefault ? ' · Default' : ''}</strong><AddressLines a={a} /></span>
                    </label>
                  ))}
                  <label className={`addr-opt ${sel === 'new' ? 'on' : ''}`}>
                    <input type="radio" name="addr" checked={sel === 'new'} onChange={() => { setSel('new'); setF((s) => ({ ...s, name: s.name || customer?.name || '', phone: s.phone || fmtPhone(customer?.phone || ''), email: s.email || customer?.email || '' })) }} />
                    <span><strong>Use a new address</strong><small>Enter the details below</small></span>
                  </label>
                </div>
              )}
              {saved.length > 0 && <p className="fine left"><Link to="/account/addresses">Manage saved addresses</Link></p>}
              {usingSaved && addr?.location
                ? <AddressMapPicker location={addr.location} readOnly />
                : usingSaved && <p className="fine left">No map pin is saved for this address. <Link to="/account/addresses">Edit it in your account</Link> to add one.</p>}
            </fieldset>
          )}

          {(!isAuthed || sel === 'new') && (
            <>
              <fieldset>
                <legend>{isAuthed ? '2' : '1'} · Contact</legend>
                <div className="fld-row">
                  <Field id="name" label="Full name" required error={show('name')} ok={okf('name')}><input {...aria('name')} value={f.name} onChange={set('name')} autoComplete="name" maxLength={100} /></Field>
                  <Field id="phone" label="Mobile number" required error={show('phone')} ok={okf('phone')} hint="We'll send order updates on WhatsApp">
                    <input {...aria('phone')} value={f.phone} onChange={set('phone')} type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" />
                  </Field>
                </div>
                <Field id="email" label="Email (optional)" error={show('email')} ok={okf('email')} hint="For your invoice">
                  <input {...aria('email')} value={f.email} onChange={set('email')} type="email" autoComplete="email" />
                </Field>
                {!isAuthed && <label className="check-row"><input type="checkbox" checked={f.whatsappOptIn} onChange={(e) => setF({ ...f, whatsappOptIn: e.target.checked })} /> <span>Send me order updates on WhatsApp</span></label>}
              </fieldset>

              <fieldset>
                <legend>{isAuthed ? '3' : '2'} · Delivery address</legend>
                <Field id="line1" label="House / flat no. and street" required error={show('line1')} ok={okf('line1')}><input {...aria('line1')} value={f.line1} onChange={set('line1')} autoComplete="address-line1" maxLength={200} /></Field>
                <div className="fld-row">
                  <Field id="line2" label="Area / locality"><input id="line2" value={f.line2} onChange={set('line2')} autoComplete="address-line2" maxLength={200} /></Field>
                  <Field id="landmark" label="Landmark"><input id="landmark" value={f.landmark} onChange={set('landmark')} maxLength={100} /></Field>
                </div>
                <div className="fld-row three">
                  <Field id="city" label="City" required error={show('city')} ok={okf('city')}><input {...aria('city')} value={f.city} onChange={set('city')} autoComplete="address-level2" maxLength={80} /></Field>
                  <Field id="state" label="State" required error={show('state')} ok={okf('state')}>
                    <select {...aria('state')} value={f.state} onChange={set('state')} autoComplete="address-level1"><option value="">Select</option>{STATES.map((s) => <option key={s}>{s}</option>)}</select>
                  </Field>
                  <Field id="pincode" label="Pincode" required error={show('pincode')} ok={okf('pincode')}><input {...aria('pincode')} value={f.pincode} onChange={set('pincode')} inputMode="numeric" autoComplete="postal-code" maxLength={6} /></Field>
                </div>
                <AddressMapPicker location={f.location} onChange={(location) => setF((s) => ({ ...s, location }))} />
                {isAuthed && <label className="check-row"><input type="checkbox" checked={saveAddr} onChange={(e) => setSaveAddr(e.target.checked)} /> <span>Save this address to my account</span></label>}
              </fieldset>
            </>
          )}

          <fieldset>
            <legend>{isAuthed ? (sel === 'new' ? '4' : '2') : '3'} · Delivery area & notes</legend>
            <div aria-live="polite">
              {isPin(pin) && dz.loading && <p className="zone-info" role="status">Checking delivery to {pin}…</p>}
              {zoneText && (
                <p className={`zone-info ${unserviceable ? 'bad' : 'ok'}`} role="status">
                  {unserviceable ? `Sorry, we do not deliver to ${pin} yet.` : zoneText.toBeConfirmed ? `${pin} is outside our regular delivery area. Our team will call you to arrange delivery and confirm the charge. It is not added to your total now.` : zoneText.free ? `Delivery to ${pin} is free${zoneText.estDays ? ` (usually ${zoneText.estDays.min}–${zoneText.estDays.max} days)` : ''}.` : `Delivery to ${pin}${zoneText.charge ? `: ${inr(zoneText.charge)} below the free-delivery amount` : ''}${zoneText.estDays ? ` (usually ${zoneText.estDays.min}–${zoneText.estDays.max} days)` : ''}.`}
                </p>
              )}
              {dz.error && isPin(pin) && <p className="zone-info bad" role="status">We couldn't check this pincode right now, so please choose your area below.</p>}
            </div>
            {isPin(pin) && manual && !dz.loading && (
              <div className="zone" role="radiogroup" aria-label="Delivery area">
                <p className="fine left">We can't tell your delivery zone from the pincode yet, so please choose:</p>
                <label className={f.zone === 'in' ? 'on' : ''}>
                  <input type="radio" name="zone" checked={f.zone === 'in'} onChange={() => setF({ ...f, zone: 'in' })} />
                  <span><strong>{rule?.radiusKm ? `Within ${rule.radiusKm} km of our showroom` : 'Within our delivery area'}</strong><small>Delivered and assembled by our team.{rule?.freeAbove ? ` Free above ${inr(rule.freeAbove)}, otherwise ${inr(rule.charge)}.` : ''}</small></span>
                </label>
                <label className={f.zone === 'out' ? 'on' : ''}>
                  <input type="radio" name="zone" checked={f.zone === 'out'} onChange={() => setF({ ...f, zone: 'out' })} />
                  <span><strong>{rule?.radiusKm ? `Outside ${rule.radiusKm} km` : 'Outside our delivery area'}</strong><small>We'll call you to arrange delivery and confirm the charge. It is not added to your total now.</small></span>
                </label>
              </div>
            )}
            <Field id="notes" label="Delivery notes (optional)" error={serverErr.notes}><textarea id="notes" rows={2} value={f.notes} onChange={set('notes')} placeholder="Floor, lift access, preferred time…" maxLength={500} /></Field>
          </fieldset>

          <fieldset>
            <legend>Payment</legend>
            <div className="pay">
              <label className="on">
                <input type="radio" name="pay" checked readOnly />
                <span><strong>Pay online</strong><small>Payment options depend on the configured provider.</small></span>
              </label>
              <p className="demo-note">Placing your order reserves your items; <strong>payment is not taken until you complete the payment step</strong>. If online payment isn't available, our team contacts you to complete payment.</p>
            </div>
          </fieldset>
        </div>

        <div className="co-side">
          <Summary
            withCoupon={false}
            cta={<div className="cta-desktop"><button className="btn btn-primary btn-cta block" type="submit" disabled={busy || !canCheckout || unserviceable}>{busy ? <><i className="spin" /> Placing order…</> : <>Place order <span className="arr" aria-hidden="true">→</span></>}</button>{!canCheckout && !busy && <p className="cp-msg bad" role="status">{cart.quoteState === 'error' ? 'Prices are unavailable right now.' : cart.quoteState === 'loading' ? 'Updating prices…' : 'Resolve the items marked in your cart.'}</p>}<ul className="secure"><li>Secure checkout</li><li>Free assembly</li><li>3-year warranty</li></ul></div>}
          >
            <ul className="mini-items">
              {lines.map((l) => (
                <li key={l.key}>
                  <span className="mini-thumb"><LineThumb l={l} bare /></span>
                  <span className="mini-name">{lineName(l)}<small>Qty {l.qty}</small></span>
                  <strong>{l.q ? <Fig v={l.q.lineTotal} /> : '—'}</strong>
                </li>
              ))}
            </ul>
          </Summary>
          <p className="fine back"><Link to="/cart">← Edit cart</Link></p>
        </div>

        <div className="place-bar">
          <div><small>Total</small><strong><Fig v={cart.total} /></strong></div>
          <button className="btn btn-primary btn-cta" type="submit" disabled={busy || !canCheckout || unserviceable}>{busy ? <><i className="spin" /> Placing…</> : 'Place order'}</button>
        </div>
      </form>
    </main>
  )
}
