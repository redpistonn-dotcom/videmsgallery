// Per-page <title>, meta description and canonical link from the API `seo` block, with sensible fallbacks.
import { useEffect } from 'react'

export const SITE = "Videm's Gallery"
export const DEFAULT_DESC = "Videm's Gallery: premium solid-wood furniture & interior. Sofas, beds, dining sets, wardrobes and curated room combos, delivered and assembled by our own team."

function setMeta(name, content, attr = 'name') {
  let el = document.head.querySelector(`meta[${attr}="${name}"]`)
  if (!el) { el = document.createElement('meta'); el.setAttribute(attr, name); document.head.appendChild(el) }
  el.setAttribute('content', content)
}

function setCanonical(href) {
  let el = document.head.querySelector('link[rel="canonical"]')
  if (!el) { el = document.createElement('link'); el.setAttribute('rel', 'canonical'); document.head.appendChild(el) }
  el.setAttribute('href', href)
}

export const titleOf = (t) => (t && t !== SITE ? `${t} | ${SITE}` : `${SITE} | Furniture & Interior`)

/** useSeo({ title, description, canonicalPath?, noindex? }) ; canonical uses the current origin and drops the query string unless canonicalPath is given. */
export function useSeo({ title, description, canonicalPath, noindex = false } = {}) {
  useEffect(() => {
    const t = titleOf(title)
    const d = (description || DEFAULT_DESC).replace(/\s+/g, ' ').trim().slice(0, 160)
    document.title = t
    setMeta('description', d)
    setMeta('og:title', t, 'property')
    setMeta('og:description', d, 'property')
    setMeta('robots', noindex ? 'noindex, nofollow' : 'index, follow')
    setCanonical(`${location.origin}${canonicalPath ?? location.pathname}`)
  }, [title, description, canonicalPath, noindex])
}
