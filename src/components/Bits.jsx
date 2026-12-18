import { useState } from 'react'

export function CopyCode({ code }) {
  const [done, setDone] = useState(false)
  const copy = async () => {
    try { await navigator.clipboard.writeText(code) } catch { /* clipboard may be blocked */ }
    setDone(true)
    setTimeout(() => setDone(false), 1800)
  }
  return (
    <button className={`copy-code ${done ? 'done' : ''}`} onClick={copy} aria-live="polite">
      <code>{code}</code><span>{done ? 'Copied ✓' : 'Copy'}</span>
    </button>
  )
}

export const Arrow = () => <span className="arr" aria-hidden="true">→</span>
