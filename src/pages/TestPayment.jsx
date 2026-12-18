import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { inr } from '../lib/money'

export default function TestPayment() {
  const location = useLocation()
  const navigate = useNavigate()
  const [token] = useState(() => new URLSearchParams(location.search).get('token') || '')
  const [session, setSession] = useState(null)
  const [error, setError] = useState(() => token ? '' : 'This test payment link is missing or invalid. Return to your order and try again.')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!token) return undefined
    let active = true
    api.get('/payments/mock/session', { query: { token } })
      .then((data) => { if (active) setSession(data) })
      .catch((e) => { if (active) setError(e.message || 'This test payment session is unavailable. Return to your order and try again.') })
    navigate('/test-payment', { replace: true })
    return () => { active = false }
  }, [token, navigate])

  const complete = async (outcome) => {
    setBusy(true)
    setError('')
    try {
      const result = await api.post('/payments/mock/complete', { token, outcome })
      const payment = result.paymentStatus === 'paid' ? 'success' : result.paymentStatus === 'failed' ? 'failed' : 'pending'
      navigate(`/order/${encodeURIComponent(result.orderNo)}?payment=${payment}`, { replace: true })
    } catch (e) {
      setError(e.message || 'The test payment could not be completed. Please return to your order and try again.')
      setBusy(false)
    }
  }

  return (
    <main className="test-payment" aria-labelledby="test-payment-title">
      <span className="mono-label">Development only</span>
      <h1 id="test-payment-title">Test payment simulator</h1>
      <p>Choose an outcome to test checkout and order handling.</p>
      <p className="test-warning" role="note">SIMULATED PAYMENT — NO MONEY WILL BE CHARGED. This page does not contact a bank or payment provider.</p>
      {error && <p className="pay-note" role="alert">{error}</p>}
      {session && (
        <>
          <div className="sum"><span>Order {session.orderNo}</span><strong>{inr(session.total)}</strong></div>
          {session.paymentStatus === 'paid' || session.status !== 'pending_payment' ? (
            <p role="status">{session.paymentStatus === 'paid' ? 'This order is already paid.' : 'This order is no longer awaiting payment.'} <Link to={`/order/${encodeURIComponent(session.orderNo)}`}>Return to order</Link></p>
          ) : (
            <div className="test-actions">
              <button className="btn btn-primary" type="button" disabled={busy} onClick={() => complete('success')}>{busy ? 'Processing test result…' : 'Simulate successful payment'}</button>
              <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => complete('failed')}>Simulate failed payment</button>
              <Link className="btn btn-ghost" to={`/order/${encodeURIComponent(session.orderNo)}`}>Cancel and return to order</Link>
            </div>
          )}
        </>
      )}
    </main>
  )
}
