import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import FurnitureArt from '../components/FurnitureArt'
import ProductCard from '../components/ProductCard'
import Slider from '../components/Slider'
import { ErrorState, Skel } from '../components/ui/States'
import { useCart } from '../context/CartContext'
import { useWishlist } from '../context/WishlistContext'
import { useQuery } from '../hooks/useQuery'
import { useSettings, deliveryRule } from '../hooks/useShop'
import { checkDelivery, getProduct } from '../lib/shop'
import { ApiError } from '../lib/api'
import { productLine } from '../lib/cartItem'
import { SIZES, imgList, imgProps } from '../lib/images'
import { inr, off } from '../lib/money'
import { useSeo } from '../lib/seo'
import { track } from '../lib/analytics'
import { fmtAvg } from '../lib/reviews'
import { ProductReviews } from '../components/Reviews'

const SPEC_LABELS = { dimensions: 'Dimensions', weight: 'Weight', assembly: 'Assembly', warranty: 'Warranty' }
const VIEWS = [['front', 'Front'], ['angle', 'Angle'], ['detail', 'Detail'], ['room', 'In a room']]

function RoomShot({ kind, tone }) {
  return (
    <div className="pdp-room">
      <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <rect width="400" height="300" style={{ fill: 'var(--wall-0)' }} />
        <circle cx="310" cy="92" r="58" fill="#FBF8F3" stroke="var(--gold)" strokeWidth="5" />
        <rect y="236" width="400" height="64" style={{ fill: 'var(--floor)' }} />
        <rect y="234" width="400" height="3" style={{ fill: 'var(--floor-line)' }} opacity=".5" />
      </svg>
      <div className="pdp-room-art"><FurnitureArt kind={kind} tone={tone} /></div>
    </div>
  )
}

function PdpSkeleton() {
  return (
    <main className="wrap pdp" role="status" aria-busy="true" aria-label="Loading product">
      <div className="crumbs"><Skel w={220} h={14} /></div>
      <div className="pdp-grid">
        <div className="pdp-gallery"><Skel h={460} r="26px" className="fill-w" /></div>
        <div className="pdp-info"><Skel w="40%" h={12} /><Skel w="85%" h={40} /><Skel w="30%" h={16} /><Skel w="45%" h={30} /><Skel w="100%" h={90} r="18px" /><Skel w="100%" h={54} r="999px" /></div>
      </div>
    </main>
  )
}

export default function Product() {
  const { slug } = useParams()
  const q = useQuery(['product', slug], (signal) => getProduct(slug, signal), { staleTime: 30_000 })
  const p = q.data
  useSeo({ title: p?.seo?.title || p?.name, description: p?.seo?.description || undefined, canonicalPath: `/product/${slug}` })
  useEffect(() => { if (p) track('product_view', { productSlug: p.slug }) }, [p?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (q.loading) return <PdpSkeleton />
  if (q.error) return <main className="wrap pdp"><ErrorState error={q.error} onRetry={q.refetch} /></main>
  if (!p) return null
  return <ProductView key={p.id} p={p} />
}

function ProductView({ p }) {
  const { add } = useCart()
  const wish = useWishlist()
  const rule = deliveryRule(useSettings().data)
  // start on the first finish that is not sold out (finishes carry `stock` only when stock is counted per finish)
  const [fi, setFi] = useState(() => Math.max(0, (p.finishes || []).findIndex((x) => x.stock !== 'out')))
  const [view, setView] = useState('front')
  const [img, setImg] = useState(0)
  const [broken, setBroken] = useState(() => new Set()) // photo URLs that failed to load: shown as the illustration instead
  const [qty, setQty] = useState(1)
  const [tab, setTab] = useState('desc')
  const [pin, setPin] = useState('')
  const [pinRes, setPinRes] = useState(null) // { state: 'loading'|'ok'|'bad', ... }
  const buyRef = useRef(null)
  const [buyInView, setBuyInView] = useState(false)
  const pinCtl = useRef(null)

  // UI only: hide the mobile sticky bar while the inline buy row is on screen
  useEffect(() => {
    const el = buyRef.current
    if (!el || !('IntersectionObserver' in window)) return undefined
    const io = new IntersectionObserver(([e]) => setBuyInView(e.isIntersecting), { threshold: 0.6 })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  useEffect(() => () => pinCtl.current?.abort(), [])

  const fin = p.finishes || []
  const f = fin[fi] || null
  const price = p.price + (f?.priceDelta || 0)
  const mrp = p.mrp + (f?.priceDelta || 0)
  const pct = off(price, mrp)
  const stock = f?.stock || p.stock // per-finish stock when the shop counts it, else the product's
  const out = stock === 'out'
  const saved = wish.has(p.id)
  const tone = f?.tone || p.tone
  const photos = imgList(p)
  const photo = photos[Math.min(img, photos.length - 1)]
  const markBroken = (url) => setBroken((b) => (b.has(url) ? b : new Set(b).add(url)))
  const maxQty = 9

  const addToCart = () => add(productLine(p, f?.name), qty)

  const checkPin = async (e) => {
    e.preventDefault()
    if (!/^[1-9]\d{5}$/.test(pin)) return setPinRes({ state: 'bad', text: 'Enter a valid 6-digit pincode.' })
    pinCtl.current?.abort()
    const ctl = new AbortController()
    pinCtl.current = ctl
    setPinRes({ state: 'loading', text: 'Checking…' })
    try {
      const d = await checkDelivery(pin, price, ctl.signal)
      if (ctl.signal.aborted) return
      const days = d.estDays ? ` Usually ${d.estDays.min}–${d.estDays.max} days.` : ''
      if (!d.serviceable) setPinRes({ state: 'bad', text: `Sorry, we do not deliver to ${pin} yet.` })
      else if (d.zoneSource === 'pincode') {
        setPinRes({ state: 'ok', text: d.toBeConfirmed ? `${pin} is outside our regular delivery area. Our team will call you to arrange delivery and confirm the charge.` : d.free ? `Free delivery to ${pin}.${days}` : `Delivery to ${pin}: ${inr(d.charge)}.${days}`, zone: d.zoneName })
      } else {
        // no pincode list is loaded yet, so the server cannot tell which zone this is: say so honestly
        setPinRes({ state: 'ok', text: `We deliver and assemble with our own team${rule?.radiusKm ? ` within about ${rule.radiusKm} km of our showroom` : ''}. We'll confirm your zone, date and any charge at checkout.` })
      }
    } catch (err) {
      if (err instanceof ApiError && err.isAbort) return
      setPinRes({ state: 'bad', text: err instanceof ApiError && err.status === 400 ? 'Enter a valid 6-digit pincode.' : "We couldn't check delivery right now. Please try again." })
    }
  }

  const specs = useMemo(() => {
    const rows = [['Category', p.categoryName], ['Material', p.material]]
    if (f) rows.push(['Finish', f.name])
    for (const [k, v] of Object.entries(p.specs || {})) if (v) rows.push([SPEC_LABELS[k] || k.charAt(0).toUpperCase() + k.slice(1), String(v)])
    return rows.filter(([, v]) => v)
  }, [p, f])

  return (
    <main className="wrap pdp">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/">Home</Link><span>/</span><Link to={`/shop?cat=${p.category}`}>{p.categoryName}</Link><span>/</span><span>{p.name}</span>
      </nav>

      <div className="pdp-grid">
        {/* Gallery */}
        <div className="pdp-gallery">
          <div className="pdp-stage">
            {p.tag && <span className="chip">{p.tag}</span>}
            {photo && !broken.has(photo.url) ? (
              <img className="pdp-photo" {...imgProps(photo, { sizes: SIZES.pdp, priority: true })} alt={photo.alt || `${p.name}, image ${img + 1} of ${photos.length}`} onError={() => markBroken(photo.url)} />
            ) : photo ? (
              <div className="pdp-art front" role="img" aria-label={`${p.name} (illustration: the photo could not be loaded)`}><FurnitureArt kind={p.kind} tone={tone} /></div>
            ) : view === 'room' ? (
              <RoomShot kind={p.kind} tone={tone} />
            ) : (
              <div className={`pdp-art ${view}`}><FurnitureArt kind={p.kind} tone={tone} /></div>
            )}
          </div>
          {photos.length > 1 ? (
            <ul className="pdp-thumbs photos" aria-label="Product images">
              {photos.map((ph, k) => (
                <li key={ph.url}>
                  <button aria-current={img === k} className={img === k ? 'on' : ''} onClick={() => setImg(k)} aria-label={`Show image ${k + 1} of ${photos.length}`}>
                    <span className="pdp-thumb">{broken.has(ph.url) ? <FurnitureArt kind={p.kind} tone={tone} /> : <img {...imgProps(ph, { sizes: SIZES.thumb })} alt="" onError={() => markBroken(ph.url)} />}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : !photos.length && (
            <>
              <ul className="pdp-thumbs" aria-label="Product views">
                {VIEWS.map(([k, l]) => (
                  <li key={k}>
                    <button aria-pressed={view === k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>
                      <span className={`pdp-thumb ${k}`}>{k === 'room' ? <RoomShot kind={p.kind} tone={tone} /> : <FurnitureArt kind={p.kind} tone={tone} />}</span>
                      <small>{l}</small>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="pdp-note">Illustrations shown. Real product photos will replace these.</p>
            </>
          )}
        </div>

        {/* Buy box */}
        <div className="pdp-info">
          <p className="mono-label">{p.material}</p>
          <h1>{p.name}</h1>
          {p.reviews > 0 && fmtAvg(p.rating) && (
            <p className="rating pdp-rating"><a href="#reviews"><span aria-hidden="true">★</span> <span className="sr-only">Rated </span>{fmtAvg(p.rating)}<span className="sr-only"> out of 5</span> <em>({p.reviews} {p.reviews === 1 ? 'review' : 'reviews'})</em></a></p>
          )}

          <div className="pdp-price">
            <strong>{inr(price)}</strong>{pct > 0 && <><s>{inr(mrp)}</s><span className="off">{pct}% off</span></>}
          </div>
          <p className="pdp-tax">Inclusive of all taxes · {rule ? (price >= rule.freeAbove ? 'Free delivery' : `Delivery from ${inr(rule.charge)}`) + (rule.radiusKm ? ` within ${rule.radiusKm} km` : '') : 'Delivery calculated at checkout'}</p>

          <p className={`stock ${stock}`} role="status">
            <i /> {out ? (f?.stock ? `${f.name} is out of stock` : 'Out of stock') : stock === 'low' ? 'Only a few left' : 'In stock · ready to ship'}
          </p>

          {fin.length > 0 && (
            <fieldset className="pdp-field">
              <legend>Finish: <strong>{f?.name}</strong>{f?.priceDelta ? <span className="fin-delta"> ({f.priceDelta > 0 ? '+' : '−'}{inr(Math.abs(f.priceDelta))})</span> : null}</legend>
              <div className="swatches" role="radiogroup" aria-label="Finish">
                {fin.map((x, i) => (
                  <button key={x.name} role="radio" aria-checked={fi === i} aria-label={x.stock === 'out' ? `${x.name}, sold out` : x.name} title={x.stock === 'out' ? `${x.name} (sold out)` : x.name} className={[fi === i ? 'on' : '', x.stock === 'out' ? 'sold' : ''].filter(Boolean).join(' ')} onClick={() => setFi(i)}>
                    <span style={{ background: x.tone }} />
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          <div className="pdp-buy" ref={buyRef}>
            <div className="qty lg" role="group" aria-label="Quantity">
              <button onClick={() => setQty(Math.max(1, qty - 1))} aria-label="Decrease quantity" disabled={out || qty <= 1}>−</button>
              <span aria-live="polite">{qty}</span>
              <button onClick={() => setQty(Math.min(maxQty, qty + 1))} aria-label="Increase quantity" disabled={out || qty >= maxQty}>+</button>
            </div>
            <button className="btn btn-primary btn-cta" disabled={out} onClick={addToCart}>
              {out ? 'Out of stock' : 'Add to cart'} <span className="arr" aria-hidden="true">→</span>
            </button>
            <button className={`fav-lg ${saved ? 'on' : ''}`} onClick={() => wish.toggle(p)} aria-pressed={saved} aria-label={saved ? 'Remove from wishlist' : 'Add to wishlist'}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill={saved ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /></svg>
            </button>
          </div>

          <form className="pin" onSubmit={checkPin}>
            <label htmlFor="pin">Check delivery</label>
            <div>
              <input id="pin" inputMode="numeric" maxLength={6} placeholder="Enter 6-digit pincode" value={pin} onChange={(e) => { setPin(e.target.value.replace(/\D/g, '')); setPinRes(null) }} aria-describedby="pin-msg" autoComplete="postal-code" />
              <button className="btn btn-ghost" type="submit" disabled={pinRes?.state === 'loading'}>Check</button>
            </div>
            <p id="pin-msg" className={`pin-msg ${pinRes?.state === 'ok' ? 'ok' : 'bad'}`} role="status">{pinRes?.text}</p>
          </form>

          <ul className="pdp-perks">
            <li>Free assembly by our carpenters</li>
            <li>{p.specs?.warranty || '3 years warranty on structure'}</li>
            <li>Easy EMI on larger orders</li>
          </ul>

          {p.combos?.length > 0 && (
            <div className="pdp-combos">
              <p className="mono-label">Also available in a combo</p>
              {p.combos.map((c) => (
                <Link key={c.slug} to={`/combo/${c.slug}`}>
                  <span><strong>{c.name}</strong>{c.room ? ` · ${c.room}` : ''}</span>
                  <em>Customise <b aria-hidden="true">→</b></em>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Details */}
      <section className="pdp-details">
        <div className="tabs" role="tablist" aria-label="Product details">
          {[['desc', 'Description'], ['spec', 'Specifications'], ['ship', 'Delivery']].map(([k, l]) => (
            <button key={k} role="tab" id={`tab-${k}`} aria-selected={tab === k} aria-controls="pdp-panel" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>
        <div className="pdp-panel" role="tabpanel" id="pdp-panel" aria-labelledby={`tab-${tab}`}>
          {tab === 'desc' && (
            <div className="prose">
              {p.description ? p.description.split(/\n{2,}/).map((para, i) => <p key={i}>{para}</p>) : (
                <p>The {p.name} is crafted in {String(p.material || 'quality materials').toLowerCase()} with a clean, timeless profile that sits easily in modern and classic homes alike. Joinery is reinforced for everyday use, and every piece is finished by hand.</p>
              )}
            </div>
          )}
          {tab === 'spec' && (
            <table className="spec-table"><tbody>{specs.map(([k, v]) => <tr key={k}><th scope="row">{k}</th><td>{v}</td></tr>)}</tbody></table>
          )}
          {tab === 'ship' && (
            <div className="prose">
              <p><strong>Delivery.</strong> {rule ? `Orders within about ${rule.radiusKm} km of our showroom are delivered and assembled by our own team. Delivery is free on orders above ${inr(rule.freeAbove)}; otherwise a flat ${inr(rule.charge)} applies.` : 'Orders are delivered and assembled by our own team. The delivery charge, if any, is shown before you pay.'} Orders outside our delivery area are arranged separately: we will contact you after you order.</p>
              <p><strong>Returns & warranty.</strong> Structural warranty up to 3 years. Please inspect the product at delivery and report any damage within 48 hours.</p>
            </div>
          )}
        </div>
      </section>

      <ProductReviews product={p} />

      {/* Related */}
      {p.related?.length > 0 && (
        <section className="pdp-related">
          <header className="sec-head"><div><p className="eyebrow"><i /> You may also like</p><h2>Pairs <em>well with</em></h2></div></header>
          <Slider per={4} label="related products" key={p.id}>
            {p.related.map((r) => <li key={r.id}><ProductCard p={r} from="related" /></li>)}
          </Slider>
        </section>
      )}

      {/* Mobile sticky bar */}
      <div className={`pdp-sticky ${buyInView ? 'hide' : ''}`} inert={buyInView}>
        <div><strong>{inr(price)}</strong>{pct > 0 && <s>{inr(mrp)}</s>}</div>
        <button className="btn btn-primary" disabled={out} onClick={addToCart}>{out ? 'Out of stock' : 'Add to cart'}</button>
      </div>
    </main>
  )
}
