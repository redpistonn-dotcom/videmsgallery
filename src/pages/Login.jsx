import { useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import AuthLayout, { safeNext } from '../components/AuthLayout'
import { Field, PasswordInput, fieldAria } from '../components/ui/Field'
import GoogleSignIn from '../components/GoogleSignIn'
import { useAuth } from '../context/AuthContext'
import { ApiError, fieldErrors } from '../lib/api'
import { isEmail } from '../lib/forms'
import { useSeo } from '../lib/seo'

export const authMessage = (e, fallback = 'Something went wrong. Please try again.') => {
  if (!(e instanceof ApiError)) return fallback
  if (e.isNetwork) return "We couldn't reach the server. Check your connection and try again."
  if (e.status === 429) return e.retryAfter && e.retryAfter < 600 ? `Too many attempts. Please wait ${Math.max(1, Math.ceil(e.retryAfter / 60))} min and try again.` : 'Too many attempts. Please wait a few minutes and try again.'
  return e.message || fallback
}

// Returning customers: Google first (one tap), the email and password they chose at sign-up as the fallback.
export default function Login() {
  const { isAuthed, login } = useAuth()
  const loc = useLocation()
  const nav = useNavigate()
  const next = safeNext(loc.state?.from)
  useSeo({ title: 'Sign in', noindex: true })

  if (isAuthed) return <Navigate to={next} replace />

  return (
    <AuthLayout
      eyebrow="Welcome back"
      title="Sign in to your"
      em="account"
      lead={next === '/checkout' ? 'Sign in or create an account to continue to checkout. Your cart will be waiting.' : 'Pick up your cart, wishlist and orders on any device.'}
      footer={<>New to Videm's Gallery? <Link to="/register" state={loc.state}>Create an account</Link></>}
    >
      {loc.state?.notice && <p className="auth-notice" role="status">{loc.state.notice}</p>}
      <GoogleSignIn onComplete={() => nav(next, { replace: true })} dividerText="or sign in with email" />
      <EmailForm login={login} done={() => nav(next, { replace: true })} />
    </AuthLayout>
  )
}

function EmailForm({ login, done }) {
  const [f, setF] = useState({ email: '', password: '' })
  const [errors, setErrors] = useState({})
  const [formErr, setFormErr] = useState('')
  const [busy, setBusy] = useState(false)
  const errRef = useRef(null)

  const submit = async (e) => {
    e.preventDefault()
    const v = {}
    if (!isEmail(f.email)) v.email = 'Enter the email you registered with'
    if (!f.password) v.password = 'Enter your password'
    setErrors(v)
    setFormErr('')
    if (Object.keys(v).length) { document.getElementById(Object.keys(v)[0])?.focus(); return }
    setBusy(true)
    try {
      await login({ email: f.email.trim().toLowerCase(), password: f.password })
      done()
    } catch (err) {
      const fe = fieldErrors(err)
      if (err instanceof ApiError && err.status === 400 && Object.keys(fe).length) setErrors({ email: fe.email, password: fe.password })
      else setFormErr(err instanceof ApiError && err.status === 401 ? "That email and password don't match. Check them and try again, or reset your password." : authMessage(err))
      setF((s) => ({ ...s, password: '' })) // never keep a failed password around
      setTimeout(() => errRef.current?.focus(), 0)
    } finally { setBusy(false) }
  }

  return (
    <form className="auth-form" onSubmit={submit} noValidate>
      {formErr && <p className="auth-error" role="alert" tabIndex={-1} ref={errRef}>{formErr}</p>}
      <Field id="email" label="Email" required error={errors.email}>
        <input {...fieldAria('email', errors.email)} type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="username" inputMode="email" autoCapitalize="none" spellCheck={false} />
      </Field>
      <Field id="password" label="Password" required error={errors.password}>
        <PasswordInput id="password" value={f.password} error={errors.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
      </Field>
      <p className="auth-aux"><Link to="/forgot-password">Forgot your password?</Link></p>
      <button className="btn btn-primary btn-cta block" type="submit" disabled={busy}>{busy ? <><i className="spin" /> Signing in…</> : <>Sign in <span className="arr" aria-hidden="true">→</span></>}</button>
    </form>
  )
}
