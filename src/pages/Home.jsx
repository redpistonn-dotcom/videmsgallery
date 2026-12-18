import { useState } from 'react'
import { Link } from 'react-router-dom'
import HeroOffers from '../components/HeroOffers'
import ComboScene, { defaultPieces, hotspots } from '../components/ComboScene'
import FurnitureArt from '../components/FurnitureArt'
import ProductArt from '../components/ProductArt'
import ProductCard from '../components/ProductCard'
import Slider from '../components/Slider'
import { Arrow, CopyCode } from '../components/Bits'
import { Async, ErrorState, ProductCardSkeleton, Skel } from '../components/ui/States'
import { useCart } from '../context/CartContext'
import { useAuth } from '../context/AuthContext'
import { useCategories, useCombos, useSettings, deliveryRule } from '../hooks/useShop'
import { useQuery } from '../hooks/useQuery'
import { getProducts } from '../lib/shop'
import { comboLine, productLine } from '../lib/cartItem'
import { budgets, craft, services } from '../content/home'
import { homeContent } from '../lib/store'
import { SIZES } from '../lib/images'
import { getFeaturedReviews } from '../lib/reviews'
import { Stars } from '../components/Stars'
import { inr, off } from '../lib/money'
import { useSeo } from '../lib/seo'

export default function Home() {
  useSeo({ title: null })
  return (
    <main>
      <HeroOffers />
      <Categories />
      <Budget />
      <RoomExplorer />
      <OffersDeals />
      <Trending />
      <Craft />
      <Reviews />
      <Services />
      <Newsletter />
    </main>
  )
}

function Head({ eyebrow, title, em, right }) {
  return (
    <header className="sec-head">
      <div>
        <p className="eyebrow"><i /> {eyebrow}</p>
        <h2>{title} <em>{em}</em></h2>
      </div>
      {right}
    </header>
  )
}

/* ───── Shop by category ───── */
function Categories() {
  const q = useCategories()
  return (
    <section className="section">
      <div className="wrap">
        <Head eyebrow="Shop by type" title="Find your" em="piece" right={<Link to="/shop" className="link-arrow">View all →</Link>} />
        <Async q={q} compact skeleton={<div className="cat-skel" role="status" aria-busy="true" aria-label="Loading categories">{Array.from({ length: 5 }, (_, i) => <Skel key={i} h={170} r="18px" />)}</div>}>
          {(cats) => cats.length === 0 ? <p className="sec-note">Categories are coming soon.</p> : (
            <Slider per={4} label="categories" className="cat-slider">
              {cats.map((c) => (
                <li key={c.slug}>
                  <Link to={`/shop?cat=${c.slug}`} className="cat-tile">
                    <div className="cat-art"><ProductArt image={c.image} kind={c.kind} tone={c.tone} alt="" sizes={SIZES.tile} /></div>
                    <span>{c.name}</span>
                    <em className="cat-go">Explore <b aria-hidden="true">→</b></em>
                  </Link>
                </li>
              ))}
            </Slider>
          )}
        </Async>
      </div>
    </section>
  )
}

/* ───── Shop the room: styled room with numbered hotspots ───── */
function RoomExplorer() {
  const { add } = useCart()
  const q = useCombos()
  const [ri, setRi] = useState(0)
  const [hi, setHi] = useState(0)
  const combos = q.data || []
  const c = combos[Math.min(ri, Math.max(combos.length - 1, 0))]
  const pick = (i) => { setRi(i); setHi(0) }

  return (
    <section className="section tint">
      <div className="wrap">
        {q.loading && (
          <div role="status" aria-busy="true" aria-label="Loading rooms"><Head eyebrow="Shop the room" title="Tap a piece," em="see the price" /><Skel h={380} r="26px" /></div>
        )}
        {q.error && (<><Head eyebrow="Shop the room" title="Tap a piece," em="see the price" /><ErrorState error={q.error} onRetry={q.refetch} compact /></>)}
        {c && <RoomBody key={c.id} combos={combos} c={c} ri={ri} hi={hi} pick={pick} setHi={setHi} add={add} />}
      </div>
    </section>
  )
}

function RoomBody({ combos, c, ri, hi, pick, setHi, add }) {
  const pieces = defaultPieces(c)
  const spots = hotspots(pieces)
  const sel = spots[Math.min(hi, spots.length - 1)]?.product
  return (
    <>
      <header className="sec-head">
        <div>
          <p className="eyebrow"><i /> Shop the room</p>
          <h2>Tap a piece, <em>see the price</em></h2>
        </div>
        <div className="d4-tabs" role="tablist" aria-label="Choose room">
          {combos.map((r, i) => (
            <button key={r.id} role="tab" aria-selected={i === ri} className={i === ri ? 'on' : ''} onClick={() => pick(i)}>
              {r.room}<small>{r.slots.length} pieces</small>
            </button>
          ))}
        </div>
      </header>

      <div className="d4-stage">
        <div className="d4-room">
          <ComboScene combo={c} index={ri} pieces={pieces} />
          {spots.map((s, k) => (
            <button
              key={`${s.product.id}-${k}`}
              className={`hot ${k === hi ? 'on' : ''}`}
              style={{ left: `${s.left}%`, top: `${s.top}%` }}
              onClick={() => setHi(k)}
              aria-label={`${k + 1}. ${s.product.name}, ${inr(s.product.price)}`}
              aria-pressed={k === hi}
            >{k + 1}</button>
          ))}
          {sel && (
            <div className="d4-pop" key={sel.id}>
              <FurnitureArt kind={sel.kind} tone={sel.tone} />
              <div>
                <h3>{sel.name}</h3>
                <p><strong>{inr(sel.price)}</strong> {off(sel.price, sel.mrp) > 0 && <><s>{inr(sel.mrp)}</s> <span className="off">{off(sel.price, sel.mrp)}% off</span></>}</p>
              </div>
              <button className="btn btn-primary" disabled={sel.stock === 'out'} onClick={() => add(productLine(sel))}>{sel.stock === 'out' ? 'Sold out' : 'Add'}</button>
            </div>
          )}
        </div>

        <aside className="d4-panel">
          <p className="mono-label">Combo offer{c.mrp > c.basePrice ? ` · save ${inr(c.mrp - c.basePrice)}` : ''}</p>
          <h3 className="panel-title">{c.name}</h3>
          <p className="d4-blurb">{c.blurb}</p>
          <ol className="d4-list">
            {c.slots.map((s, k) => {
              const p = spots[k]?.product
              if (!p) return null
              return (
                <li key={s.id}>
                  <button className={k === hi ? 'on' : ''} onClick={() => setHi(k)}>
                    <span className="n">{k + 1}</span>
                    <span className="nm">{s.qty > 1 ? `${s.qty}× ` : ''}{p.name}</span>
                    <span className="pr">{inr(p.price * (s.qty || 1))}</span>
                  </button>
                </li>
              )
            })}
          </ol>
          <div className="d4-total">
            <div><small className="mono-label">Combo price</small><p><strong>{inr(c.basePrice)}</strong> <s>{inr(c.mrp)}</s></p></div>
            {c.mrp > c.basePrice && <span className="off">Save {inr(c.mrp - c.basePrice)}</span>}
          </div>
          <button className="btn btn-primary btn-cta block" disabled={!c.available} onClick={() => add(comboLine(c, null, pieces))}>{c.available ? <>Add whole room <Arrow /></> : 'Currently unavailable'}</button>
          <Link to={`/combo/${c.slug}`} className="btn btn-ghost block">Swap pieces & customise</Link>
        </aside>
      </div>
    </>
  )
}

/* ───── Offers: best deal (from the API) + offer chips (settings.home, edited in the admin) ───── */
function OffersDeals() {
  const { add } = useCart()
  const q = useQuery(['deal'], (signal) => getProducts({ sale: true, inStock: true, sort: 'off', limit: 1 }, signal).then((r) => r.items[0] || null))
  const { offerChips } = homeContent(useSettings().data)
  const deal = q.data
  return (
    <section className="section">
      <div className="wrap">
        <Head eyebrow="Offers" title="Today's" em="best deals" />
        <div className={`offers-grid ${offerChips.length ? '' : 'single'}`}>
          {q.loading ? <Skel h={240} r="26px" className="fill-w" />
            : q.error ? <ErrorState error={q.error} onRetry={q.refetch} compact />
            : deal ? (
              <article className="deal-card">
                <div>
                  <span className="mono-label">Biggest saving right now</span>
                  <h3>{deal.name}</h3>
                  <p className="t-price"><strong>{inr(deal.price)}</strong> <s>{inr(deal.mrp)}</s> <span className="off">{off(deal.price, deal.mrp)}% off</span></p>
                  <p className="d4-blurb">{deal.material}</p>
                  <div className="t-actions" style={{ marginTop: 14 }}>
                    <button className="btn btn-primary btn-cta" onClick={() => add(productLine(deal))}>Add to cart <Arrow /></button>
                    <Link to={`/product/${deal.slug}`} className="btn btn-ghost">View details</Link>
                  </div>
                </div>
                <div className="deal-art"><ProductArt p={deal} alt={deal.name} sizes={SIZES.deal} /></div>
              </article>
            ) : <article className="deal-card"><div><h3>Offers are on their way</h3><p className="d4-blurb">Check back soon, or browse the full collection.</p><div className="t-actions"><Link to="/shop" className="btn btn-primary">Browse furniture</Link></div></div></article>}
          {offerChips.length > 0 && (
            <div className="coupon-list">
              {offerChips.map((c) => (
                <article key={c.code} className="coupon">
                  <div><h3>{c.title}</h3>{c.note && <p>{c.note}</p>}</div>
                  <CopyCode code={c.code} />
                </article>
              ))}
              <p className="fine left">Apply a code in your cart. Whether it applies is confirmed there.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

/* ───── Trending (server rails: tag / sort) ───── */
const RAILS = { new: { tag: 'New' }, best: { tag: 'Bestseller' }, sale: { sale: true, sort: 'off' } }
function Trending() {
  const [tab, setTab] = useState('new')
  const q = useQuery(['rail', tab], (signal) => getProducts({ ...RAILS[tab], inStock: false, limit: 8 }, signal).then((r) => r.items))
  // a rail with fewer than 4 tagged products is topped up with popular ones so the row never looks empty
  const need = q.data && q.data.length < 4
  const topUp = useQuery(['rail', 'pop'], (signal) => getProducts({ sort: 'pop', limit: 8 }, signal).then((r) => r.items), { enabled: !!need })
  const list = q.data ? [...q.data, ...(need ? (topUp.data || []).filter((p) => !q.data.some((x) => x.id === p.id)) : [])].slice(0, 8) : null
  return (
    <section className="section tint">
      <div className="wrap">
        <header className="sec-head">
          <div>
            <p className="eyebrow"><i /> Handpicked for you</p>
            <h2>Trending <em>now</em></h2>
          </div>
          <div className="tabs" role="tablist" aria-label="Product rails">
            {[['new', 'New arrivals'], ['best', 'Bestsellers'], ['sale', 'Best offers']].map(([k, l]) => (
              <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
            ))}
          </div>
        </header>
        {q.error ? <ErrorState error={q.error} onRetry={q.refetch} compact />
          : !list ? <div className="p-grid rail-skel" role="status" aria-busy="true" aria-label="Loading products">{Array.from({ length: 4 }, (_, i) => <ProductCardSkeleton key={i} />)}</div>
          : list.length === 0 ? <p className="sec-note">No products here yet.</p>
          : <Slider per={4} label="products" key={tab}>{list.map((p) => <li key={p.id}><ProductCard p={p} from="home-rail" /></li>)}</Slider>}
      </div>
    </section>
  )
}

function Craft() {
  return (
    <section className="section">
      <div className="wrap">
        <Head eyebrow="Why Videm's Gallery" title="Built to" em="last" />
        <div className="craft-grid">
          {craft.map(([n, t, d]) => (
            <article key={n} className="craft-card"><span className="mono-label gold">{n}</span><h3>{t}</h3><p>{d}</p></article>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ───── Real reviews: approved, verified-purchase, 4★+ (GET /reviews/featured). The section is left out when there are none. ───── */
function Reviews() {
  const q = useQuery(['reviews', 'featured'], (signal) => getFeaturedReviews(6, signal), { staleTime: 5 * 60_000 })
  const items = q.data || []
  if (!items.length) return null // loading, none yet, or unavailable: no placeholder testimonials, ever
  return (
    <section className="section tint" aria-labelledby="h-loved">
      <div className="wrap">
        <header className="sec-head">
          <div>
            <p className="eyebrow"><i /> Verified buyers</p>
            <h2 id="h-loved">What customers <em>say</em></h2>
          </div>
        </header>
        <div className="review-grid" tabIndex={0} role="region" aria-label="Customer reviews">
          {items.map((r) => (
            <figure key={r.id} className="review">
              <Stars value={r.rating} />
              {r.title && <h3 className="review-title">{r.title}</h3>}
              <blockquote>{r.body}</blockquote>
              <figcaption>
                <strong>{r.author}</strong>
                {r.product?.slug ? <Link to={`/product/${r.product.slug}`} className="review-prod">{r.product.name}</Link> : r.product?.name && <span>{r.product.name}</span>}
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  )
}

function Newsletter() {
  const { isAuthed, loading } = useAuth()
  if (isAuthed || loading) return null // an account invitation is only for guests
  return (
    <section className="section tight">
      <div className="wrap"><div className="news">
        <div>
          <h2>Keep your favourites <em>in one place</em></h2>
          <p>Create an account to save your wishlist and addresses, check out faster and follow every order.</p>
        </div>
        <div className="news-form">
          <Link to="/register" className="btn btn-primary">Create account</Link>
        </div>
      </div></div>
    </section>
  )
}

/* ───── Shop by budget ───── */
function Budget() {
  return (
    <section className="budget-band">
      <div className="wrap budget-row">
        <span className="mono-label">Shop by budget</span>
        {budgets.map(([l, v]) => <Link key={v} to={`/shop?max=${v}`} className="budget">{l}</Link>)}
      </div>
    </section>
  )
}

/* ───── Services ───── */
const ICONS = {
  truck: <><rect x="2" y="7" width="12" height="9" rx="1" /><path d="M14 10h4l3 3v3h-7z" /><circle cx="7" cy="18" r="2" /><circle cx="17" cy="18" r="2" /></>,
  tool: <><path d="M14 6l4 4-8 8H6v-4z" /><path d="M13 7l4 4" /></>,
  shield: <><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" /><path d="M9 12l2 2 4-4" /></>,
  card: <><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M3 10h18" /><path d="M7 15h3" /></>,
}
function Services() {
  const rule = deliveryRule(useSettings().data)
  return (
    <section className="services">
      <ul className="wrap svc-row">
        {services.map(([t, d, ico]) => (
          <li key={t}>
            <span className="svc-ico"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[ico]}</svg></span>
            <div><strong>{t}</strong><small>{ico === 'truck' && rule?.freeAbove ? `Within ${rule.radiusKm} km on orders above ${inr(rule.freeAbove)}` : d}</small></div>
          </li>
        ))}
      </ul>
    </section>
  )
}
