import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { ApiError, api, fieldErrors } from '../lib/api'
import { cleanPhone, fmtPhone, isPhone } from '../lib/forms'
import FurnitureArt from './FurnitureArt'
import { Field } from './ui/Field'

let googleScriptLoad

// Google Identity Services keeps one configuration per page. Initialise it once per client id and send the sign-in
// callback to whichever button is mounted now (initialising on every mount/render makes GSI warn and misbehave).
let gsiClientId = null
let gsiHandler = null
function initGoogle(clientId) {
  if (gsiClientId === clientId) return
  window.google.accounts.id.initialize({ client_id: clientId, auto_select: false, callback: (response) => gsiHandler?.(response) })
  gsiClientId = clientId
}
const loadGoogleScript = () => {
  if (window.google?.accounts?.id) return Promise.resolve()
  if (!googleScriptLoad) {
    googleScriptLoad = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://accounts.google.com/gsi/client'
      script.async = true
      script.defer = true
      script.onload = resolve
      script.onerror = () => reject(new Error('Google sign-in could not be loaded'))
      document.head.appendChild(script)
    })
  }
  return googleScriptLoad
}

const errorMessage = (error) => {
  if (error instanceof ApiError && error.isNetwork) return "We couldn't reach the server. Check your connection and try again."
  return error?.message || 'Google sign-in could not be completed. Please try again.'
}

/** The "Continue with Google" button (renders nothing until the server says Google is set up) and, below it, the divider into the e-mail form. */
export default function GoogleSignIn({ onComplete, dividerText = 'or use your email' }) {
  const { loginWithGoogle } = useAuth()
  const buttonRef = useRef(null)
  const completeRef = useRef(onComplete)
  const busyRef = useRef(false)
  const [clientId, setClientId] = useState('')
  const [setupError, setSetupError] = useState('')
  const [credential, setCredential] = useState('')
  const [phone, setPhone] = useState('')
  const [whatsappOptIn, setWhatsappOptIn] = useState(false)
  const [phoneError, setPhoneError] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { completeRef.current = onComplete }, [onComplete])

  useEffect(() => {
    let active = true
    api.get('/auth/google/config', { auth: 'none' })
      .then((result) => { if (active && result.configured) setClientId(result.clientId) })
      .catch((reason) => { if (active) setSetupError(errorMessage(reason)) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const button = buttonRef.current
    if (!clientId || !button) return undefined
    let active = true
    loadGoogleScript().then(() => {
      if (!active || !window.google?.accounts?.id) return
      gsiHandler = async (response) => {
          if (!response?.credential || busyRef.current) {
            if (!response?.credential) setError('Google did not return a sign-in credential. Please try again.')
            return
          }
          setError('')
          setPhoneError('')
          setBusy(true)
          busyRef.current = true
          try {
            const result = await loginWithGoogle({ credential: response.credential })
            if (result.needsPhone) {
              setCredential(response.credential)
              setPhone('')
              return
            }
            completeRef.current?.()
          } catch (reason) {
            setError(errorMessage(reason))
          } finally {
            setBusy(false)
            busyRef.current = false
          }
      }
      initGoogle(clientId)
      window.google.accounts.id.renderButton(buttonRef.current, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        shape: 'rectangular',
        logo_alignment: 'left',
        width: Math.min(360, Math.max(200, Math.floor(button.getBoundingClientRect().width || 320))),
      })
    }).catch((reason) => { if (active) setSetupError(errorMessage(reason)) })
    return () => {
      active = false
      button.replaceChildren()
    }
  }, [clientId, loginWithGoogle])

  const submitPhone = async (event) => {
    event.preventDefault()
    setError('')
    if (!isPhone(phone)) {
      setPhoneError('Enter a valid 10-digit mobile number')
      return
    }
    if (busyRef.current) return
    setBusy(true)
    busyRef.current = true
    setPhoneError('')
    try {
      const result = await loginWithGoogle({ credential, phone: cleanPhone(phone), whatsappOptIn })
      if (result.needsPhone) {
        setError('A mobile number is required to create your account.')
        return
      }
      completeRef.current?.()
    } catch (reason) {
      const details = fieldErrors(reason)
      setPhoneError(details.phone || '')
      setError(errorMessage(reason))
    } finally {
      setBusy(false)
      busyRef.current = false
    }
  }

  if (!clientId && !setupError) return null

  return (
    <section className="google-signin" aria-label="Google sign-in">
      {setupError ? <p className="auth-error" role="alert">{setupError}</p> : (
        <>
          <div className="google-signin__button" ref={buttonRef} aria-busy={busy} />
          {busy && (
            <div className="google-signin__loading" role="status" aria-live="polite">
              <FurnitureArt kind="sofa" tone="#7B1E2E" className="google-signin__loading-art" />
              <span>Getting your space ready…</span>
            </div>
          )}
          {credential && (
            <form className="auth-form google-signin__phone" onSubmit={submitPhone} noValidate>
              <p className="auth-hint">Add your mobile number for delivery updates to finish creating your account.</p>
              <Field id="google-phone" label="Mobile number" required error={phoneError}>
                <input
                  id="google-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="98765 43210"
                  value={phone}
                  onChange={(event) => { setPhone(fmtPhone(event.target.value)); setPhoneError('') }}
                />
              </Field>
              <label className="check-row">
                <input type="checkbox" checked={whatsappOptIn} onChange={(event) => setWhatsappOptIn(event.target.checked)} />
                <span>Send me order updates on WhatsApp <small>(optional)</small></span>
              </label>
              <button className="btn btn-primary btn-cta block" type="submit" disabled={busy}>
                {busy ? <><i className="spin" /> Creating account…</> : <>Continue <span className="arr" aria-hidden="true">→</span></>}
              </button>
            </form>
          )}
          {error && <p className="auth-error" role="alert">{error}</p>}
          {!credential && <div className="google-signin__divider"><span>{dividerText}</span></div>}
        </>
      )}
    </section>
  )
}
