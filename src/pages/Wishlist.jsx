import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import ProductCard from '../components/ProductCard'
import { EmptyState, ErrorState, GridSkeleton } from '../components/ui/States'
import { useWishlist } from '../context/WishlistContext'
import { useCart } from '../context/CartContext'
import { useAuth } from '../context/AuthContext'
import { useQuery } from '../hooks/useQuery'
import { api } from '../lib/api'
import { getProducts } from '../lib/shop'
import { productLine } from '../lib/cartItem'
import { useSeo } from '../lib/seo'

export default function Wishlist() {
  const { ids, clear, synced } = useWishlist()
  const { isAuthed, loading: authLoading } = useAuth()
  const { add } = useCart()
  const [confirm, setConfirm] = useState(false)
  useSeo({ title: 'Your wishlist', noindex: true })

  // Which products to fetch is fixed when the page opens: removing a heart only filters the list, it never refetches.
  const initial = useRef(ids)
  const fetchedFor = isAuthed ? 'me' : initial.current.join(',')
  const q = useQuery(['wishlist', fetchedFor],
    (signal) => (isAuthed
      ? api.get('/me/wishlist', { signal }).then((r) => r.items.map((i) => i.product))
      : initial.current.length ? getProducts({ ids: initial.current, limit: 60 }, signal).then((r) => r.items) : Promise.resolve([])),
    { enabled: !authLoading, staleTime: 0 })

  const byId = new Map((q.data || []).map((p) => [p.id, p]))
  // newly saved products (not in the fetched set) are skipped here; they appear after the next visit
  const list = ids.map((id) => byId.get(id)).filter(Boolean)
  const buyable = list.filter((p) => p.stock !== 'out')

  return (
    <main className="wrap shop">
      <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link><span>/</span><span>Wishlist</span></nav>
      <header className="shop-head">
        <h1>Your wishlist</h1>
        <p role="status">{q.data ? `${list.length} ${list.length === 1 ? 'item' : 'items'}` : ''}</p>
      </header>

      {q.error ? <ErrorState error={q.error} onRetry={q.refetch} />
        : q.loading || authLoading || (isAuthed && !synced) ? <GridSkeleton n={4} label="Loading your wishlist" />
        : list.length ? (
          <>
            <div className="wish-bar">
              <button className="btn btn-primary" onClick={() => buyable.forEach((p) => add(productLine(p)))} disabled={!buyable.length}>Add all to cart</button>
              {confirm ? (
                <span className="wish-confirm" role="alert">
                  Remove all {list.length}?
                  <button className="link-btn" onClick={() => { clear(); setConfirm(false) }}>Yes, remove</button>
                  <button className="link-btn" onClick={() => setConfirm(false)} autoFocus>Cancel</button>
                </span>
              ) : (
                <button className="link-btn" onClick={() => setConfirm(true)}>Clear wishlist</button>
              )}
            </div>
            <h2 className="sr-only">Saved products</h2>
            <div className="p-grid">{list.map((p) => <ProductCard key={p.id} p={p} from="wishlist" />)}</div>
            {!isAuthed && <p className="fine wish-note">Saved on this device. <Link to="/login" state={{ from: '/wishlist' }}>Sign in</Link> to keep your wishlist on every device.</p>}
          </>
        ) : (
          <EmptyState title="Your wishlist is empty" action={<Link to="/shop" className="btn btn-primary">Browse furniture</Link>}>
            Tap the heart on any product to save it here.{isAuthed ? '' : ' Saved on this device until you sign in.'}
          </EmptyState>
        )}
    </main>
  )
}
