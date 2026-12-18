// Product / category / combo photos from the API. Two shapes are accepted:
//   old: "https://…/uploads/a.jpg"                              (product.image, product.images[])
//   new: { url, alt, width, height, srcset: "<url> 480w, …" }   (product.media[], WebP variants, see PHASE3_PLAN F + As-built notes)
// Everything renders through imgProps() so every <img> gets srcset/sizes, intrinsic size and the right loading priority.

const posInt = (v) => (Number.isInteger(Number(v)) && Number(v) > 0 && Number(v) < 20000 ? Number(v) : undefined)
// absolute http(s) or a same-site path; never javascript:, data:, protocol-relative …
const okUrl = (u) => typeof u === 'string' && /^(https?:\/\/[^\s/]|\/(?!\/))/i.test(u.trim()) && !/\s/.test(u.trim())
// each srcset candidate must be "<url> <n>w"; anything else drops the whole srcset (the plain src still works)
const okSrcset = (s) => typeof s === 'string' && s.trim() !== '' && s.split(',').every((c) => { const [u, w, ...rest] = c.trim().split(/\s+/); return !rest.length && okUrl(u) && /^\d+w$/.test(w || '') })

/** -> { url, alt?, width?, height?, srcset? } | null */
export function toImg(x) {
  if (!x) return null
  if (typeof x === 'string') return okUrl(x) ? { url: x.trim() } : null
  if (typeof x !== 'object' || !okUrl(x.url)) return null
  const img = { url: x.url.trim() }
  if (typeof x.alt === 'string' && x.alt.trim()) img.alt = x.alt.trim().slice(0, 200)
  const w = posInt(x.width); const h = posInt(x.height)
  if (w && h) { img.width = w; img.height = h }
  if (okSrcset(x.srcset)) img.srcset = x.srcset.trim()
  return img
}

/** All photos of a product (deduplicated by URL), primary first as the API orders them. `media` (with variants) wins over plain `images`. */
export function imgList(p) {
  const seen = new Set()
  const out = []
  for (const list of [p?.media, p?.images]) {
    for (const raw of Array.isArray(list) ? list : []) {
      const img = toImg(raw)
      if (img && !seen.has(img.url)) { seen.add(img.url); out.push(img) }
    }
  }
  return out
}

/** The one photo to show on a card: the primary (`image`), in its richest form (the `media` entry with srcset), else the first photo. */
export function firstImg(p) {
  const list = imgList(p)
  const primary = toImg(p?.image)
  if (!primary) return list[0] || null
  return list.find((i) => i.url === primary.url) || primary
}

/**
 * Attributes for an <img>. `priority` = the main above-the-fold image (eager + fetchpriority high); everything else is lazy.
 * `sizes` describes the rendered width so the browser picks the smallest adequate variant.
 */
export function imgProps(img, { sizes, priority = false } = {}) {
  const out = { src: img.url, decoding: 'async', loading: priority ? 'eager' : 'lazy' }
  if (img.srcset) { out.srcSet = img.srcset; out.sizes = sizes || '100vw' }
  if (img.width && img.height) { out.width = img.width; out.height = img.height }
  if (priority) out.fetchPriority = 'high'
  return out
}

// Rendered widths, shared by the components (keep in step with the grid CSS).
export const SIZES = {
  card: '(max-width: 400px) 46vw, (max-width: 820px) 45vw, (max-width: 1024px) 31vw, (max-width: 1600px) 290px, 340px',
  pdp: '(max-width: 1024px) 94vw, (max-width: 1600px) 640px, 860px',
  thumb: '76px',
  line: '96px',
  mini: '56px',
  quick: '(max-width: 820px) 92vw, 430px',
  deal: '(max-width: 820px) 90vw, 320px',
  tile: '(max-width: 820px) 70vw, 280px',
}
