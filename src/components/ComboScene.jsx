import FurnitureArt from './FurnitureArt'

// Styled "room" tile composed from a combo's pieces (API products with kind/tone). Illustration until real room photos are uploaded.
const LAYOUT = {
  2: [[30, 52, 270], [225, 110, 170]],
  3: [[70, 48, 260], [4, 140, 140], [276, 92, 120]],
}
const posFor = (n) => LAYOUT[Math.min(3, Math.max(2, n))]

/** The product shown for each slot at its default (or chosen) setting. */
export const defaultPieces = (combo) => {
  const byId = new Map((combo.products || []).map((p) => [p.id, p]))
  return combo.slots.map((s) => byId.get(s.default)).filter(Boolean)
}

// Hotspot centres (percent of scene) for each piece, used by the Room Explorer.
export function hotspots(pieces) {
  const pos = posFor(pieces.length)
  return pieces.map((product, k) => {
    const [x, y, w] = pos[k] || pos[0]
    const h = (w * 270) / 400
    return { product, left: ((x + w / 2) / 400) * 100, top: ((y + h * 0.45) / 300) * 100 }
  })
}

export default function ComboScene({ combo, index = 0, pieces }) {
  const items = (pieces || defaultPieces(combo)).slice(0, 3)
  const pos = posFor(items.length)
  const id = `r${String(combo.id).replace(/[^a-z0-9]/gi, '').slice(0, 8)}${index}`
  return (
    <svg className="scene" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label={combo.name}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--gold)' }} />
          <stop offset="1" style={{ stopColor: 'var(--bronze)' }} />
        </linearGradient>
      </defs>
      <rect width="400" height="300" style={{ fill: `var(--wall-${index % 5})` }} />
      <circle cx="300" cy="96" r="62" fill="#FBF8F3" stroke={`url(#${id})`} strokeWidth="5" />
      <rect y="232" width="400" height="68" style={{ fill: 'var(--floor)' }} />
      <rect y="230" width="400" height="3" style={{ fill: 'var(--floor-line)' }} opacity=".5" />
      {[...items].reverse().map((p, i) => {
        const k = items.length - 1 - i
        const [x, y, w] = pos[k] || pos[0]
        return (
          <svg key={`${p.id}-${k}`} x={x} y={y} width={w} height={(w * 270) / 400} viewBox="0 0 400 270" overflow="visible">
            <FurnitureArt kind={p.kind} tone={p.tone} />
          </svg>
        )
      })}
    </svg>
  )
}
