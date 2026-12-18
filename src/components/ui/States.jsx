import { Link } from 'react-router-dom'
import FurnitureArt from '../FurnitureArt'

/** Shimmering placeholder block. Decorative: the surrounding region announces loading. */
export const Skel = ({ w, h = 14, r, className = '', style }) => (
  <span className={`skel ${className}`} aria-hidden="true" style={{ width: w, height: h, borderRadius: r, ...style }} />
)

export function ProductCardSkeleton() {
  return (
    <article className="pcard pcard-skel" aria-hidden="true">
      <div className="pcard-media"><Skel className="fill" r="12px" /></div>
      <div className="pcard-body"><Skel w="60%" h={10} /><Skel w="85%" h={20} /><Skel w="45%" h={16} /></div>
    </article>
  )
}

export const GridSkeleton = ({ n = 8, label = 'Loading products' }) => (
  <div className="p-grid" role="status" aria-busy="true" aria-label={label}>
    {Array.from({ length: n }, (_, i) => <ProductCardSkeleton key={i} />)}
  </div>
)

/** Error with a retry button; `compact` for inline sections (rails) where a full-page block would be too loud. */
export function ErrorState({ error, onRetry, title, compact = false }) {
  const offline = error?.isNetwork
  const notFound = error?.status === 404
  const head = title || (offline ? "We can't reach the shop right now" : notFound ? 'We could not find that' : 'Something went wrong')
  const body = offline
    ? 'Please check your internet connection. Your cart is safe and nothing has been lost.'
    : notFound ? (error?.message || 'It may have been moved or is no longer available.') : (error?.message || 'Please try again in a moment.')
  return (
    <div className={`state-box ${compact ? 'compact' : ''}`} role="alert">
      <span className="state-ico" aria-hidden="true">!</span>
      <div>
        <p className="serif">{head}</p>
        <p>{body}</p>
        <div className="t-actions">
          {onRetry && <button className="btn btn-primary" onClick={onRetry}>Try again</button>}
          {notFound && <Link to="/shop" className="btn btn-ghost">Browse furniture</Link>}
        </div>
      </div>
    </div>
  )
}

export function EmptyState({ title, children, action, art = true }) {
  return (
    <div className="empty">
      {art && <div className="empty-art" aria-hidden="true"><FurnitureArt kind="sofa" tone="#7B1E2E" /></div>}
      <p className="serif">{title}</p>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}

/** Renders skeleton / error / content for a useQuery result. */
export function Async({ q, skeleton, children, compact }) {
  if (q.loading) return skeleton ?? <Skel h={120} className="fill-w" />
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} compact={compact} />
  if (q.data === undefined) return null
  return children(q.data)
}
