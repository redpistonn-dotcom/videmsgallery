import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout'
import { Field, PasswordInput, PasswordRules } from '../components/ui/Field'
import { api, ApiError, fieldErrors } from '../lib/api'
import { isEmail, mapServerErrors, maskEmail, passwordChecks, passwordOk } from '../lib/forms'
import { useSeo } from '../lib/seo'
import { authMessage } from './Login'

const Unavailable = () => (
  <div className="auth-unavailable">
    <span className="state-ico" aria-hidden="true">i</span>
    <div>
      <p className="serif">Password reset by email isn't available yet</p>
      <p>We're still setting up email. Until then, you can continue with Google using the same email address, or contact us and we'll help you get back in. Your cart and wishlist are safe.</p>
      <Link to="/login" className="btn btn-primary">Back to sign in</Link>
    </div>
  </div>
)

/** Forgot password: 1) enter the email, 2) enter the 6-digit code we mailed and choose a new password. */
export function ForgotPassword() {
  const nav = useNavigate()
  const [step, setStep] = useState('email') // email | code | off
  const [email, setEmail] = useState('')
  const [err, setErr] = useState('')
  const [wait, setWait] = useState(0)
  const [busy, setBusy] = useState(false)
  useSeo({ title: 'Reset your password', noindex: true })

  useEffect(() => {
    if (wait <= 0) return undefined
    const t = setTimeout(() => setWait((w) => w - 1), 1000)
    return () => clearTimeout(t)
  }, [wait])

  const clean = email.trim().toLowerCase()
  const send = async (again = false) => {
    setErr('')
    if (!isEmail(email)) { setErr('Enter a valid email address'); document.getElementById('email')?.focus(); return false }
    setBusy(true)
    try {
      const r = await api.post('/auth/password/forgot', { email: clean }, { auth: 'none' }) // identical answer for known and unknown addresses
      setWait(r?.resendAfterSeconds ?? 60)
      if (!again) setStep('code')
      return true
    } catch (er) {
      if (er instanceof ApiError && er.isNotConfigured) setStep('off')
      else setErr(authMessage(er))
      return false
    } finally { setBusy(false) }
  }

  if (step === 'off') return <AuthLayout eyebrow="Account help" title="Reset your" em="password" aside={false} footer={<Link to="/login">← Back to sign in</Link>}><Unavailable /></AuthLayout>

  if (step === 'code') {
    return (
      <AuthLayout eyebrow="Step 2 of 2" title="Choose a new" em="password" lead={<>If there's an account for <strong>{maskEmail(clean)}</strong>, we sent it a 6-digit code. Enter it with your new password.</>} aside={false} footer={<Link to="/login">← Back to sign in</Link>}>
        <NewPassword
          email={clean}
          wait={wait}
          resend={async () => { await send(true) }}
          err={err}
          setErr={setErr}
          busy={busy}
          back={() => { setStep('email'); setErr('') }}
          done={() => nav('/login', { replace: true, state: { notice: 'Your password has been changed. Sign in with the new one.' } })}
        />
      </AuthLayout>
    )
  }

  return (
    <AuthLayout eyebrow="Step 1 of 2" title="Reset your" em="password" lead="Enter your email and, if there is an account for it, we'll send a 6-digit code to choose a new password. Signed up with Google? Just continue with Google instead." aside={false} footer={<Link to="/login">← Back to sign in</Link>}>
      <form className="auth-form" onSubmit={(e) => { e.preventDefault(); send() }} noValidate>
        <Field id="email" label="Email" required error={err}>
          <input id="email" aria-invalid={err ? true : undefined} aria-describedby={err ? 'email-e' : undefined} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" inputMode="email" autoCapitalize="none" spellCheck={false} />
        </Field>
        <button className="btn btn-primary btn-cta block" type="submit" disabled={busy}>{busy ? <><i className="spin" /> Sending…</> : <>Send code <span className="arr" aria-hidden="true">→</span></>}</button>
      </form>
    </AuthLayout>
  )
}

function NewPassword({ email, wait, resend, err, setErr, busy: sending, back, done }) {
  const [code, setCode] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const errRef = useRef(null)
  useEffect(() => { window.scrollTo({ top: 0 }); document.getElementById('reset-code')?.focus({ preventScroll: true }) }, [])

  const checks = passwordChecks(pw, { email })
  const submit = async (e) => {
    e.preventDefault()
    const v = {}
    if (!/^\d{6}$/.test(code)) v.code = 'Enter the 6-digit code from your email'
    if (!passwordOk(pw, { email })) v.password = 'Your password does not meet the requirements below'
    if (pw !== pw2) v.confirm = 'The two passwords do not match'
    setErrors(v)
    setErr('')
    if (Object.keys(v).length) { document.getElementById(v.code ? 'reset-code' : v.password ? 'password' : 'confirm')?.focus(); return }
    setBusy(true)
    try {
      await api.post('/auth/password/reset', { email, code, newPassword: pw }, { auth: 'none' })
      done()
    } catch (er) {
      if (er instanceof ApiError && er.code === 'INVALID_RESET_CODE') {
        setErr("That code isn't right or has expired. Check it, or request a new one.")
        setCode('')
      } else if (er instanceof ApiError && er.status === 400 && Object.keys(fieldErrors(er)).length) setErrors(mapServerErrors(fieldErrors(er), { newPassword: 'password' }))
      else setErr(authMessage(er))
      setTimeout(() => errRef.current?.focus(), 0)
    } finally { setBusy(false) }
  }

  return (
    <form className="auth-form" onSubmit={submit} noValidate>
      {err && <p className="auth-error" role="alert" tabIndex={-1} ref={errRef}>{err}</p>}
      <Field id="reset-code" label="6-digit code" required error={errors.code} hint="It expires in 30 minutes">
        <input id="reset-code" className="otp-input" inputMode="numeric" pattern="[0-9]*" maxLength={6} autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} aria-invalid={errors.code ? true : undefined} aria-describedby={errors.code ? 'reset-code-e' : 'reset-code-h'} />
      </Field>
      <Field id="password" label="New password" required error={errors.password}>
        <PasswordInput id="password" value={pw} error={errors.password} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" describedBy="pw-rules" />
      </Field>
      <PasswordRules id="pw-rules" checks={checks} />
      <Field id="confirm" label="Confirm new password" required error={errors.confirm}>
        <PasswordInput id="confirm" value={pw2} error={errors.confirm} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" />
      </Field>
      <button className="btn btn-primary btn-cta block" type="submit" disabled={busy}>{busy ? <><i className="spin" /> Saving…</> : <>Change password <span className="arr" aria-hidden="true">→</span></>}</button>
      <p className="auth-aux">
        <button type="button" className="link-btn" onClick={resend} disabled={wait > 0 || busy || sending}>{wait > 0 ? `Resend code in ${wait}s` : 'Resend code'}</button>
        <button type="button" className="link-btn" onClick={back} disabled={busy}>Use a different email</button>
      </p>
      <p className="auth-hint">No email yet? Check your spam folder. We only send a code if the address has an account.</p>
    </form>
  )
}
