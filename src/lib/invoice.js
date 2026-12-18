// GST invoice view helpers (PHASE3_PLAN D). The server computes every number; these only format and arrange them.
import { ApiError } from './api'

const fmt2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** ₹1,23,456.50 (two decimals, as on a tax invoice). */
export const money2 = (n) => (n === null || n === undefined || n === '' || Number.isNaN(Number(n)) ? '—' : `${Number(n) < 0 ? '−' : ''}₹${fmt2.format(Math.abs(Number(n)))}`)
export const ratePct = (r) => (r === null || r === undefined || r === '' || Number.isNaN(Number(r)) ? '—' : `${Number(r)}%`)

/** "2026-12-05" or an ISO time -> "05 Dec 2026" (dates without a time are calendar dates, not UTC midnight). */
export function fmtInvDate(d) {
  if (!d) return ''
  const x = new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(d)) ? `${d}T00:00:00` : d)
  return Number.isNaN(x.getTime()) ? String(d) : x.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

/** Tax columns: CGST + SGST within the seller's state, IGST across states. */
export const taxColumns = (inv) => (inv?.taxType === 'inter' ? [['igst', 'IGST']] : [['cgst', 'CGST'], ['sgst', 'SGST']])

/** Goods lines plus the delivery charge (when one was charged) as table rows. */
export function invoiceRows(inv) {
  const rows = (Array.isArray(inv?.lines) ? inv.lines : []).map((l, i) => ({ key: `l${i}`, ...l }))
  if (inv?.shipping && typeof inv.shipping === 'object') rows.push({ key: 'ship', description: 'Delivery charges', hsn: null, qty: 1, unitPrice: inv.shipping.total, discount: 0, ...inv.shipping })
  return rows
}

/** Multi-line text from the API (addresses) -> non-empty trimmed lines. */
export const textLines = (s) => String(s ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)

/** What to tell the customer when the invoice cannot be shown. { kind: 'not-ready'|'not-found'|'other', title?, text? } */
export function invoiceProblem(e) {
  if (e instanceof ApiError && (e.status === 409 || e.code === 'INVOICE_NOT_AVAILABLE')) return { kind: 'not-ready', title: "Your invoice isn't ready yet", text: 'We issue the GST invoice once your order is confirmed. Please check again after we confirm it.' }
  if (e instanceof ApiError && e.status === 404) return { kind: 'not-found', title: "We couldn't find this invoice", text: 'Check the order number, or open the order again with the mobile number used when ordering.' }
  return { kind: 'other' }
}
