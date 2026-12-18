import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useCategories, useSettings } from '../hooks/useShop'
import { storeInfo } from '../lib/store'
import { NEWSLETTER_OK, emailProblem, newsletterError, subscribe } from '../lib/newsletter'

const YEAR = new Date().getFullYear()
const BRAND_LINE = 'Thoughtfully made furniture for homes that feel calm, warm and lived-in.'

const SOCIAL_ICONS = {
  instagram: <><rect x="3.5" y="3.5" width="17" height="17" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.3" cy="6.7" r=".6" fill="currentColor" /></>,
  facebook: <path d="M14.5 8.5h2.5V5h-2.6C11.9 5 10.5 6.6 10.5 9v2H8v3.4h2.5V21h3.4v-6.6h2.6l.5-3.4h-3.1V9.3c0-.5.3-.8.6-.8z" />,
  youtube: <><rect x="2.8" y="5.5" width="18.4" height="13" rx="4" /><path d="M10.2 9.2v5.6l4.8-2.8z" fill="currentColor" /></>,
  pinterest: <><circle cx="12" cy="12" r="8.6" /><path d="M10.6 20.2l1.6-6.6M11 13.2c.5 1.1 1.4 1.5 2.4 1.5 2 0 3.2-1.8 3.2-4 0-2.4-1.9-4-4.4-4-2.9 0-4.6 2-4.6 4.2 0 1 .4 1.9 1 2.3" /></>,
}

/** Footer sign-up (POST /newsletter). One success message whatever the address was; consent spelled out next to the button. */
function NewsletterForm() {
  const [email, setEmail] = useState('')
  const [state, setState] = useState({ s: 'idle', msg: '' }) // idle | busy | done | error
  const doneRef = useRef(null)
  const inputRef = useRef(null)
  const submit = async (e) => {
    e.preventDefault()
    const bad = emailProblem(email)
    if (bad) { setState({ s: 'error', msg: bad }); inputRef.current?.focus(); return }
    setState({ s: 'busy', msg: '' })
    try {
      await subscribe(email, 'footer')
      setState({ s: 'done', msg: NEWSLETTER_OK })
      setEmail('')
      setTimeout(() => doneRef.current?.focus(), 0)
    } catch (er) {
      setState({ s: 'error', msg: newsletterError(er) })
      inputRef.current?.focus()
    }
  }
  return (
    <section className="foot-news" aria-labelledby="nl-h">
      <div className="foot-news-copy">
        <p className="eyebrow"><i /> Newsletter</p>
        <h2 id="nl-h">New pieces, <em>first.</em></h2>
        <p>Occasional emails about new arrivals, room ideas and offers.</p>
      </div>
      {state.s === 'done' ? (
        <p className="foot-news-done" role="status" tabIndex={-1} ref={doneRef}><span aria-hidden="true">✓</span> {state.msg}</p>
      ) : (
        <form className="foot-news-form" onSubmit={submit} noValidate>
          <div className="news-form">
            <label className="sr-only" htmlFor="nl-email">Email address</label>
            <input ref={inputRef} id="nl-email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} maxLength={254} placeholder="Email address"
              value={email} onChange={(e) => { setEmail(e.target.value); if (state.s === 'error') setState({ s: 'idle', msg: '' }) }}
              aria-invalid={state.s === 'error' || undefined} aria-describedby={`nl-consent${state.s === 'error' ? ' nl-err' : ''}`} />
            <button className="btn btn-primary" type="submit" disabled={state.s === 'busy'}>{state.s === 'busy' ? 'Subscribing…' : 'Subscribe'}</button>
          </div>
          {state.s === 'error' && <p id="nl-err" className="cp-msg bad" role="alert">{state.msg}</p>}
          <p id="nl-consent" className="foot-consent">By subscribing you agree to receive marketing emails from Videm's Gallery. Unsubscribe any time with the link in every email.</p>
        </form>
      )}
    </section>
  )
}

/** Address, hours and contact links from settings.store. Each line is shown only when the shop has filled it in. */
function StoreContact({ info }) {
  return (
    <div className="foot-contact-col" id="store-contact">
      <h2 className="mono-label foot-h">Visit the gallery</h2>
      <address className="foot-contact">
        {info.address.length > 0 && <p className="foot-addr">{info.address.map((l, i) => <span key={i}>{l}</span>)}</p>}
        {info.hours.length > 0 && <p className="foot-hours"><span className="sr-only">Opening hours: </span>{info.hours.map((l, i) => <span key={i}>{l}</span>)}</p>}
        <ul>
          {info.phone && <li><a href={info.phone.href}><span className="fc-k">Call</span> {info.phone.label}</a></li>}
          {info.whatsapp && <li><a href={info.whatsapp.href} target="_blank" rel="noopener noreferrer"><span className="fc-k">WhatsApp</span> {info.whatsapp.label}<span className="sr-only"> (opens in a new tab)</span></a></li>}
          {info.email && <li><a href={info.email.href}><span className="fc-k">Email</span> <span className="fc-mail">{info.email.label}</span></a></li>}
          {info.mapUrl && <li><a href={info.mapUrl} target="_blank" rel="noopener noreferrer" className="fc-map">Get directions <span aria-hidden="true">↗</span><span className="sr-only"> (opens in a new tab)</span></a></li>}
        </ul>
      </address>
    </div>
  )
}

export default function Footer() {
  const cats = useCategories()
  const info = storeInfo(useSettings().data)
  return (
    <footer className="site-footer">
      <div className="wrap"><NewsletterForm /></div>
      <div className={`wrap foot-grid ${info.hasContact ? '' : 'three'}`}>
        <div className="foot-brand">
          <img src="/brand/logo-full.png" alt="Videm's Gallery — Furniture & Interior" width="913" height="658" loading="lazy" />
          <p>{info.tagline || BRAND_LINE}</p>
          {info.social.length > 0 && (
            <ul className="foot-social" aria-label="Follow us">
              {info.social.map((s) => (
                <li key={s.key}>
                  <a href={s.href} target="_blank" rel="noopener noreferrer" aria-label={`${s.label} (opens in a new tab)`}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{SOCIAL_ICONS[s.key]}</svg>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <h2 className="mono-label foot-h">Shop</h2>
          <ul>
            {(cats.data || []).slice(0, 6).map((c) => <li key={c.slug}><Link to={`/shop?cat=${c.slug}`}>{c.name}</Link></li>)}
            {!cats.data && <li><Link to="/shop">All furniture</Link></li>}
          </ul>
        </div>
        <div>
          <h2 className="mono-label foot-h">Help</h2>
          <ul>
            <li><Link to="/track">Track your order</Link></li>
            <li><Link to="/account">My account</Link></li>
            <li><Link to="/wishlist">Wishlist</Link></li>
          </ul>
        </div>
        {info.hasContact && <StoreContact info={info} />}
      </div>
      <div className="wrap foot-bar">
        <span>© {YEAR} {info.name || "Videm's Gallery"}. All rights reserved.</span>
        <span className="foot-legal">Privacy · Terms</span>
      </div>
    </footer>
  )
}
