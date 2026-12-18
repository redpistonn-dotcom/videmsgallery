// Builds cart lines from API objects. Only identity (id / slug / finish / picks) goes into the line; the display hint is cosmetic
// (shown until the server quote returns) and is never used for pricing.
export const productLine = (p, finish) => ({
  type: 'product',
  productId: p.id,
  ...(finish ? { finish } : {}),
  hint: { slug: p.slug, name: p.name, kind: p.kind, tone: p.tone, image: p.image || null, meta: p.material || '' },
})

/** picks: { slotId: productId } for the slots the customer changed (omit to buy the default combo). */
export const comboLine = (c, picks, products) => {
  const first = products?.[0] || {}
  return {
    type: 'combo',
    comboSlug: c.slug,
    ...(picks && Object.keys(picks).length ? { picks } : {}),
    hint: { name: c.name, kind: first.kind || 'sofa', tone: first.tone || '#7B1E2E', image: c.image || null, meta: 'Room combo' },
  }
}
