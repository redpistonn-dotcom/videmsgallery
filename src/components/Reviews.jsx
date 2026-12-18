import { useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Stars } from './Stars'
import { ErrorState, Skel } from './ui/States'
import { useAuth } from '../context/AuthContext'
import { invalidate, useQuery } from '../hooks/useQuery'
import { REVIEW_LIMITS, REVIEW_STATUS, RATING_WORDS, SORTS, fmtAvg, fmtDay, getEligible, getMyReviews, getProductReviews, postReview, reviewError, validateReview } from '../lib/reviews'

const PAGE = 5

/** Accessible 1-5 star picker: five native radios (arrow keys, one tab stop, announced as "4 stars, 4 of 5"). */
export function StarInput({ id, value, onChange, error }) {
  const [hover, setHover] = useState(0)
  const shown = hover || value
  return (
    <fieldset className={`rv-stars-field ${error ? 'err' : ''}`} aria-describedby={error ? `${id}-e` : `${id}-h`}>
      <legend>Your rating<span aria-hidden="true"> *</span></legend>
      <div className="rv-star-input" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className="rv-star">
            <input className="sr-only" type="radio" id={`${id}-${n}`} name={id} value={n} checked={value === n} onChange={() => onChange(n)} aria-invalid={error ? true : undefined} />
            <label htmlFor={`${id}-${n}`} className={n <= shown ? 'on' : ''} onMouseEnter={() => setHover(n)}>
              <span aria-hidden="true">★</span><span className="sr-only">{n} {n === 1 ? 'star' : 'stars'}, {RATING_WORDS[n]}</span>
            </label>
          </span>
        ))}
        <span className="rv-star-word" aria-hidden="true">{shown ? RATING_WORDS[shown] : ''}</span>
      </div>
      {error ? <small id={`${id}-e`} className="fld-err" role="alert">{error}</small> : <small id={`${id}-h`} className="rv-hint">Tap a star to rate</small>}
    </fieldset>
  )
}

/** Write-a-review form, used on the product page and in My account. onDone(review) after the server accepted it. */
export function ReviewForm({ productId, productName, onDone, onCancel, autoFocus = false }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const id = (k) => `rv${uid}-${k}`
  const [f, setF] = useState({ rating: 0, title: '', body: '' })
  const [tried, setTried] = useState(false)
  const [server, setServer] = useState({})
  const [formErr, setFormErr] = useState('')
  const [busy, setBusy] = useState(false)
  const errRef = useRef(null)
  const firstRef = useRef(null)
  const local = validateReview(f)
  const err = (k) => server[k] || (tried ? local[k] : '')
  useEffect(() => { if (autoFocus) firstRef.current?.querySelector('input')?.focus() }, [autoFocus])

  const set = (k, v) => { setF((s) => ({ ...s, [k]: v })); if (server[k]) setServer((s) => ({ ...s, [k]: '' })) }
  const submit = async (e) => {
    e.preventDefault()
    setTried(true); setFormErr('')
    const keys = Object.keys(local)
    if (keys.length) { document.getElementById(keys[0] === 'rating' ? id('rating-1') : id(keys[0]))?.focus(); return }
    setBusy(true)
    try {
      const r = await postReview({ productId, rating: f.rating, title: f.title, body: f.body })
      invalidate('["me","reviews"'); invalidate('["reviews"')
      onDone?.(r?.review || r)
    } catch (er) {
      const m = reviewError(er)
      if (m.field) { setServer({ [m.field]: m.message }); document.getElementById(m.field === 'rating' ? id('rating-1') : id(m.field))?.focus() }
      else { setFormErr(m.message); setTimeout(() => errRef.current?.focus(), 0) }
    } finally { setBusy(false) }
  }
  const bodyLen = f.body.trim().length
  return (
    <form className="rv-form" onSubmit={submit} noValidate aria-label={`Review ${productName}`}>
      {formErr && <p className="auth-error" role="alert" tabIndex={-1} ref={errRef}>{formErr}</p>}
      <div ref={firstRef}><StarInput id={id('rating')} value={f.rating} onChange={(n) => set('rating', n)} error={err('rating')} /></div>
      <div className={`fld ${err('title') ? 'err' : ''}`}>
        <label htmlFor={id('title')}>Title <small className="opt">(optional)</small></label>
        <input id={id('title')} value={f.title} onChange={(e) => set('title', e.target.value)} maxLength={REVIEW_LIMITS.title} autoComplete="off" aria-invalid={err('title') ? true : undefined} aria-describedby={err('title') ? id('title-e') : id('title-c')} placeholder="Sum it up in a few words" />
        <span className="rv-count" id={id('title-c')}><span className="sr-only">Up to {REVIEW_LIMITS.title} characters, </span>{f.title.length}/{REVIEW_LIMITS.title}</span>
        {err('title') && <small id={id('title-e')} className="fld-err" role="alert">{err('title')}</small>}
      </div>
      <div className={`fld ${err('body') ? 'err' : ''}`}>
        <label htmlFor={id('body')}>Your review<span aria-hidden="true"> *</span></label>
        <textarea id={id('body')} rows={5} value={f.body} onChange={(e) => set('body', e.target.value)} maxLength={REVIEW_LIMITS.bodyMax} aria-invalid={err('body') ? true : undefined} aria-describedby={`${id('body-h')}${err('body') ? ` ${id('body-e')}` : ''}`} placeholder="How does it look, feel and hold up in your home?" />
        <span className={`rv-count ${bodyLen > REVIEW_LIMITS.bodyMax - 100 ? 'near' : ''}`} aria-hidden="true">{bodyLen}/{REVIEW_LIMITS.bodyMax}</span>
        <small id={id('body-h')}>At least {REVIEW_LIMITS.bodyMin} characters, up to {REVIEW_LIMITS.bodyMax}.</small>
        {err('body') && <small id={id('body-e')} className="fld-err" role="alert">{err('body')}</small>}
      </div>
      <p className="rv-privacy">Your review shows your first name and last initial. Every review is checked by our team before it is published.</p>
      <div className="t-actions">
        <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? <><i className="spin" /> Sending…</> : 'Submit review'}</button>
        {onCancel && <button className="btn btn-ghost" type="button" onClick={onCancel} disabled={busy}>Cancel</button>}
      </div>
    </form>
  )
}

/** Who may write a review for this product, and the form itself. */
function WriteReview({ product }) {
  const { isAuthed, loading: authLoading } = useAuth()
  const loc = useLocation()
  const [openState, setOpen] = useState(null) // null = not chosen yet: a #write-review link (from sign-in) opens the form
  const open = openState ?? loc.hash === '#write-review'
  const [sent, setSent] = useState(false)
  const sentRef = useRef(null)
  const elig = useQuery(['me', 'reviews', 'eligible'], getEligible, { enabled: isAuthed, staleTime: 30_000 })
  const mine = useQuery(['me', 'reviews', 'mine'], getMyReviews, { enabled: isAuthed, staleTime: 30_000 })

  if (authLoading) return null
  if (sent) return <p className="rv-gate ok" role="status" tabIndex={-1} ref={sentRef}><strong>Thank you for your review.</strong> It will appear here once our team has checked it.</p>
  if (!isAuthed) {
    return (
      <div className="rv-gate">
        <p><strong>Bought this piece?</strong> Reviews are written by customers whose order has been delivered.</p>
        <Link to="/login" state={{ from: `/product/${product.slug}#write-review` }} className="btn btn-ghost">Sign in to write a review</Link>
      </div>
    )
  }
  if (elig.loading || mine.loading) return <p className="rv-gate" role="status"><Skel w={180} h={14} /> <span className="sr-only">Checking whether you can review this piece</span></p>
  if (elig.error || mine.error) return <p className="rv-gate">Writing reviews isn't available right now. Please try again later.</p>
  const own = (mine.data || []).find((r) => r.product?.slug === product.slug || r.productId === product.id)
  if (own) {
    const [label, tone] = REVIEW_STATUS[own.status] || [own.status, 'go']
    return <p className="rv-gate">You reviewed this piece on {fmtDay(own.createdAt)}. <span className={`ochip ${tone}`}>{label}</span> <Link to="/account/reviews" className="rv-link">My reviews</Link></p>
  }
  const eligible = (elig.data || []).some((x) => x.productId === product.id || x.slug === product.slug)
  if (!eligible) return <p className="rv-gate">You can review this piece once an order containing it has been delivered to you.</p>
  if (!open) {
    return (
      <div className="rv-gate">
        <p><strong>You've received this piece.</strong> How is it working out?</p>
        <button className="btn btn-primary" onClick={() => setOpen(true)} aria-expanded="false" aria-controls="write-review">Write a review</button>
      </div>
    )
  }
  return (
    <div className="rv-write" id="write-review">
      <h3>Review the {product.name}</h3>
      <ReviewForm productId={product.id} productName={product.name} autoFocus onCancel={() => setOpen(false)} onDone={() => { setSent(true); setTimeout(() => sentRef.current?.focus(), 0) }} />
    </div>
  )
}

function ReviewItem({ r }) {
  return (
    <li className="rv-item">
      <div className="rv-item-head">
        <Stars value={r.rating} />
        {r.title && <h3>{r.title}</h3>}
      </div>
      <p className="rv-body">{r.body}</p>
      <p className="rv-meta">
        <strong>{r.author}</strong>
        {r.verified && <span className="rv-verified"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>Verified purchase</span>}
        {r.createdAt && <time dateTime={r.createdAt}>{fmtDay(r.createdAt)}</time>}
      </p>
      {r.reply && (
        <div className="rv-reply">
          <p className="mono-label">Reply from Videm's Gallery{r.reply.at ? ` · ${fmtDay(r.reply.at)}` : ''}</p>
          <p>{r.reply.body}</p>
        </div>
      )}
    </li>
  )
}

/** Product page: summary + histogram + paginated list + write-a-review. */
export function ProductReviews({ product }) {
  const [sort, setSort] = useState('recent')
  const [page, setPage] = useState(1)
  const listRef = useRef(null)
  const q = useQuery(['reviews', product.slug, sort, page], (signal) => getProductReviews(product.slug, { page, limit: PAGE, sort }, signal), { staleTime: 60_000 })
  const d = q.data
  const s = d?.summary
  const pages = d ? Math.max(1, Math.ceil(d.total / (d.limit || PAGE))) : 1
  const go = (n) => { setPage(n); setTimeout(() => listRef.current?.focus({ preventScroll: false }), 0) }
  const unavailable = q.error && !q.error.isNetwork && (q.error.status === 404 || q.error.status === 501 || q.error.status >= 500)

  return (
    <section className="pdp-reviews" id="reviews" aria-labelledby="h-reviews">
      <header className="sec-head">
        <div><p className="eyebrow"><i /> Reviews</p><h2 id="h-reviews">What owners <em>say</em></h2></div>
      </header>
      {q.loading ? (
        <div className="rv-grid" role="status" aria-busy="true" aria-label="Loading reviews"><Skel h={220} r="18px" className="fill-w" /><div className="rv-list"><Skel h={110} r="14px" className="fill-w" /><Skel h={110} r="14px" className="fill-w" /></div></div>
      ) : unavailable ? (
        <div className="rv-grid">
          <div className="rv-summary"><p className="rv-none">Reviews aren't available right now.</p><button className="btn btn-ghost" onClick={q.refetch}>Try again</button></div>
        </div>
      ) : q.error ? <ErrorState error={q.error} onRetry={q.refetch} compact /> : (
        <div className="rv-grid">
          <aside className="rv-summary" aria-label="Rating summary">
            {s.count > 0 ? (
              <>
                <p className="rv-avg"><strong>{fmtAvg(s.average)}</strong><span className="sr-only"> out of 5</span></p>
                <Stars value={s.average} />
                <p className="rv-based">Based on {s.count} verified {s.count === 1 ? 'review' : 'reviews'}</p>
                <ul className="rv-hist" aria-label="Ratings breakdown">
                  {s.rows.map((r) => (
                    <li key={r.star}>
                      <span className="rv-hist-k">{r.star}<span aria-hidden="true"> ★</span><span className="sr-only"> stars</span></span>
                      <span className="rv-bar" aria-hidden="true"><i style={{ width: `${r.pct}%` }} /></span>
                      <span className="rv-hist-n">{r.count}<span className="sr-only"> {r.count === 1 ? 'review' : 'reviews'}</span></span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="rv-none"><strong>No reviews yet.</strong> Reviews come only from customers whose order has been delivered.</p>
            )}
            <WriteReview product={product} />
          </aside>

          {s.count > 0 && (
            <div className="rv-list" ref={listRef} tabIndex={-1} aria-label="Customer reviews">
              <div className="rv-tools">
                <p>{d.total} {d.total === 1 ? 'review' : 'reviews'}</p>
                <label className="sr-only" htmlFor="rv-sort">Sort reviews</label>
                <select id="rv-sort" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1) }}>
                  {SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </div>
              <ul className={`rv-items ${q.refetching ? 'is-busy' : ''}`}>{d.items.map((r) => <ReviewItem key={r.id} r={r} />)}</ul>
              {pages > 1 && (
                <nav className="pager" aria-label="Review pages">
                  <button className="btn btn-ghost" disabled={page <= 1} onClick={() => go(page - 1)}>← Previous</button>
                  <span>Page {page} of {pages}</span>
                  <button className="btn btn-ghost" disabled={page >= pages} onClick={() => go(page + 1)}>Next →</button>
                </nav>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
