import { useState } from 'react'
import FurnitureArt from './FurnitureArt'
import { SIZES, firstImg, imgProps, toImg } from '../lib/images'

// Real product photo when the API has one (responsive srcset when the API sends variants), otherwise the brand SVG illustration
// for the product's kind/tone. A photo that fails to load falls back to the illustration, so a broken upload never leaves a hole.
//   sizes:    rendered width hint for srcset (defaults to a product-card width)
//   priority: the page's main image (eager + fetchpriority=high); everything else loads lazily
export default function ProductArt({ p, image, kind, tone, alt = '', className = '', sizes = SIZES.card, priority = false }) {
  const img = image !== undefined && image !== null ? toImg(image) : firstImg(p)
  const [broken, setBroken] = useState(null)
  if (img && broken !== img.url) {
    // a meaningful alt prefers the shop's own description of the photo; decorative uses (alt="") stay empty
    return <img className={`art-photo ${className}`} {...imgProps(img, { sizes, priority })} alt={alt ? img.alt || alt : ''} onError={() => setBroken(img.url)} />
  }
  return <FurnitureArt kind={kind ?? p?.kind ?? 'sofa'} tone={tone ?? p?.tone ?? '#7B1E2E'} className={className} />
}
