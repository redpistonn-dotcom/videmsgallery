import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { newsletterError, unsubscribe } from '../lib/newsletter'
import { useSeo } from '../lib/seo'

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/

/**
 * /unsubscribe?token=… from the link in every newsletter email. One click on the button unsubscribes (no automatic POST on page load,
 * so mail scanners that open links cannot unsubscribe anyone). The token is removed from the address bar once read.
 */
export default function Unsubscribe() {
  useSeo({ title: 'Unsubscribe', noindex: true })
  const loc = useLocation()
  const nav = useNavigate()
  const [token] = useState(() => new URLSearchParams(loc.search).get('token')?.trim() || '')
  const [s, setS] = useState({ state: 'idle', msg: '' }) // idle | busy | done | error
  const doneRef = useRef(null)
  useEffect(() => { if (new URLSearchParams(loc.search).has('token')) nav(loc.pathname, { replace: true }) }, [loc, nav])
  const valid = TOKEN_RE.test(token)

  const go = async () => {
    setS({ state: 'busy', msg: '' })
    try {
      await unsubscribe(token)
      setS({ state: 'done', msg: '' })
      setTimeout(() => doneRef.current?.focus(), 0)
    } catch (e) {
      setS({ state: 'error', msg: newsletterError(e, 'unsubscribe you') })
    }
  }

  return (
    <main className="wrap unsub">
      <section className="acct-card">
        <p className="eyebrow"><i /> Newsletter</p>
        {s.state === 'done' ? (
          <>
            <h1 tabIndex={-1} ref={doneRef}>You're <em>unsubscribed</em></h1>
            <p className="acct-muted" role="status">You won't receive our newsletter any more. Emails about your orders still arrive as usual.</p>
            <p className="acct-muted">Changed your mind? You can sign up again at the bottom of any page.</p>
            <div className="t-actions"><Link className="btn btn-primary" to="/shop">Browse furniture</Link></div>
          </>
        ) : !valid ? (
          <>
            <h1>This link is <em>incomplete</em></h1>
            <p className="acct-muted">Open the unsubscribe link from the email again, making sure the whole link is used. If it still doesn't work, contact us and we'll take you off the list.</p>
            <div className="t-actions"><Link className="btn btn-ghost" to="/">Go to the home page</Link></div>
          </>
        ) : (
          <>
            <h1>Unsubscribe from <em>our newsletter</em></h1>
            <p className="acct-muted">You'll stop receiving emails about new arrivals and offers. Emails about your orders are not affected.</p>
            {s.state === 'error' && <p className="auth-error" role="alert">{s.msg}</p>}
            <div className="t-actions">
              <button className="btn btn-primary" onClick={go} disabled={s.state === 'busy'}>{s.state === 'busy' ? <><i className="spin" /> Unsubscribing…</> : 'Unsubscribe'}</button>
              <Link className="btn btn-ghost" to="/">Keep me subscribed</Link>
            </div>
          </>
        )}
      </section>
    </main>
  )
}
