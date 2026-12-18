import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import ComboScene, { defaultPieces } from './ComboScene'
import FurnitureArt from './FurnitureArt'
import { Skel } from './ui/States'
import { useCombos, useSettings } from '../hooks/useShop'
import { homeContent } from '../lib/store'
import { inr, off } from '../lib/money'

const DELAY = 5000

/** Trust line under the hero: settings.home.trust from the admin (max 4). Nothing is shown when the shop has not written one. */
function TrustLine() {
  const { trust } = homeContent(useSettings().data)
  if (!trust.length) return null
  return <ul className="wrap hero2-trust" aria-label="Why shop with us">{trust.map((t) => <li key={t}>{t}</li>)}</ul>
}

// Shown while combos load, and when the API is down or has no combos: the site never opens blank.
function HeroFallback({ loading, onRetry }) {
  if (loading) {
    // skeleton only: no copy that would be swapped for the real offer a moment later
    return (
      <section className="hero3 hero-skel" role="status" aria-busy="true" aria-label="Loading offers">
        <div className="wrap h3-grid">
          <div className="h3-copy"><Skel w={180} h={12} /><Skel w="80%" h={46} /><Skel w="60%" h={46} /><Skel w="90%" h={14} /><Skel w="70%" h={14} /><Skel w={240} h={52} r="999px" /></div>
          <div className="h3-visual"><Skel className="fill" r="0" /></div>
        </div>
      </section>
    )
  }
  return (
    <section className="hero3 hero-static" aria-label="Welcome">
      <div className="wrap h3-grid">
        <div className="h3-copy">
          <p className="eyebrow"><i /> Videm's Gallery</p>
          <h1>Furniture made to <em>live with.</em></h1>
          <p className="h3-blurb">Solid-wood sofas, beds, dining sets and curated room combos, delivered and assembled by our own team.</p>
          <div className="h3-buy">
            <Link to="/shop" className="btn btn-primary btn-cta">Browse furniture <span className="arr" aria-hidden="true">→</span></Link>
            {onRetry && <button className="link-btn" onClick={onRetry}>Reload combo offers</button>}
          </div>
        </div>
        <div className="h3-visual hero-art" aria-hidden="true"><FurnitureArt kind="sofa" tone="#7B1E2E" /></div>
      </div>
      <TrustLine />
    </section>
  )
}

export default function HeroOffers() {
  const q = useCombos()
  const combos = q.data || []
  const [i, setI] = useState(0)
  const [hold, setHold] = useState(false)
  const [playing, setPlaying] = useState(true)
  const touch = useRef(null)
  const n = combos.length
  const go = useCallback((k) => setI(((k % Math.max(n, 1)) + Math.max(n, 1)) % Math.max(n, 1)), [n])

  // One slide at a time, auto-advance; paused on hover/focus/touch and for reduced motion.
  useEffect(() => {
    if (!n || !playing || hold || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined
    const id = setTimeout(() => go(i + 1), DELAY)
    return () => clearTimeout(id)
  }, [i, hold, playing, go, n])

  if (q.loading) return <HeroFallback loading />
  if (q.error || !n) return <HeroFallback onRetry={q.error ? q.refetch : undefined} />

  const onTouchEnd = (e) => {
    if (touch.current == null) return
    const dx = e.changedTouches[0].clientX - touch.current
    if (Math.abs(dx) > 40) go(i + (dx < 0 ? 1 : -1))
    touch.current = null
    setTimeout(() => setHold(false), 3000)
  }

  return (
    <section
      className="hero3"
      aria-roledescription="carousel"
      aria-label="Combo offers"
      onFocus={() => setHold(true)}
      onBlur={() => setHold(false)}
      onTouchStart={(e) => { touch.current = e.touches[0].clientX; setHold(true) }}
      onTouchEnd={onTouchEnd}
    >
      <div className="h3-track" style={{ transform: `translateX(-${i * 100}%)` }}>
        {combos.map((c, k) => {
          const pct = off(c.basePrice, c.mrp)
          const pieces = defaultPieces(c)
          return (
            <article key={c.id} className="h3-slide" aria-hidden={k !== i} inert={k !== i} aria-label={`${k + 1} of ${n}`}>
              <div className="wrap h3-grid">
                <div className="h3-copy">
                  <p className="eyebrow"><i /> Combo offer · {c.room}</p>
                  {pct > 0 && <span className="h3-badge">{pct}% off</span>}
                  {k === 0 ? <h1>{c.name}</h1> : <h2 className="h1-like">{c.name}</h2>}
                  <p className="h3-blurb">{c.blurb}</p>
                  <ul className="h3-items">
                    {c.slots.map((s) => {
                      const p = pieces.find((x) => x.id === s.default)
                      return p ? <li key={s.id}>{s.qty > 1 ? `${s.qty}× ` : ''}{p.name}</li> : null
                    })}
                  </ul>
                  <div className="h3-buy">
                    <p className="h3-price"><strong>{inr(c.basePrice)}</strong> <s>{inr(c.mrp)}</s> {c.mrp > c.basePrice && <em>Save {inr(c.mrp - c.basePrice)}</em>}</p>
                    <Link to={`/combo/${c.slug}`} className="btn btn-primary btn-cta">Customise combo <span className="arr" aria-hidden="true">→</span></Link>
                  </div>
                </div>
                <div className="h3-visual"><ComboScene combo={c} index={k} pieces={pieces} /></div>
              </div>
            </article>
          )
        })}
      </div>

      <div className="wrap h3-controls">
        <button className="h3-pp" aria-pressed={!playing} aria-label={playing ? 'Pause slideshow' : 'Play slideshow'} onClick={() => setPlaying(!playing)}>{playing ? '❚❚' : '▶'}</button>
        <div className="h3-dots" role="group" aria-label="Choose offer">
          {combos.map((c, k) => (
            <button key={c.id} aria-current={k === i} aria-label={c.name} className={k === i ? 'on' : ''} onClick={() => go(k)} />
          ))}
        </div>
        <div className="h3-arrows">
          <button onClick={() => go(i - 1)} aria-label="Previous offer"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg></button>
          <button onClick={() => go(i + 1)} aria-label="Next offer"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg></button>
        </div>
      </div>

      <TrustLine />
    </section>
  )
}
