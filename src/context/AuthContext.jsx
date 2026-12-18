import { createContext, useContext, useEffect, useMemo, useSyncExternalStore } from 'react'
import * as auth from '../lib/auth'
import { api } from '../lib/api'
import { clearQueryCache } from '../hooks/useQuery'

const Ctx = createContext(null)

export function AuthProvider({ children }) {
  const s = useSyncExternalStore(auth.subscribe, auth.getState, auth.getState)

  useEffect(() => { auth.init() }, [])
  // nothing the previous customer saw may survive in memory
  useEffect(() => auth.onSignOut(() => clearQueryCache()), [])

  const value = useMemo(() => ({
    status: s.status,
    customer: s.customer,
    isAuthed: s.status === 'authed',
    loading: s.status === 'loading',
    endedBy: s.endedBy,
    login: auth.login,
    loginWithGoogle: auth.loginWithGoogle,
    logout: auth.logout,
    setCustomer: auth.setCustomer,
    refreshProfile: async () => { const me = await api.get('/me'); auth.setCustomer(me); return me },
    // sign-up: details -> e-mailed code -> account + session (see lib/auth.js)
    startRegistration: auth.startRegistration,
    resendRegistrationCode: auth.resendRegistrationCode,
    verifyRegistration: auth.verifyRegistration,
  }), [s])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useAuth = () => useContext(Ctx)
