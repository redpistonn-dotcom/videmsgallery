import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import AuthLayout, { safeNext } from '../components/AuthLayout'
import GoogleSignIn from '../components/GoogleSignIn'
import { Field, PasswordInput, PasswordRules, fieldAria } from '../components/ui/Field'
import { useAuth } from '../context/AuthContext'
import { ApiError, fieldErrors } from '../lib/api'
import { cleanPhone, fmtPhone, isEmail, isPhone, maskEmail, mapServerErrors, passwordChecks, passwordOk } from '../lib/forms'
import { useSeo } from '../lib/seo'
import { authMessage } from './Login'

export default function Register() {
  const { isAuthed, startRegistration, resendRegistrationCode, verifyRegistration } = useAuth()
  const loc = useLocation()
  const nav = useNavigate()
  const next = safeNext(loc.state?.from)
  const [step, setStep] = useState('details') // details | code
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '', whatsappOptIn: true, marketingOptIn: false })
  const [errors, setErrors] = useState({})
  const [formErr, setFormErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [wait, setWait] = useState(0) // seconds until another code may be requested
  const errRef = useRef(null)
  useSeo({ title: 'Create an account', noindex: true })

  useEffect(() => {
    if (wait <= 0) return undefined
    const t = setTimeout(() => setWait((w) => w - 1), 1000)
    return () => clearTimeout(t)
  }, [wait])

  if (isAuthed && !busy) return <Navigate to={next} replace />

  const set = (k) => (e) => setF({ ...f, [k]: k === 'phone' ? fmtPhone(e.target.value) : e.target.value })
  const checks = passwordChecks(f.password, { email: f.email, phone: cleanPhone(f.phone) })
  const email = f.email.trim().toLowerCase()
  const focusError = () => setTimeout(() => errRef.current?.focus(), 0)

  const sendCode = async (e) => {
    e.preventDefault()
    const v = {}
    if (f.name.trim().length < 2) v.name = 'Enter your full name'
    if (!isEmail(f.email)) v.email = 'Enter a valid email address'
    if (!isPhone(f.phone)) v.phone = 'Enter a valid 10-digit mobile number'
    if (!passwordOk(f.password, { email: f.email, phone: cleanPhone(f.phone) })) v.password = 'Your password does not meet the requirements below'
    setErrors(v)
    setFormErr('')
    if (Object.keys(v).length) { document.getElementById(Object.keys(v)[0])?.focus(); return }
    setBusy(true)
    try {
      const r = await startRegistration({ name: f.name.trim(), email, phone: cleanPhone(f.phone), password: f.password, whatsappOptIn: f.whatsappOptIn, marketingOptIn: f.marketingOptIn })
      setWait(r?.resendAfterSeconds ?? 60)
      setStep('code')
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) {
        const mapped = mapServerErrors(fieldErrors(err))
        if (Object.keys(mapped).length) { setErrors(mapped); setTimeout(() => document.getElementById(Object.keys(mapped)[0])?.focus(), 0) } else { setFormErr(authMessage(err)); focusError() }
      } else if (err instanceof ApiError && err.status === 429 && err.code === 'OTP_THROTTLED' && err.details?.retryAfterSeconds <= 600) {
        // a code for this address is already on its way: go straight to entering it
        setWait(Math.min(err.details.retryAfterSeconds, 600))
        setStep('code')
      } else if (err instanceof ApiError && err.isNotConfigured) {
        setFormErr("Email sign-up isn't available right now. You can continue with Google instead, or try again a little later.")
        focusError()
      } else { setFormErr(authMessage(err, "We couldn't send the code. Please try again.")); focusError() }
    } finally { setBusy(false) }
  }

  if (step === 'code') {
    return (
      <AuthLayout
        eyebrow="Step 2 of 2"
        title="Check your"
        em="email"
        lead={<>We sent a 6-digit code to <strong>{maskEmail(email)}</strong>. Enter it to finish creating your account.</>}
        footer={<>Already have an account? <Link to="/login" state={loc.state}>Sign in</Link></>}
      >
        <CodeStep
          email={email}
          wait={wait}
          setWait={setWait}
          resend={() => resendRegistrationCode(email)}
          verify={(code) => verifyRegistration({ email, code })}
          back={() => { setStep('details'); setFormErr('') }}
          done={() => nav(next, { replace: true, state: { welcome: true } })}
          onBusy={setBusy}
        />
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      eyebrow="Step 1 of 2"
      title="Create your"
      em="account"
      lead="Save your wishlist and addresses, check out faster and follow every order. We'll email you a code to confirm your address."
      footer={<>Already have an account? <Link to="/login" state={loc.state}>Sign in</Link></>}
    >
      <GoogleSignIn onComplete={() => nav(next, { replace: true })} dividerText="or sign up with email" />
      <form className="auth-form" onSubmit={sendCode} noValidate>
        {formErr && (
          <div className="auth-error" role="alert" tabIndex={-1} ref={errRef}>
            <p>{formErr}</p>
          </div>
        )}
        <Field id="name" label="Full name" required error={errors.name}>
          <input {...fieldAria('name', errors.name)} value={f.name} onChange={set('name')} autoComplete="name" maxLength={100} />
        </Field>
        <div className="fld-row">
          <Field id="email" label="Email" required error={errors.email} hint="We'll send your code here">
            <input {...fieldAria('email', errors.email, true)} type="email" value={f.email} onChange={set('email')} autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} />
          </Field>
          <Field id="phone" label="Mobile number" required error={errors.phone} hint="For delivery updates">
            <input {...fieldAria('phone', errors.phone, true)} value={f.phone} onChange={set('phone')} type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" />
          </Field>
        </div>
        <Field id="password" label="Password" required error={errors.password}>
          <PasswordInput id="password" value={f.password} error={errors.password} onChange={set('password')} autoComplete="new-password" describedBy="pw-rules" />
        </Field>
        <PasswordRules id="pw-rules" checks={checks} />
        <label className="check-row"><input type="checkbox" checked={f.whatsappOptIn} onChange={(e) => setF({ ...f, whatsappOptIn: e.target.checked })} /> <span>Send me order updates on WhatsApp</span></label>
        <label className="check-row"><input type="checkbox" checked={f.marketingOptIn} onChange={(e) => setF({ ...f, marketingOptIn: e.target.checked })} /> <span>Email and message me about offers and new arrivals <small>(optional)</small></span></label>
        <button className="btn btn-primary btn-cta block" type="submit" disabled={busy}>{busy ? <><i className="spin" /> Sending code…</> : <>Send verification code <span className="arr" aria-hidden="true">→</span></>}</button>
      </form>
    </AuthLayout>
  )
}

const WRONG_CODE = "That code isn't right or has expired. Check it, or request a new one."

function CodeStep({ email, wait, setWait, resend, verify, back, done, onBusy }) {
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [misses, setMisses] = useState(0)
  const errRef = useRef(null)
  const lock = useRef(false)
  useEffect(() => { window.scrollTo({ top: 0 }); document.getElementById('otp-code')?.focus({ preventScroll: true }) }, [])

  const submit = async (value = code) => {
    if (lock.current) return
    if (!/^\d{6}$/.test(value)) { setErr('Enter the 6-digit code from your email'); document.getElementById('otp-code')?.focus(); return }
    lock.current = true
    setErr('')
    setNote('')
    setBusy(true)
    onBusy(true) // keeps the page from redirecting before the success state is shown
    try {
      await verify(value)
      done()
    } catch (e) {
      const bad = e instanceof ApiError && (e.status === 400 || e.status === 401)
      setErr(bad ? (misses >= 2 ? `${WRONG_CODE} After 5 wrong tries a code stops working.` : WRONG_CODE) : authMessage(e))
      if (bad) setMisses((n) => n + 1)
      setCode('')
      setTimeout(() => { errRef.current?.focus(); document.getElementById('otp-code')?.focus() }, 0)
    } finally { lock.current = false; setBusy(false); onBusy(false) }
  }

  const onChange = (e) => {
    const v = e.target.value.replace(/\D/g, '').slice(0, 6)
    setCode(v)
    if (v.length === 6) submit(v) // typing or pasting the last digit sends it
  }

  const again = async () => {
    setErr('')
    setNote('')
    setBusy(true)
    try {
      const r = await resend()
      setWait(r?.resendAfterSeconds ?? 60)
      setMisses(0)
      setCode('')
      setNote('A new code is on its way. Only the newest one works.')
      document.getElementById('otp-code')?.focus()
    } catch (e) {
      if (e instanceof ApiError && e.status === 429 && e.details?.retryAfterSeconds) setWait(Math.min(e.details.retryAfterSeconds, 600))
      setErr(authMessage(e, "We couldn't send a new code right now."))
    } finally { setBusy(false) }
  }

  return (
    <form className="auth-form" onSubmit={(e) => { e.preventDefault(); submit() }} noValidate>
      {err && <p className="auth-error" role="alert" tabIndex={-1} ref={errRef}>{err}</p>}
      {note && !err && <p className="auth-notice" role="status">{note}</p>}
      <Field id="otp-code" label="6-digit code" required hint="It expires in a few minutes">
        <input id="otp-code" className="otp-input" inputMode="numeric" pattern="[0-9]*" maxLength={6} autoComplete="one-time-code" value={code} onChange={onChange} disabled={busy} aria-describedby="otp-code-h" />
      </Field>
      <button className="btn btn-primary btn-cta block" type="submit" disabled={busy || code.length !== 6}>{busy ? <><i className="spin" /> Checking…</> : <>Verify and create account <span className="arr" aria-hidden="true">→</span></>}</button>
      <p className="auth-aux">
        <button type="button" className="link-btn" onClick={again} disabled={wait > 0 || busy}>{wait > 0 ? `Resend code in ${wait}s` : 'Resend code'}</button>
        <button type="button" className="link-btn" onClick={back} disabled={busy}>Use a different email</button>
      </p>
      <p className="auth-hint">
        No email yet? Check your spam folder. If <strong>{maskEmail(email)}</strong> already has an account with us, we emailed you about that instead of a code, so <Link to="/login">sign in</Link> or continue with Google.
      </p>
    </form>
  )
}
