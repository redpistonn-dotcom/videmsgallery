import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import ProductCard from '../components/ProductCard'
import { EmptyState, ErrorState, GridSkeleton } from '../components/ui/States'
import { useCategories } from '../hooks/useShop'
import { useQuery } from '../hooks/useQuery'
import { SORTS, getProducts, shopParams } from '../lib/shop'
import { inr } from '../lib/money'
import { useSeo } from '../lib/seo'
import { track } from '../lib/analytics'

const rangeLabel = (min, max) => (min && max ? `${inr(min)} – ${inr(max)}` : max ? `Under ${inr(max)}` : `Above ${inr(min)}`)

export default function Shop() {
  const [sp, setSp] = useSearchParams()
  const params = shopParams(sp)
  const cats = useCategories()
  const cat = cats.data?.find((c) => c.slug === params.category)
  const q = useQuery(['shop', params], (signal) => getProducts(params, signal), { staleTime: 30_000 })
  const last = useRef(null)
  if (q.data) last.current = q.data
  const shown = q.data || (q.loading ? last.current : null) // keep the previous results (dimmed) while a new filter loads
  const gridRef = useRef(null)
  const [pr, setPr] = useState({ min: params.min ? String(params.min) : '', max: params.max ? String(params.max) : '' })
  useEffect(() => setPr({ min: params.min ? String(params.min) : '', max: params.max ? String(params.max) : '' }), [params.min, params.max])

  const title = cat ? cat.name : params.q ? `Results for “${params.q}”` : params.sale ? 'Offers' : params.min || params.max ? rangeLabel(params.min, params.max) : 'All furniture'
  const filtered = !!(params.q || params.min || params.max || params.sale || params.inStock || params.tag)
  useSeo({
    title: cat ? cat.seo?.title || cat.name : params.q ? `Search: ${params.q}` : params.sale ? 'Offers' : 'Shop all furniture',
    description: cat?.seo?.description || undefined,
    canonicalPath: cat && !filtered ? `/shop?cat=${cat.slug}` : '/shop',
    noindex: !!params.q || params.page > 1,
  })
  useEffect(() => { if (params.category) track('category_view', { categorySlug: params.category }) }, [params.category])

  const set = (patch) => {
    const n = new URLSearchParams(sp)
    for (const [k, v] of Object.entries(patch)) { if (v === undefined || v === null || v === '' || v === false) n.delete(k); else n.set(k, String(v)) }
    if (!('page' in patch)) n.delete('page')
    setSp(n)
  }
  const goPage = (p) => { set({ page: p > 1 ? p : undefined }); gridRef.current?.scrollIntoView({ block: 'start' }) }

  const chips = [
    cat && ['cat', cat.name],
    params.q && ['q', `“${params.q}”`],
    (params.min || params.max) && ['range', rangeLabel(params.min, params.max)],
    params.sale && ['sale', 'Offers'],
    params.inStock && ['stock', 'In stock'],
    params.tag && ['tag', params.tag],
  ].filter(Boolean)
  const dropChip = (k) => set(k === 'range' ? { min: undefined, max: undefined } : { [k]: undefined })

  const applyRange = (e) => {
    e.preventDefault()
    const min = Math.max(0, Math.floor(Number(pr.min) || 0)); const max = Math.max(0, Math.floor(Number(pr.max) || 0))
    set(max && min > max ? { min: max, max: min } : { min: min || undefined, max: max || undefined })
  }

  const total = shown?.total
  return (
    <main className="wrap shop">
      <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link><span>/</span><span>{title}</span></nav>
      <header className="shop-head">
        <h1>{title}</h1>
        <p role="status" aria-live="polite">{q.error ? '' : total === undefined ? 'Loading…' : `${total} ${total === 1 ? 'product' : 'products'}`}</p>
      </header>

      {chips.length > 0 && (
        <div className="chips" aria-label="Active filters">
          {chips.map(([k, l]) => <button key={k} onClick={() => dropChip(k)} aria-label={`Remove filter ${l}`}>{l} <span aria-hidden="true">✕</span></button>)}
          {chips.length > 1 && <button className="chips-clear" onClick={() => setSp({})}>Clear all</button>}
        </div>
      )}

      <div className="shop-bar">
        <div className="pills" role="group" aria-label="Category">
          <button className={!params.category ? 'on' : ''} aria-pressed={!params.category} onClick={() => set({ cat: undefined })}>All</button>
          {(cats.data || []).map((c) => (
            <button key={c.slug} className={params.category === c.slug ? 'on' : ''} aria-pressed={params.category === c.slug} onClick={() => set({ cat: c.slug })}>{c.name}</button>
          ))}
        </div>
        <div className="shop-tools">
          <form className="price-range" onSubmit={applyRange} aria-label="Price range">
            <label className="sr-only" htmlFor="pmin">Minimum price in rupees</label>
            <input id="pmin" inputMode="numeric" placeholder="Min ₹" value={pr.min} onChange={(e) => setPr({ ...pr, min: e.target.value.replace(/\D/g, '').slice(0, 7) })} />
            <span aria-hidden="true">–</span>
            <label className="sr-only" htmlFor="pmax">Maximum price in rupees</label>
            <input id="pmax" inputMode="numeric" placeholder="Max ₹" value={pr.max} onChange={(e) => setPr({ ...pr, max: e.target.value.replace(/\D/g, '').slice(0, 7) })} />
            <button className="btn btn-ghost" type="submit">Apply</button>
          </form>
          <label className="check"><input type="checkbox" checked={params.inStock} onChange={(e) => set({ stock: e.target.checked ? 1 : undefined })} /> In stock</label>
          <select value={params.sort} onChange={(e) => set({ sort: e.target.value === 'pop' ? undefined : e.target.value })} aria-label="Sort by">
            {SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
      </div>

      <div ref={gridRef} className="grid-anchor" />
      {q.error ? <ErrorState error={q.error} onRetry={q.refetch} />
        : !shown ? <GridSkeleton n={8} />
        : shown.items.length === 0 ? (
          <EmptyState title="No products found" action={<button className="btn btn-primary" onClick={() => setSp({})}>Clear filters</button>}>Try a different search, price range or category.</EmptyState>
        ) : (
          <>
            <h2 className="sr-only">Products</h2>
            <div className={`p-grid ${q.loading || q.refetching ? 'is-busy' : ''}`} aria-busy={q.loading || undefined}>{shown.items.map((p) => <ProductCard key={p.id} p={p} from="shop" />)}</div>
            {shown.totalPages > 1 && (
              <nav className="pager" aria-label="Pagination">
                <button className="btn btn-ghost" disabled={shown.page <= 1} onClick={() => goPage(shown.page - 1)}>← Previous</button>
                <span>Page {shown.page} of {shown.totalPages}</span>
                <button className="btn btn-ghost" disabled={shown.page >= shown.totalPages} onClick={() => goPage(shown.page + 1)}>Next →</button>
              </nav>
            )}
          </>
        )}
    </main>
  )
}
