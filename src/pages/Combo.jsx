import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import ComboScene from '../components/ComboScene'
import ProductArt from '../components/ProductArt'
import { ErrorState, Skel } from '../components/ui/States'
import { useCart } from '../context/CartContext'
import { useCombos } from '../hooks/useShop'
import { useQuery } from '../hooks/useQuery'
import { ApiError } from '../lib/api'
import { getCombo, quoteCombo } from '../lib/shop'
import { comboLine } from '../lib/cartItem'
import { SIZES } from '../lib/images'
import { inr, signed } from '../lib/money'
import { useSeo } from '../lib/seo'
import { track } from '../lib/analytics'

export default function Combo() {
  const { slug } = useParams()
  const q = useQuery(['combo', slug], (signal) => getCombo(slug, signal), { staleTime: 30_000 })
  useSeo({ title: q.data?.seo?.title || q.data?.name || 'Room combo', description: q.data?.seo?.description || undefined, canonicalPath: `/combo/${slug}` })
  useEffect(() => { if (q.data) track('combo_view', { comboSlug: q.data.slug }) }, [q.data?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  if (q.loading) {
    return (
      <main className="wrap combo-page" role="status" aria-busy="true" aria-label="Loading combo">
        <div className="crumbs"><Skel w={240} h={14} /></div>
        <div className="combo-layout"><Skel h={420} r="26px" className="fill-w" /><div className="combo-panel"><Skel w="60%" h={40} /><Skel w="100%" h={70} /><Skel w="100%" h={150} r="18px" /><Skel w="100%" h={150} r="18px" /></div></div>
      </main>
    )
  }
  if (q.error) return <main className="wrap combo-page"><ErrorState error={q.error} onRetry={q.refetch} title={q.error.status === 404 ? 'That combo is not available' : undefined} /></main>
  return q.data ? <ComboView key={q.data.id} combo={q.data} /> : null
}

function ComboView({ combo }) {
  const { add } = useCart()
  const tabs = useCombos()
  const byId = useMemo(() => new Map(combo.products.map((p) => [p.id, p])), [combo])
  const [pick, setPick] = useState(() => Object.fromEntries(combo.slots.map((s) => [s.id, s.default])))
  const [quote, setQuote] = useState(null) // the SERVER's price for the current picks
  const [state, setState] = useState('loading') // loading | ok | error
  const [err, setErr] = useState(null)
  const [retry, setRetry] = useState(0)

  // only the slots the customer changed are sent
  const changed = useMemo(() => Object.fromEntries(combo.slots.filter((s) => pick[s.id] !== s.default).map((s) => [s.id, pick[s.id]])), [combo, pick])
  const changedKey = JSON.stringify(changed)

  useEffect(() => {
    setState('loading')
    const ctl = new AbortController()
    const t = setTimeout(() => {
      quoteCombo(combo.slug, JSON.parse(changedKey), ctl.signal)
        .then((r) => { setQuote(r); setErr(null); setState('ok') })
        .catch((e) => {
          if (ctl.signal.aborted || (e instanceof ApiError && e.isAbort)) return
          setErr(e instanceof ApiError ? e : null)
          setState('error')
        })
    }, 180)
    return () => { clearTimeout(t); ctl.abort() }
  }, [combo.slug, changedKey, retry])

  const lineBy = new Map((quote?.lines || []).map((l) => [l.slotId, l]))
  const pieces = combo.slots.map((s) => byId.get(pick[s.id])).filter(Boolean)
  const untouched = Object.keys(changed).length === 0
  const fresh = state === 'ok' && quote
  const finalPrice = fresh ? quote.finalPrice : untouched ? combo.basePrice : null // an unchanged combo's price is the API's own base price
  const original = quote?.originalPrice ?? combo.basePrice
  const mrp = fresh ? quote.mrp : untouched ? combo.mrp : null
  const saving = fresh ? quote.saving : untouched ? combo.mrp - combo.basePrice : null
  const outOfStock = state === 'error' && err?.code === 'OUT_OF_STOCK'
  const canAdd = state !== 'error' && !(state === 'loading' && !untouched) && combo.available !== false

  const addCombo = () => add(comboLine(combo, changed, pieces))

  return (
    <main className="wrap combo-page">
      <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link><span>/</span><span>Room combos</span><span>/</span><span>{combo.name}</span></nav>

      {tabs.data?.length > 1 && (
        <div className="combo-tabs">
          {tabs.data.map((c) => <Link key={c.id} to={`/combo/${c.slug}`} className={c.id === combo.id ? 'on' : ''} aria-current={c.id === combo.id ? 'page' : undefined}>{c.room}</Link>)}
        </div>
      )}

      <div className="combo-layout">
        <div className="combo-visual">
          <ComboScene combo={combo} index={Math.max(0, (tabs.data || []).findIndex((c) => c.id === combo.id))} pieces={pieces} />
          <span className="img-tag">Updates as you swap pieces</span>
        </div>

        <div className="combo-panel">
          <p className="eyebrow"><i /> {combo.room} combo</p>
          <h1>{combo.name}</h1>
          <p className="combo-blurb">{combo.blurb}</p>

          <h2 className="sr-only">Pieces in this combo</h2>
          <ol className="slot-list">
            {combo.slots.map((s, i) => {
              const chosen = byId.get(pick[s.id])
              const def = byId.get(s.default)
              const line = lineBy.get(s.id)
              const isChanged = pick[s.id] !== s.default
              const delta = fresh && line ? line.delta : isChanged ? null : 0
              if (!chosen) return null
              return (
                <li key={s.id} className="slot">
                  <div className="slot-head">
                    <span className="mono-label">{i + 1}. {s.label}</span>
                    {isChanged && <button className="link-btn" onClick={() => setPick({ ...pick, [s.id]: s.default })}>Reset to {def?.name}</button>}
                  </div>
                  <div className="slot-current">
                    <div className="slot-thumb"><ProductArt p={chosen} alt="" sizes={SIZES.line} /></div>
                    <div>
                      <h3>{s.qty > 1 ? `${s.qty}× ` : ''}{chosen.name}</h3>
                      <p className="mono-label">{chosen.material}</p>
                    </div>
                    <span className={`delta ${delta > 0 ? 'up' : delta < 0 ? 'down' : ''}`}>
                      {delta === null ? <Skel w={56} h={14} className="inline" /> : signed(delta)}
                    </span>
                  </div>
                  {s.options.length > 1 && (
                    <div className="swap" role="radiogroup" aria-label={`Replace ${s.label}`}>
                      {s.options.map((id) => {
                        const o = byId.get(id)
                        if (!o) return null
                        const on = pick[s.id] === id
                        const out = o.stock === 'out'
                        return (
                          <button key={id} role="radio" aria-checked={on} className={on ? 'on' : ''} onClick={() => setPick({ ...pick, [s.id]: id })} disabled={out && !on}>
                            <ProductArt p={o} alt="" sizes="120px" />
                            <span className="sw-name">{o.name}</span>
                            <span className="sw-delta">{out ? 'Out of stock' : id === s.default ? `Original · ${inr(o.price)}` : inr(o.price)}</span>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </li>
              )
            })}
          </ol>

          <div className="price-box" aria-live="polite" aria-busy={state === 'loading'}>
            <div className="sum"><span>Original combo price</span><span>{inr(original)}</span></div>
            {fresh && quote.lines.filter((l) => l.changed).map((l) => (
              <div key={l.slotId} className="sum swapline">
                <span>{l.default.name} → <strong>{l.chosen.name}</strong></span>
                <span className={l.delta > 0 ? 'up' : 'down'}>{signed(l.delta)}</span>
              </div>
            ))}
            <div className={`sum total ${state === 'loading' && !untouched ? 'stale' : ''}`}><span>Your combo price</span><span>{finalPrice === null ? <Skel w={90} h={20} className="inline" /> : inr(finalPrice)}</span></div>
            {saving !== null && saving > 0 && <p className="saving"><span>You save {inr(saving)} vs. buying separately</span><span className="saving-mrp">MRP <s>{inr(mrp)}</s></span></p>}
            {state === 'error' && (
              <p className="cp-msg bad" role="alert">
                {outOfStock ? 'One of the chosen pieces is out of stock. Pick another option.' : err?.isNetwork ? "We couldn't reach the shop to price this combo." : (err?.message || "We couldn't price this combination.")}
                {!outOfStock && <> <button className="link-btn" onClick={() => setRetry((r) => r + 1)}>Try again</button></>}
              </p>
            )}
            <button className="btn btn-primary block" onClick={addCombo} disabled={!canAdd}>{state === 'loading' && !untouched ? 'Updating price…' : combo.available === false ? 'Currently unavailable' : 'Add combo to cart'}</button>
          </div>
        </div>
      </div>
    </main>
  )
}
