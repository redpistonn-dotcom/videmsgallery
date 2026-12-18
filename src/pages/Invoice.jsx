import { Link, useParams } from 'react-router-dom'
import { PAYMENT_LABEL } from '../components/OrderView'
import { ErrorState, Skel } from '../components/ui/States'
import { useAuth } from '../context/AuthContext'
import { useQuery } from '../hooks/useQuery'
import { fetchInvoice, recallOrder } from '../lib/orders'
import { fmtInvDate, invoiceProblem, invoiceRows, money2, ratePct, taxColumns, textLines } from '../lib/invoice'
import { useSeo } from '../lib/seo'

const Multiline = ({ text }) => textLines(text).map((l, i) => <span key={i} className="inv-line">{l}</span>)

/** Printable GST invoice (A4). Signed in: the account endpoint; guest: order number + the phone remembered in this tab. */
export default function Invoice() {
  const { orderNo: raw } = useParams()
  const orderNo = raw.toUpperCase()
  const { isAuthed, loading: authLoading } = useAuth()
  const phone = recallOrder(orderNo)
  const ready = !authLoading && (isAuthed || !!phone)
  const q = useQuery(['invoice', orderNo, isAuthed ? 'me' : phone], (signal) => fetchInvoice(orderNo, { phone, signedIn: isAuthed, signal }), { enabled: ready, staleTime: 60_000 })
  useSeo({ title: `Invoice for order ${orderNo}`, noindex: true })
  const back = isAuthed ? `/account/orders/${orderNo}` : `/order/${orderNo}`

  if (authLoading || (ready && q.loading)) {
    return <main className="wrap inv-page" role="status" aria-busy="true" aria-label="Loading your invoice"><Skel w="30%" h={40} /><Skel w="100%" h={420} r="18px" className="fill-w" /></main>
  }
  if (!ready) {
    return (
      <main className="wrap acct-page narrow-page">
        <header className="shop-head"><h1>Your invoice</h1></header>
        <section className="acct-card">
          <p className="acct-muted">To keep your invoice private, first open order <strong>{orderNo}</strong> with the mobile number used when ordering.</p>
          <p><Link className="btn btn-primary" to={`/order/${orderNo}`}>Open my order</Link></p>
        </section>
      </main>
    )
  }
  if (q.error) {
    const p = invoiceProblem(q.error)
    return (
      <main className="wrap acct-page narrow-page">
        {p.kind === 'other' ? <ErrorState error={q.error} onRetry={q.refetch} /> : (
          <section className="acct-card">
            <h1 className="serif">{p.title}</h1>
            <p className="acct-muted">{p.text}</p>
            <p><Link className="btn btn-ghost" to={back}>Back to the order</Link></p>
          </section>
        )}
      </main>
    )
  }

  const inv = q.data || {}
  const cols = taxColumns(inv)
  const rows = invoiceRows(inv)
  const t = inv.totals || {}
  const s = inv.seller || {}
  const b = inv.buyer || {}
  return (
    <main className="wrap inv-page">
      <div className="inv-toolbar no-print">
        <Link to={back} className="back">← Back to the order</Link>
        <button className="btn btn-primary" onClick={() => window.print()}>Print or save as PDF</button>
      </div>
      <article className="inv-sheet" aria-labelledby="inv-h">
        <header className="inv-head">
          <div className="inv-seller">
            <img src="/brand/logo-full.png" alt="" width="913" height="658" />
            {s.legalName && <strong>{s.legalName}</strong>}
            {s.address && <p><Multiline text={s.address} /></p>}
            {s.gstin && <p>GSTIN: <b>{s.gstin}</b></p>}
            {s.stateName && <p>State: {s.stateName}{s.stateCode ? ` (${s.stateCode})` : ''}</p>}
          </div>
          <div className="inv-title">
            <h1 id="inv-h">Tax invoice</h1>
            <p>Original for recipient</p>
          </div>
        </header>

        <dl className="inv-meta">
          <div><dt>Invoice no.</dt><dd>{inv.number || '—'}</dd></div>
          <div><dt>Invoice date</dt><dd>{fmtInvDate(inv.date) || '—'}</dd></div>
          <div><dt>Order no.</dt><dd>{inv.orderNo || orderNo}</dd></div>
          <div><dt>Order date</dt><dd>{fmtInvDate(inv.orderDate) || '—'}</dd></div>
          {inv.placeOfSupply && <div><dt>Place of supply</dt><dd>{inv.placeOfSupply}</dd></div>}
          {inv.paymentStatus && <div><dt>Payment</dt><dd>{PAYMENT_LABEL[inv.paymentStatus] || inv.paymentStatus}</dd></div>}
        </dl>

        <div className="inv-parties">
          <section className="inv-party" aria-labelledby="inv-buyer">
            <h2 id="inv-buyer">Billed and shipped to</h2>
            {b.name && <strong>{b.name}</strong>}
            {b.address && <p><Multiline text={b.address} /></p>}
            {b.stateName && <p>State: {b.stateName}{b.stateCode ? ` (${b.stateCode})` : ''}</p>}
            {b.phone && <p>Phone: +91 {b.phone}</p>}
            {b.email && <p className="inv-mail">Email: {b.email}</p>}
          </section>
          <section className="inv-party" aria-labelledby="inv-supply">
            <h2 id="inv-supply">Tax</h2>
            <p>{inv.taxType === 'inter' ? 'Inter-state supply: IGST applies.' : 'Intra-state supply: CGST and SGST apply.'}</p>
            <p>All prices include GST.</p>
          </section>
        </div>

        <div className="inv-table-wrap" role="region" aria-label="Invoice lines, scrolls sideways on small screens" tabIndex={0}>
          <table className="inv-table">
            <thead>
              <tr>
                <th scope="col">Item</th><th scope="col">HSN</th><th scope="col">Qty</th><th scope="col">Rate</th><th scope="col">Discount</th>
                <th scope="col">Taxable value</th><th scope="col">GST</th>{cols.map(([k, l]) => <th key={k} scope="col">{l}</th>)}<th scope="col">Amount</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <td>{r.description}</td><td>{r.hsn || '—'}</td><td>{r.qty}</td><td>{money2(r.unitPrice)}</td><td>{Number(r.discount) ? money2(r.discount) : '—'}</td>
                  <td>{money2(r.taxableValue)}</td><td>{ratePct(r.gstRate)}</td>{cols.map(([k]) => <td key={k}>{money2(r[k])}</td>)}<td>{money2(r.total)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5}>Total</td><td>{money2(t.taxableValue)}</td><td />{cols.map(([k]) => <td key={k}>{money2(t[k])}</td>)}<td>{money2(t.grandTotal)}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="inv-sum">
          {t.amountInWords ? <p className="inv-words">Amount in words<strong>{t.amountInWords}</strong></p> : <span />}
          <dl className="inv-totals">
            <dt>Taxable value</dt><dd>{money2(t.taxableValue)}</dd>
            {cols.map(([k, l]) => [<dt key={`${k}t`}>{l}</dt>, <dd key={`${k}d`}>{money2(t[k])}</dd>])}
            <dt className="grand">Grand total</dt><dd className="grand">{money2(t.grandTotal)}</dd>
          </dl>
        </div>

        {(inv.footerNote || inv.notes) && <p className="inv-notes">{[inv.footerNote, inv.notes].filter(Boolean).join('\n')}</p>}
        <footer className="inv-foot"><span>Invoice {inv.number} · Order {inv.orderNo || orderNo}</span>{s.legalName && <span>Thank you for shopping with {s.legalName}.</span>}</footer>
      </article>
    </main>
  )
}
