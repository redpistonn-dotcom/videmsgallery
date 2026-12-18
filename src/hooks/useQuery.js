// Tiny stale-while-revalidate data hook (chosen over @tanstack/react-query to keep the bundle small: ~1 KB vs ~13 KB gzip).
//   const { data, error, loading, refetching, refetch } = useQuery(['product', slug], (signal) => getProduct(slug, signal))
//  - results are cached per key for `staleTime` (default 60 s); stale data is shown instantly while a fresh copy loads
//  - the request is aborted when the component unmounts or the key changes (route change)
//  - `loading` is true only when there is nothing to show yet; `error` is set only when there is nothing to show
import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../lib/api'

const cache = new Map() // key -> { data, at }
const listeners = new Set()

export const clearQueryCache = () => { cache.clear(); listeners.forEach((l) => l()) }
export const invalidate = (prefix) => {
  for (const k of [...cache.keys()]) if (k.startsWith(prefix)) cache.delete(k)
  listeners.forEach((l) => l())
}
export const setQueryData = (key, data) => { cache.set(JSON.stringify(key), { data, at: Date.now() }) }

export function useQuery(key, fetcher, { staleTime = 60_000, enabled = true } = {}) {
  const k = JSON.stringify(key)
  const hit = cache.get(k)
  const [state, setState] = useState({ k, data: hit?.data, error: null, fetching: enabled && !(hit && Date.now() - hit.at < staleTime) })
  const fetcherRef = useRef(fetcher)
  fetcherRef.current = fetcher
  const ctl = useRef(null)
  const [tick, setTick] = useState(0)
  const forced = useRef(0) // last tick that asked for a forced refetch

  // the key changed: show the cached value (or nothing) for the new key immediately, during render
  if (state.k !== k) setState({ k, data: cache.get(k)?.data, error: null, fetching: enabled })

  useEffect(() => {
    if (!enabled) return undefined
    const cached = cache.get(k)
    const force = tick !== forced.current
    forced.current = tick
    if (!force && cached && Date.now() - cached.at < staleTime) {
      setState((s) => (s.k === k ? { ...s, data: cached.data, error: null, fetching: false } : s))
      return undefined
    }
    const c = new AbortController()
    ctl.current = c
    setState((s) => (s.k === k ? { ...s, fetching: true } : s))
    Promise.resolve()
      .then(() => fetcherRef.current(c.signal))
      .then((data) => {
        if (c.signal.aborted) return
        cache.set(k, { data, at: Date.now() })
        setState({ k, data, error: null, fetching: false })
      })
      .catch((e) => {
        if (c.signal.aborted || (e instanceof ApiError && e.isAbort)) return
        setState((s) => (s.k === k ? { ...s, error: e instanceof ApiError ? e : new ApiError({ message: 'Something went wrong' }), fetching: false } : s))
      })
    return () => c.abort()
  }, [k, enabled, tick, staleTime])

  useEffect(() => {
    const l = () => setTick((t) => t + 1)
    listeners.add(l)
    return () => listeners.delete(l)
  }, [])

  const refetch = useCallback(() => setTick((t) => t + 1), [])
  const hasData = state.data !== undefined
  return {
    data: state.data,
    error: hasData ? null : state.error,
    loading: enabled && !hasData && !state.error,
    refetching: state.fetching && hasData,
    refetch,
  }
}
