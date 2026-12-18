import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useCart } from '../context/CartContext'
import { useWishlist } from '../context/WishlistContext'
import { useAuth } from '../context/AuthContext'
import { useCategories, useCombos, useSettings } from '../hooks/useShop'
import { getProducts } from '../lib/shop'
import { safeTerm, track } from '../lib/analytics'
import { homeContent } from '../lib/store'
import { inr } from '../lib/money'
import ProductArt from './ProductArt'
import { SIZES } from '../lib/images'

const Icon = ({ d, label }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-label={label} aria-hidden={label ? undefined : 'true'}>
    {d}
  </svg>
)
const searchIcon = <><circle cx="11" cy="11" r="7" /><line x1="20" y1="20" x2="16" y2="16" /></>
const userIcon = <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></>

// Search box with live suggestions from GET /products?q= (debounced, the previous request is aborted).
function SearchBox({ className = '', onDone, id }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [res, setRes] = useState({ state: 'idle', items: [], total: 0 })
  const nav = useNavigate()
  const term = q.trim()
  const listId = `sg-${id}`

  useEffect(() => {
    if (term.length < 2) { setRes({ state: 'idle', items: [], total: 0 }); return undefined }
    setRes((r) => ({ ...r, state: 'loading' }))
    const ctl = new AbortController()
    const t = setTimeout(() => {
      getProducts({ q: term, limit: 5 }, ctl.signal)
        .then((r) => setRes({ state: 'ok', items: r.items, total: r.total }))
        .catch((e) => { if (!ctl.signal.aborted && !e.isAbort) setRes({ state: 'error', items: [], total: 0 }) })
    }, 250)
    return () => { clearTimeout(t); ctl.abort() }
  }, [term])

  const done = () => { setOpen(false); setQ(''); onDone?.() }
  const submit = (e) => {
    e.preventDefault()
    if (!term) return
    track('search', { props: { results: res.state === 'ok' ? res.total : -1, ...(safeTerm(term) ? { term: safeTerm(term) } : {}) } })
    nav(`/shop?q=${encodeURIComponent(term)}`)
    done()
  }
  const show = open && term.length >= 2

  return (
    <form className={`search ${className}`} onSubmit={submit} role="search" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
      <Icon d={searchIcon} />
      <input
        value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true) }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
        placeholder="Search furniture…"
        aria-label="Search products"
        role="combobox"
        aria-expanded={show}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        maxLength={100}
      />
      {show && (
        <div className="suggest" id={listId} role="listbox" aria-label="Search suggestions">
          {res.state === 'loading' && !res.items.length && <p className="sg-none" role="status">Searching…</p>}
          {res.state === 'error' && <p className="sg-none" role="status">Search is unavailable right now. Press Enter to search the shop.</p>}
          {res.state === 'ok' && !res.items.length && <p className="sg-none" role="status">No matches for “{term}”. Try “sofa”, “bed” or “dining”.</p>}
          {res.items.length > 0 && (
            <>
              {res.items.map((p) => (
                <Link key={p.id} to={`/product/${p.slug}`} className="sg" onClick={done} role="option" aria-selected="false">
                  <span className="sg-art"><ProductArt p={p} alt="" sizes={SIZES.mini} /></span>
                  <span className="sg-name">{p.name}<small>{p.material}</small></span>
                  <strong>{inr(p.price)}</strong>
                </Link>
              ))}
              <button type="submit" className="sg-all">See all {res.total > res.items.length ? `${res.total} ` : ''}results for “{term}” →</button>
            </>
          )}
        </div>
      )}
    </form>
  )
}

// Account entry: signed out -> "Sign in"; signed in -> a small menu (disclosure pattern, Esc closes, focus returns to the button).
function AccountMenu({ onNavigate }) {
  const { status, customer, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const btn = useRef(null)
  const loc = useLocation()
  const nav = useNavigate()

  useEffect(() => setOpen(false), [loc.pathname])
  useEffect(() => {
    if (!open) return undefined
    const key = (e) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus() } }
    const click = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('keydown', key)
    document.addEventListener('mousedown', click)
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('mousedown', click) }
  }, [open])

  if (status === 'loading') return <span className="icon-btn acct-skel" aria-hidden="true" />
  if (status !== 'authed') {
    return (
      <Link to="/login" state={{ from: loc.pathname + loc.search }} className="acct-link" aria-label="Sign in" onClick={onNavigate}>
        <Icon d={userIcon} /><span className="acct-text acct-signin">Sign in</span>
      </Link>
    )
  }
  const first = (customer?.name || 'Account').split(' ')[0]
  return (
    <div className="acct" ref={ref}>
      <button ref={btn} className="acct-link" aria-expanded={open} aria-haspopup="true" aria-controls="acct-panel" onClick={() => setOpen(!open)} aria-label={`Account menu for ${first}`}>
        <Icon d={userIcon} /><span className="acct-text acct-name">{first}</span>
      </button>
      {open && (
        <div className="acct-panel" id="acct-panel">
          <p className="acct-who"><strong>{customer?.name}</strong><small>{customer?.email || customer?.phone}</small></p>
          <Link to="/account" onClick={onNavigate}>My account</Link>
          <Link to="/account/orders" onClick={onNavigate}>My orders</Link>
          <Link to="/account/addresses" onClick={onNavigate}>Addresses</Link>
          <Link to="/wishlist" onClick={onNavigate}>Wishlist</Link>
          <button onClick={async () => { setOpen(false); onNavigate?.(); await logout(); nav('/') }}>Sign out</button>
        </div>
      )}
    </div>
  )
}

export default function Header() {
  const { count, setOpen, bump } = useCart()
  const wish = useWishlist()
  const { status, isAuthed } = useAuth()
  const cats = useCategories()
  const combos = useCombos()
  const settings = useSettings()
  const [menu, setMenu] = useState(false)
  const close = () => setMenu(false)
  const loc = useLocation()
  const announcement = homeContent(settings.data).announcement // edited in the admin; no bar at all when there is none
  const firstCombo = combos.data?.[0]?.slug

  useEffect(() => setMenu(false), [loc.pathname])
  // Mobile menu: Esc closes it
  useEffect(() => {
    if (!menu) return undefined
    const k = (e) => e.key === 'Escape' && setMenu(false)
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [menu])

  return (
    <>
    <div className={`menu-scrim ${menu ? 'show' : ''}`} onClick={close} aria-hidden="true" />
    <header className="site-header">
      <a className="skip" href="#content">Skip to content</a>
      {announcement && (
        <div className="announce">
          {announcement.link?.to ? <Link to={announcement.link.to}>{announcement.text}<span className="ann-arrow" aria-hidden="true">→</span></Link>
            : announcement.link?.href ? <a href={announcement.link.href}>{announcement.text}<span className="ann-arrow" aria-hidden="true">→</span></a>
            : <p className="ann-text">{announcement.text}</p>}
        </div>
      )}

      <div className="wrap head-main">
        <button className="icon-btn burger" onClick={() => setMenu(!menu)} aria-label="Menu" aria-expanded={menu} aria-controls="primary-nav">
          <Icon d={menu ? <><line x1="6" y1="6" x2="18" y2="18" /><line x1="18" y1="6" x2="6" y2="18" /></> : <><line x1="4" y1="7" x2="20" y2="7" /><line x1="4" y1="12" x2="20" y2="12" /><line x1="4" y1="17" x2="20" y2="17" /></>} />
        </button>

        <Link to="/" className="brand" aria-label="Videm's Gallery home" onClick={close}>
          <img src="/brand/logo-mark.png" alt="" />
          <span className="brand-copy"><strong>Videm's Gallery</strong><small>Furniture &amp; Interior</small></span>
        </Link>

        <nav id="primary-nav" className={`main-nav ${menu ? 'open' : ''}`} aria-label="Primary">
          <SearchBox className="nav-search" onDone={close} id="m" />
          <NavLink to="/" onClick={close}>Home</NavLink>
          {(cats.data || []).slice(0, 5).map((c) => (
            <NavLink key={c.slug} to={`/shop?cat=${c.slug}`} onClick={close}>{c.name}</NavLink>
          ))}
          {!cats.data && !cats.error && <span className="nav-skel" aria-hidden="true"><i /><i /><i /><i /></span>}
          <NavLink to={firstCombo ? `/combo/${firstCombo}` : '/shop'} className="nav-combo" onClick={close}>Room Combos</NavLink>
          <NavLink to="/shop?sale=1" className="nav-sale" onClick={close}>Offers</NavLink>
          <span className="nav-acct">
            {isAuthed ? <NavLink to="/account" onClick={close}>My account</NavLink> : status !== 'loading' && <NavLink to="/login" onClick={close}>Sign in / Register</NavLink>}
          </span>
        </nav>

        <div className="head-actions">
          <SearchBox id="d" />
          <AccountMenu onNavigate={close} />
          <Link to="/wishlist" className="icon-btn" aria-label={`Wishlist, ${wish.count} saved`} onClick={close}>
            <Icon d={<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />} />
            {wish.count > 0 && <span className="badge gold">{wish.count}</span>}
          </Link>
          <button className="icon-btn cart-btn" onClick={() => setOpen(true)} aria-label={`Cart, ${count} items`}>
            <Icon d={<><path d="M5 8h14l-1.2 11H6.2z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></>} />
            {count > 0 && <span className="badge" key={bump}>{count}</span>}
          </button>
        </div>
      </div>
    </header>
    </>
  )
}
