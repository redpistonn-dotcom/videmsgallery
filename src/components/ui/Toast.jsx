import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'

const Ctx = createContext({ push: () => {} })
export const useToast = () => useContext(Ctx)

// A single polite live region: screen readers hear the message, sighted users see a short-lived pill. Errors stay a little longer.
export function ToastProvider({ children }) {
  const [t, setT] = useState(null)
  const timer = useRef(null)
  const push = useCallback((message, { tone = 'info', ms } = {}) => {
    clearTimeout(timer.current)
    setT({ message, tone, id: Date.now() })
    timer.current = setTimeout(() => setT(null), ms || (tone === 'error' ? 6000 : 3500))
  }, [])
  const value = useMemo(() => ({ push }), [push])
  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="toast-region" role="status" aria-live="polite" aria-atomic="true">
        {t && <p key={t.id} className={`toast ${t.tone}`}>{t.message}</p>}
      </div>
    </Ctx.Provider>
  )
}
