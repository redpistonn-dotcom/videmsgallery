import { useState } from 'react'

/** Label + control + hint/error. The error is announced (role=alert) and wired to the control through aria-describedby. */
export function Field({ id, label, error, hint, required, ok, children, className = '' }) {
  return (
    <div className={`fld ${error ? 'err' : ok ? 'ok' : ''} ${className}`}>
      <label htmlFor={id}>{label}{required && <span aria-hidden="true"> *</span>}</label>
      {children}
      {hint && !error && <small id={`${id}-h`}>{hint}</small>}
      {error && <small id={`${id}-e`} className="fld-err" role="alert">{error}</small>}
    </div>
  )
}

/** aria props for a control that lives in a <Field>. */
export const fieldAria = (id, error, hint) => ({
  id,
  'aria-invalid': error ? true : undefined,
  'aria-describedby': error ? `${id}-e` : hint ? `${id}-h` : undefined,
})

/** Password input with a show/hide toggle (44px target, pressed state announced). */
export function PasswordInput({ id, value, onChange, error, hint, autoComplete = 'current-password', onBlur, describedBy }) {
  const [show, setShow] = useState(false)
  const aria = fieldAria(id, error, hint)
  return (
    <div className="pw-wrap">
      <input {...aria} aria-describedby={[aria['aria-describedby'], describedBy].filter(Boolean).join(' ') || undefined} type={show ? 'text' : 'password'} value={value} onChange={onChange} onBlur={onBlur} autoComplete={autoComplete} spellCheck={false} autoCapitalize="none" maxLength={128} />
      <button type="button" className="pw-toggle" aria-pressed={show} aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {show ? <><path d="M3 3l18 18" /><path d="M10.6 6.2A9.6 9.6 0 0 1 12 6c5 0 8.5 4 9.5 6a14 14 0 0 1-3 3.7M6.6 6.7C4.4 8 3 10.3 2.5 12c1 2 4.5 6 9.5 6 1.3 0 2.5-.3 3.6-.7" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></> : <><path d="M2.5 12C3.5 10 7 6 12 6s8.5 4 9.5 6c-1 2-4.5 6-9.5 6s-8.5-4-9.5-6z" /><circle cx="12" cy="12" r="3" /></>}
        </svg>
      </button>
    </div>
  )
}

/** Live checklist of password rules; announced politely as the customer types. */
export function PasswordRules({ checks, id }) {
  return (
    <ul className="pw-rules" id={id} aria-label="Password requirements">
      {checks.map((c) => <li key={c.id} className={c.ok ? 'ok' : ''}><b aria-hidden="true">{c.ok ? '✓' : '○'}</b><span>{c.label}<span className="sr-only">{c.ok ? ' (met)' : ' (not met yet)'}</span></span></li>)}
    </ul>
  )
}
