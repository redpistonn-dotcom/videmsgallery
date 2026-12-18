// Read-side catalogue calls. Everything the storefront shows about products, combos and delivery comes through here.
import { api } from './api'

export const getCategories = (signal) => api.get('/categories', { signal }).then((r) => r.items)
export const getCombos = (signal) => api.get('/combos', { signal }).then((r) => r.items)
export const getCombo = (slug, signal) => api.get(`/combos/${encodeURIComponent(slug)}`, { signal })
export const quoteCombo = (slug, picks, signal) => api.post(`/combos/${encodeURIComponent(slug)}/quote`, { picks }, { signal })
export const getProduct = (slug, signal) => api.get(`/products/${encodeURIComponent(slug)}`, { signal })
export const getPublicSettings = (signal) => api.get('/settings/public', { signal })
export const checkDelivery = (pincode, subtotal, signal) => api.get('/delivery/check', { query: { pincode, subtotal }, signal })

/** Server-side filters. params: { category, q, min, max, inStock, sale, tag, sort, page, limit, ids } */
export const getProducts = (params = {}, signal) => {
  const query = { ...params }
  if (query.inStock) query.inStock = 'true'; else delete query.inStock
  if (query.sale) query.sale = 'true'; else delete query.sale
  if (Array.isArray(query.ids)) query.ids = query.ids.join(',')
  return api.get('/products', { query, signal })
}

/** URL search params -> API params (and back) so the shop page is a pure function of the URL. */
export const SORTS = [['pop', 'Popular'], ['low', 'Price: low to high'], ['high', 'Price: high to low'], ['off', 'Biggest discount']]
export function shopParams(sp) {
  const num = (k) => { const v = Number(sp.get(k)); return Number.isFinite(v) && v > 0 ? Math.floor(v) : undefined }
  const sort = SORTS.some(([k]) => k === sp.get('sort')) ? sp.get('sort') : 'pop'
  return {
    category: sp.get('cat') || undefined,
    q: (sp.get('q') || '').trim() || undefined,
    min: num('min'),
    max: num('max'),
    inStock: sp.get('stock') === '1',
    sale: sp.get('sale') === '1',
    tag: sp.get('tag') || undefined,
    sort,
    page: num('page') || 1,
    limit: 12,
  }
}
