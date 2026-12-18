import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ReviewForm } from '../../components/Reviews'
import { Stars } from '../../components/Stars'
import { ErrorState, Skel } from '../../components/ui/States'
import { useQuery } from '../../hooks/useQuery'
import { REVIEW_STATUS, fmtDay, getEligible, getMyReviews } from '../../lib/reviews'
import { useSeo } from '../../lib/seo'

const unavailable = (e) => e && !e.isNetwork && (e.status === 404 || e.status === 501)
const Loading = ({ label }) => <div role="status" aria-busy="true" aria-label={label} className="rv-acct-list"><Skel h={84} r="14px" className="fill-w" /><Skel h={84} r="14px" className="fill-w" /></div>

/** Delivered pieces waiting for a review; each opens the form in place. */
function ToReview() {
  const q = useQuery(['me', 'reviews', 'eligible'], getEligible, { staleTime: 10_000 })
  const [open, setOpen] = useState(null)
  const [thanks, setThanks] = useState('')
  const thanksRef = useRef(null)
  return (
    <section className="acct-card" aria-labelledby="h-rv-todo">
      <h2 id="h-rv-todo">Write a review</h2>
      {thanks && <p className="auth-notice" role="status" tabIndex={-1} ref={thanksRef}>Thank you for reviewing the {thanks}. It will appear on the product page once our team has checked it.</p>}
      {q.loading ? <Loading label="Loading pieces to review" />
        : unavailable(q.error) ? <p className="acct-muted">Writing reviews isn't available right now. Please try again later.</p>
        : q.error ? <ErrorState error={q.error} onRetry={q.refetch} compact />
        : q.data.length === 0 ? <p className="acct-muted">Nothing to review right now. Pieces from your delivered orders appear here.</p>
        : (
          <ul className="rv-acct-list">
            {q.data.map((x) => (
              <li key={x.productId}>
                <div className="rv-acct-top">
                  <h3>{x.slug ? <Link to={`/product/${x.slug}`}>{x.name}</Link> : x.name}</h3>
                  {open !== x.productId && <button className="btn btn-ghost" onClick={() => { setOpen(x.productId); setThanks('') }} aria-label={`Write a review of the ${x.name}`}>Write a review</button>}
                </div>
                <p className="rv-acct-meta">{x.deliveredAt && <span>Delivered {fmtDay(x.deliveredAt)}</span>}{x.orderNo && <span>Order {x.orderNo}</span>}</p>
                {open === x.productId && (
                  <ReviewForm productId={x.productId} productName={x.name} autoFocus onCancel={() => setOpen(null)}
                    onDone={() => { setOpen(null); setThanks(x.name); setTimeout(() => thanksRef.current?.focus(), 0) }} />
                )}
              </li>
            ))}
          </ul>
        )}
    </section>
  )
}

/** Everything this customer has written, with its moderation status. */
function MyReviews() {
  const q = useQuery(['me', 'reviews', 'mine'], getMyReviews, { staleTime: 10_000 })
  return (
    <section className="acct-card" aria-labelledby="h-rv-mine">
      <h2 id="h-rv-mine">My reviews</h2>
      {q.loading ? <Loading label="Loading your reviews" />
        : unavailable(q.error) ? <p className="acct-muted">Your reviews can't be shown right now. Please try again later.</p>
        : q.error ? <ErrorState error={q.error} onRetry={q.refetch} compact />
        : q.data.length === 0 ? <p className="acct-muted">You haven't written any reviews yet.</p>
        : (
          <ul className="rv-acct-list">
            {q.data.map((r) => {
              const [label, tone] = REVIEW_STATUS[r.status] || [r.status, 'go']
              return (
                <li key={r.id}>
                  <div className="rv-acct-top">
                    <h3>{r.product?.slug ? <Link to={`/product/${r.product.slug}`}>{r.product.name}</Link> : r.product?.name || 'Product'}</h3>
                    <span className={`ochip ${tone}`}>{label}</span>
                  </div>
                  <p className="rv-acct-meta"><Stars value={r.rating} />{r.createdAt && <time dateTime={r.createdAt}>{fmtDay(r.createdAt)}</time>}</p>
                  {r.title && <p className="rv-acct-title">{r.title}</p>}
                  {r.body && <p className="rv-body">{r.body}</p>}
                  {r.status === 'pending' && <p className="fine left">Our team checks every review before it is published.</p>}
                </li>
              )
            })}
          </ul>
        )}
    </section>
  )
}

export default function AccountReviews() {
  useSeo({ title: 'My reviews', noindex: true })
  return (
    <div className="acct-stack">
      <ToReview />
      <MyReviews />
    </div>
  )
}
