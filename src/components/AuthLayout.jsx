import FurnitureArt from './FurnitureArt'

const BENEFITS = [
  ['Your cart follows you', 'Start on your phone, finish on your laptop.'],
  ['Wishlist on every device', 'Save pieces and come back to them anywhere.'],
  ['Faster checkout', 'Saved addresses fill your delivery details.'],
  ['Every order in one place', 'Track status and see what is on its way.'],
]

/** Shared frame for sign in / register / reset: a focused card plus a quiet benefits panel on wide screens. */
export default function AuthLayout({ eyebrow, title, em, lead, children, footer, aside = true }) {
  return (
    <main className="wrap auth">
      <div className="auth-card">
        <p className="eyebrow"><i /> {eyebrow}</p>
        <h1>{title} {em && <em>{em}</em>}</h1>
        {lead && <p className="auth-lead">{lead}</p>}
        {children}
        {footer && <div className="auth-foot">{footer}</div>}
      </div>
      {aside && (
        <aside className="auth-side" aria-label="Why create an account">
          <div className="auth-art" aria-hidden="true"><FurnitureArt kind="sofa" tone="#F1DFAE" className="auth-art__furniture" /></div>
          <h2>Make it <em>yours</em></h2>
          <ul>{BENEFITS.map(([t, d]) => <li key={t}><strong>{t}</strong><span>{d}</span></li>)}</ul>
          <p className="auth-guest">An account is required to place an order.</p>
        </aside>
      )}
    </main>
  )
}

/** Only same-site relative paths are honoured as a post-login destination (no open redirect). */
export const safeNext = (v, fallback = '/') => (typeof v === 'string' && /^\/(?!\/)/.test(v) && !/^\/(login|register|forgot-password|reset-password)/.test(v) ? v : fallback)
