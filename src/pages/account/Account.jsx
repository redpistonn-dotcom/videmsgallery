import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Field, PasswordInput, PasswordRules, fieldAria } from '../../components/ui/Field'
import { useToast } from '../../components/ui/Toast'
import { useAuth } from '../../context/AuthContext'
import { api, ApiError, fieldErrors } from '../../lib/api'
import { applySession } from '../../lib/auth'
import { analyticsEnabled, setAnalyticsOptOut } from '../../lib/analytics'
import { cleanPhone, fmtPhone, isPhone, mapServerErrors, passwordChecks, passwordOk } from '../../lib/forms'
import { useSeo } from '../../lib/seo'
import { authMessage } from '../Login'

/** /account: shell with the section nav; children render in the Outlet. */
export default function AccountLayout() {
  const { customer } = useAuth()
  const loc = useLocation()
  const first = (customer?.name || '').split(' ')[0]
  const onProfile = loc.pathname === '/account'
  return (
    <main className="wrap acct-page">
      <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link><span>/</span><span>My account</span></nav>
      <header className="shop-head"><h1>{onProfile && first ? <>Hello, <em>{first}</em></> : 'My account'}</h1></header>
      <div className="acct-grid">
        <nav className="acct-nav" aria-label="Account sections">
          <NavLink to="/account" end>Profile & security</NavLink>
          <NavLink to="/account/addresses">Addresses</NavLink>
          <NavLink to="/account/orders">Orders</NavLink>
          <NavLink to="/account/reviews">Reviews</NavLink>
          <NavLink to="/wishlist">Wishlist</NavLink>
        </nav>
        <div className="acct-body"><Outlet /></div>
      </div>
    </main>
  )
}

function Switch({ id, checked, onChange, label, hint, busy }) {
  return (
    <div className="switch-row">
      <span><label htmlFor={id}>{label}</label>{hint && <small id={`${id}-h`}>{hint}</small>}</span>
      <button id={id} type="button" role="switch" aria-checked={checked} aria-describedby={hint ? `${id}-h` : undefined} className={`switch ${checked ? 'on' : ''}`} onClick={() => onChange(!checked)} disabled={busy}><i /></button>
    </div>
  )
}

export function Profile() {
  const { customer, setCustomer, logout } = useAuth()
  const toast = useToast()
  const nav = useNavigate()
  const [f, setF] = useState({ name: customer?.name || '', phone: fmtPhone(customer?.phone || '') })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [consentBusy, setConsentBusy] = useState(false)
  const [stats, setStats] = useState(analyticsEnabled())
  useSeo({ title: 'My account', noindex: true })
  useEffect(() => setF({ name: customer?.name || '', phone: fmtPhone(customer?.phone || '') }), [customer?.name, customer?.phone])
  if (!customer) return null

  const dirty = f.name.trim() !== customer.name || cleanPhone(f.phone) !== customer.phone
  const save = async (e) => {
    e.preventDefault()
    const v = {}
    if (f.name.trim().length < 2) v.name = 'Enter your full name'
    if (!isPhone(f.phone)) v.phone = 'Enter a valid 10-digit mobile number'
    setErrors(v)
    if (Object.keys(v).length) { document.getElementById(Object.keys(v)[0])?.focus(); return }
    setBusy(true)
    try {
      const me = await api.patch('/me', { name: f.name.trim(), phone: cleanPhone(f.phone) })
      setCustomer(me)
      toast.push('Your details are saved')
    } catch (er) {
      const mapped = mapServerErrors(fieldErrors(er))
      if (Object.keys(mapped).length) setErrors(mapped); else toast.push(authMessage(er, "We couldn't save your details."), { tone: 'error' })
    } finally { setBusy(false) }
  }

  const setConsent = async (k, v) => {
    const prev = customer.consent
    setCustomer({ ...customer, consent: { ...prev, [k]: v } }) // optimistic
    setConsentBusy(true)
    try { setCustomer(await api.patch('/me', { [k]: v })) } catch { setCustomer({ ...customer, consent: prev }); toast.push("We couldn't update that preference. Please try again.", { tone: 'error' }) } finally { setConsentBusy(false) }
  }

  return (
    <>
      <section className="acct-card" aria-labelledby="h-details">
        <h2 id="h-details">Your details</h2>
        <form className="auth-form" onSubmit={save} noValidate>
          <div className="fld-row">
            <Field id="name" label="Full name" required error={errors.name}><input {...fieldAria('name', errors.name)} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" maxLength={100} /></Field>
            <Field id="phone" label="Mobile number" required error={errors.phone} hint={customer.login?.phone?.verified ? 'Verified' : 'Used for delivery updates'}>
              <input {...fieldAria('phone', errors.phone, true)} type="tel" inputMode="tel" autoComplete="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: fmtPhone(e.target.value) })} />
            </Field>
          </div>
          <Field id="acct-email" label="Email (sign-in)" hint="Your sign-in email can't be changed here">
            <input id="acct-email" value={customer.email || customer.login?.email?.address || ''} readOnly aria-describedby="acct-email-h" />
          </Field>
          <div><button className="btn btn-primary" type="submit" disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save changes'}</button></div>
        </form>
      </section>

      <section className="acct-card" aria-labelledby="h-prefs">
        <h2 id="h-prefs">Messages & privacy</h2>
        <Switch id="sw-wa" checked={!!customer.consent?.whatsappOptIn} onChange={(v) => setConsent('whatsappOptIn', v)} busy={consentBusy} label="Order updates on WhatsApp" hint="Confirmation, dispatch and delivery messages." />
        <Switch id="sw-mk" checked={!!customer.consent?.marketingOptIn} onChange={(v) => setConsent('marketingOptIn', v)} busy={consentBusy} label="Offers and new arrivals" hint="Occasional messages about offers. You can turn this off any time." />
        <Switch id="sw-an" checked={stats} onChange={(v) => { setAnalyticsOptOut(!v); setStats(v) }} label="Anonymous usage statistics" hint="Helps us improve the shop. No name, phone, email or address is ever included. Always off if your browser sends Do Not Track." />
      </section>

      <PasswordCard />

      <section className="acct-card" aria-labelledby="h-out">
        <h2 id="h-out">Sign out</h2>
        <p className="acct-muted">Signing out clears your saved details from this browser.</p>
        <div className="t-actions">
          <button className="btn btn-ghost" onClick={async () => { await logout(); nav('/') }}>Sign out</button>
          <button className="btn btn-ghost" onClick={async () => { await logout({ all: true }); nav('/') }}>Sign out of all devices</button>
        </div>
      </section>
    </>
  )
}

function PasswordCard() {
  const { customer } = useAuth()
  const toast = useToast()
  const [f, setF] = useState({ cur: '', pw: '' })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const checks = passwordChecks(f.pw, { email: customer?.email || '', phone: customer?.phone || '' })
  const hasPassword = customer?.login?.password !== false

  const submit = async (e) => {
    e.preventDefault()
    const v = {}
    if (!f.cur) v.cur = 'Enter your current password'
    if (!passwordOk(f.pw, { email: customer?.email || '', phone: customer?.phone || '' })) v.pw = 'Your new password does not meet the requirements below'
    else if (f.pw === f.cur) v.pw = 'The new password must differ from the current one'
    setErrors(v)
    if (Object.keys(v).length) { document.getElementById(v.cur ? 'cur' : 'pw')?.focus(); return }
    setBusy(true)
    try {
      const res = await api.post('/me/password', { currentPassword: f.cur, newPassword: f.pw }, { cookie: true }) // sets the new refresh cookie
      applySession(res) // the server signs every device out and hands this one a fresh login
      setF({ cur: '', pw: '' })
      toast.push('Password changed. Other devices were signed out.')
    } catch (er) {
      if (er instanceof ApiError && er.status === 401) setErrors({ cur: 'That is not your current password' })
      else {
        const mapped = mapServerErrors(fieldErrors(er), { currentPassword: 'cur', newPassword: 'pw' })
        if (Object.keys(mapped).length) setErrors(mapped); else toast.push(authMessage(er, "We couldn't change your password."), { tone: 'error' })
      }
    } finally { setBusy(false) }
  }

  if (!hasPassword) return null
  return (
    <section className="acct-card" aria-labelledby="h-pw">
      <h2 id="h-pw">Change password</h2>
      <form className="auth-form" onSubmit={submit} noValidate>
        <Field id="cur" label="Current password" required error={errors.cur}><PasswordInput id="cur" value={f.cur} error={errors.cur} onChange={(e) => setF({ ...f, cur: e.target.value })} /></Field>
        <Field id="pw" label="New password" required error={errors.pw}><PasswordInput id="pw" value={f.pw} error={errors.pw} onChange={(e) => setF({ ...f, pw: e.target.value })} autoComplete="new-password" describedBy="pw-rules" /></Field>
        <PasswordRules id="pw-rules" checks={checks} />
        <div><button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Changing…' : 'Change password'}</button></div>
      </form>
    </section>
  )
}
