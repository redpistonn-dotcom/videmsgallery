import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { Skel } from './ui/States'

/** Route guard: signed-out visitors go to /login and come back to the page they asked for. */
export default function RequireAuth() {
  const { status } = useAuth()
  const loc = useLocation()
  if (status === 'loading') {
    return <main className="wrap acct-page" role="status" aria-busy="true" aria-label="Loading your account"><Skel w="40%" h={40} /><Skel w="100%" h={220} r="26px" className="fill-w" /></main>
  }
  if (status !== 'authed') return <Navigate to="/login" replace state={{ from: `${loc.pathname}${loc.search}` }} />
  return <Outlet />
}
