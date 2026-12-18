// Money helpers. The API returns rupees (numbers); these only format them.
const fmt = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })

export const inr = (n) => {
  if (n === null || n === undefined || n === '' || Number.isNaN(Number(n))) return '—'
  const v = Math.round(Number(n))
  return `${v < 0 ? '−' : ''}₹${fmt.format(Math.abs(v))}`
}

/** Percent off for display. 0 when there is no discount. */
export const off = (price, mrp) => (mrp > price && mrp > 0 ? Math.round(((mrp - price) / mrp) * 100) : 0)

/** "+₹1,200" / "−₹800" / "Included" for a price difference (the value itself comes from the server quote). */
export const signed = (d) => (!d ? 'Included' : `${d > 0 ? '+' : '−'}${inr(Math.abs(d))}`)
