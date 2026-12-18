import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import ProductArt from './ProductArt'
import { useCart } from '../context/CartContext'
import { inr, off } from '../lib/money'
import { productLine } from '../lib/cartItem'
import { SIZES } from '../lib/images'
import { fmtAvg } from '../lib/reviews'

export default function QuickView({ p, onClose }) {
  const { add } = useCart()
  const ref = useRef(null)
  const lastFocus = useRef(document.activeElement)
  useEffect(() => {
    const k = (e) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'Tab') { // keep focus inside the dialog
        const f = ref.current?.querySelectorAll('button:not(:disabled), a[href]')
        if (!f?.length) return
        const first = f[0]; const last = f[f.length - 1]
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
      }
    }
    document.addEventListener('keydown', k)
    document.body.style.overflow = 'hidden'
    ref.current?.querySelector('.qv-close')?.focus()
    const back = lastFocus.current
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = ''; if (back instanceof HTMLElement) back.focus() }
  }, [onClose])

  const out = p.stock === 'out'
  const pct = off(p.price, p.mrp)
  return createPortal(
    <div className="qv-scrim" onClick={onClose}>
      <div className="qv" ref={ref} role="dialog" aria-modal="true" aria-label={`${p.name} quick view`} onClick={(e) => e.stopPropagation()}>
        <button className="qv-close" onClick={onClose} aria-label="Close quick view">✕</button>
        <div className="qv-media"><ProductArt p={p} alt={p.name} sizes={SIZES.quick} /></div>
        <div className="qv-info">
          <p className="mono-label">{p.material}</p>
          <h2>{p.name}</h2>
          {p.reviews > 0 && fmtAvg(p.rating) && <p className="rating"><span aria-hidden="true">★</span> <span className="sr-only">Rated </span>{fmtAvg(p.rating)}<span className="sr-only"> out of 5</span> <em>({p.reviews} {p.reviews === 1 ? 'review' : 'reviews'})</em></p>}
          <div className="price-row big">
            <strong>{inr(p.price)}</strong>{pct > 0 && <><s>{inr(p.mrp)}</s><span className="off">{pct}% off</span></>}
          </div>
          <ul className="qv-points">
            <li>Delivery and assembly by our own team</li>
            <li>Up to 3 years warranty on structure</li>
            <li>{out ? 'Currently out of stock' : p.stock === 'low' ? 'Only a few left in stock' : 'In stock · ships soon'}</li>
          </ul>
          <button className="btn btn-primary btn-cta block" disabled={out} onClick={() => { add(productLine(p)); onClose() }}>
            {out ? 'Out of stock' : 'Add to cart'} <span className="arr" aria-hidden="true">→</span>
          </button>
          <Link to={`/product/${p.slug}`} className="link-arrow" onClick={onClose}>View full details →</Link>
        </div>
      </div>
    </div>
  , document.body)
}
