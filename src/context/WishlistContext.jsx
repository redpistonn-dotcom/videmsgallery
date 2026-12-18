import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { api, ApiError } from '../lib/api'
import { onSignOut } from '../lib/auth'
import { track } from '../lib/analytics'
import { invalidate } from '../hooks/useQuery'
import { useAuth } from './AuthContext'
import { useToast } from '../components/ui/Toast'

const KEY = 'videm-wishlist'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const Ctx = createContext(null)

const read = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && UUID.test(x)))] : [] // old demo ids ("p1") are dropped
  } catch { return [] }
}
const write = (ids) => { try { if (ids.length) localStorage.setItem(KEY, JSON.stringify(ids)); else localStorage.removeItem(KEY) } catch { /* storage blocked */ } }

/**
 * Saved products.
 *  - guest: ids in localStorage ("videm-wishlist"), as before
 *  - signed in: the server list (GET/PUT/DELETE /me/wishlist). On login the local ids are sent once to /me/wishlist/merge and then cleared.
 * Hearts are optimistic: the UI flips instantly and rolls back (with a message) when the server refuses.
 */
export function WishlistProvider({ children }) {
  const { status, isAuthed } = useAuth()
  const toast = useToast()
  const [ids, setIds] = useState(read)
  const [synced, setSynced] = useState(false) // signed-in list loaded from the server
  const idsRef = useRef(ids)
  idsRef.current = ids
  const busy = useRef(new Set())

  // login / reload with a session: merge what the browser kept, then show the server list
  useEffect(() => {
    if (status !== 'authed') { setSynced(false); return undefined }
    let live = true
    ;(async () => {
      try {
        const local = read()
        const r = local.length ? await api.post('/me/wishlist/merge', { productIds: local }) : await api.get('/me/wishlist')
        if (!live) return
        write([]) // the server owns the list now
        setIds(r.ids)
        setSynced(true)
        invalidate('["wishlist"')
      } catch { if (live) setSynced(false) /* keep local ids; retried on the next load */ }
    })()
    return () => { live = false }
  }, [status])

  useEffect(() => onSignOut(() => { write([]); setIds([]); setSynced(false) }), [])

  // guests: keep tabs in sync and persist
  useEffect(() => {
    if (isAuthed) return undefined
    const on = (e) => e.key === KEY && setIds(read())
    window.addEventListener('storage', on)
    return () => window.removeEventListener('storage', on)
  }, [isAuthed])
  useEffect(() => { if (!isAuthed) write(ids) }, [ids, isAuthed])

  const toggle = useCallback(async (product) => {
    const id = typeof product === 'string' ? product : product.id
    if (!id || busy.current.has(id)) return
    const had = idsRef.current.includes(id)
    setIds((l) => (had ? l.filter((x) => x !== id) : [...l, id])) // optimistic
    if (!had) track('wishlist_add', { productSlug: typeof product === 'object' ? product.slug : undefined })
    if (!isAuthed) return
    busy.current.add(id)
    try {
      if (had) await api.del(`/me/wishlist/${id}`)
      else await api.put(`/me/wishlist/${id}`)
      invalidate('["wishlist"')
    } catch (e) {
      setIds((l) => (had ? (l.includes(id) ? l : [...l, id]) : l.filter((x) => x !== id))) // roll back
      toast.push(e instanceof ApiError && e.status === 422 ? e.message : "We couldn't update your wishlist. Please try again.", { tone: 'error' })
    } finally { busy.current.delete(id) }
  }, [isAuthed, toast])

  const remove = useCallback((id) => { if (idsRef.current.includes(id)) toggle(id) }, [toggle])
  const clear = useCallback(async () => {
    const all = idsRef.current
    setIds([])
    if (!isAuthed) return
    const results = await Promise.allSettled(all.map((id) => api.del(`/me/wishlist/${id}`)))
    const failed = all.filter((_, i) => results[i].status === 'rejected')
    if (failed.length) { setIds(failed); toast.push("Some items couldn't be removed. Please try again.", { tone: 'error' }) }
    invalidate('["wishlist"')
  }, [isAuthed, toast])

  const value = useMemo(() => ({ ids, count: ids.length, synced, has: (id) => ids.includes(id), toggle, remove, clear }), [ids, synced, toggle, remove, clear])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useWishlist = () => useContext(Ctx)
