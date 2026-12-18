import { describe, expect, it } from 'vitest'
import { lineKey, mapQuote, mergeCarts, normalizeCart, normalizeLine, toWireItems } from '../lib/cartModel'

const P1 = '11111111-1111-4111-8111-111111111111'
const P2 = '22222222-2222-4222-8222-222222222222'
const S1 = '33333333-3333-4333-8333-333333333333'

describe('cart model', () => {
  it('line identity: product+finish, combo+picks (order independent)', () => {
    expect(lineKey({ type: 'product', productId: P1, finish: 'Walnut' })).toBe(lineKey({ type: 'product', productId: P1, finish: 'walnut' }))
    expect(lineKey({ type: 'product', productId: P1 })).not.toBe(lineKey({ type: 'product', productId: P1, finish: 'Walnut' }))
    expect(lineKey({ type: 'combo', comboSlug: 'a', picks: { [S1]: P1, [P2]: P2 } })).toBe(lineKey({ type: 'combo', comboSlug: 'a', picks: { [P2]: P2, [S1]: P1 } }))
  })

  it('wire items never contain a price, name or hint', () => {
    const wire = toWireItems(normalizeCart([{ type: 'product', productId: P1, finish: 'Walnut', qty: 2, price: 1, hint: { name: 'x', price: 99999 } }, { type: 'combo', comboSlug: 'room', picks: { [S1]: P2 }, qty: 1, total: 5 }]))
    expect(wire).toEqual([{ type: 'product', qty: 2, productId: P1, finish: 'Walnut' }, { type: 'combo', qty: 1, comboSlug: 'room', picks: { [S1]: P2 } }])
    expect(JSON.stringify(wire)).not.toMatch(/price|total|hint|name/)
  })

  it('drops old demo-cart shapes and invalid ids, clamps quantities, merges duplicates', () => {
    const cart = normalizeCart([{ key: 'p1:Original', name: 'Aria', price: 38900, qty: 1 }, { type: 'product', productId: 'p1', qty: 1 }, { type: 'product', productId: P1, qty: 99 }, { type: 'product', productId: P1, qty: 5 }, null, 'x'])
    expect(cart).toHaveLength(1)
    expect(cart[0].qty).toBe(20)
  })

  it('merge on login keeps the larger quantity of a shared line and unions the rest (no doubling)', () => {
    const server = [{ type: 'product', productId: P1, qty: 2 }, { type: 'product', productId: P2, qty: 1 }]
    const guest = [{ type: 'product', productId: P1, qty: 2 }, { type: 'product', productId: P2, qty: 3 }, { type: 'combo', comboSlug: 'room', qty: 1 }]
    const m = mergeCarts(server, guest)
    expect(m.map((l) => [l.key.split(':')[1], l.qty])).toEqual([[P1, 2], [P2, 3], ['room', 1]])
    expect(mergeCarts(server, [])).toHaveLength(2)
    expect(mergeCarts([], guest)).toHaveLength(3)
  })

  it('maps quote lines onto local lines, skipping lines the server could not price', () => {
    const items = normalizeCart([{ type: 'product', productId: P1, qty: 1 }, { type: 'product', productId: P2, qty: 2 }, { type: 'combo', comboSlug: 'room', qty: 1 }])
    const quote = {
      lines: [{ type: 'product', productId: P1, name: 'A', lineTotal: 10 }, { type: 'combo', comboSlug: 'room', name: 'Room', lineTotal: 30, config: [{ productId: S1 }] }],
      problems: [{ index: 1, code: 'PRODUCT_UNAVAILABLE', message: 'This product is no longer available' }],
      stockProblems: [{ productId: S1, name: 'Chair', requested: 4, available: 1 }],
    }
    const out = mapQuote(items, quote)
    expect(out[0].q.name).toBe('A')
    expect(out[1].problem.code).toBe('PRODUCT_UNAVAILABLE')
    expect(out[1].q).toBeNull()
    expect(out[2].q.name).toBe('Room') // not mis-paired with the failed line
    expect(out[2].stock).toMatchObject({ available: 1 }) // combo line flagged through its chosen piece
  })

  it('while the cart has changed since the quote, lines are paired by identity, never by position', () => {
    const items = normalizeCart([{ type: 'product', productId: P2, qty: 1 }, { type: 'product', productId: P1, qty: 1 }])
    const quote = { lines: [{ type: 'product', productId: P1, name: 'A' }, { type: 'product', productId: P2, name: 'B' }], problems: [], stockProblems: [] }
    const out = mapQuote(items, quote, false)
    expect([out[0].q.name, out[1].q.name]).toEqual(['B', 'A'])
  })

  it('normalizeLine rejects a combo with malformed picks', () => {
    expect(normalizeLine({ type: 'combo', comboSlug: 'room', picks: { a: 'b' }, qty: 1 })).toBeNull()
  })
})
