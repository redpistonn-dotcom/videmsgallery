// Star display (read-only). The visual row is decorative; the text alternative carries the value.
export function Stars({ value, className = '', label }) {
  const v = Math.max(0, Math.min(5, Number(value) || 0))
  const text = label || `Rated ${Number.isInteger(v) ? v : v.toFixed(1)} out of 5`
  return (
    <span className={`stars-row ${className}`} role="img" aria-label={text}>
      <span className="stars-base" aria-hidden="true">★★★★★</span>
      <span className="stars-fill" aria-hidden="true" style={{ width: `${(v / 5) * 100}%` }}>★★★★★</span>
    </span>
  )
}
