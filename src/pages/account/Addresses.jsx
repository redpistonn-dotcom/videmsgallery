import { useState } from 'react'
import { Async, EmptyState } from '../../components/ui/States'
import { Field, fieldAria } from '../../components/ui/Field'
import { useToast } from '../../components/ui/Toast'
import { useQuery, invalidate } from '../../hooks/useQuery'
import { api, ApiError, fieldErrors } from '../../lib/api'
import { STATES, cleanPhone, fmtPhone, fmtPin, mapServerErrors, validateAddress, isPhone } from '../../lib/forms'
import { useSeo } from '../../lib/seo'
import { authMessage } from '../Login'
import AddressMapPicker from '../../components/AddressMapPicker'

const LABELS = ['Home', 'Work', 'Other']
const blank = { label: 'Home', name: '', phone: '', line1: '', line2: '', landmark: '', city: '', state: '', pincode: '', location: null, isDefault: false }

export const addressesKey = ['addresses']
export const useAddresses = (enabled = true) => useQuery(addressesKey, (signal) => api.get('/me/addresses', { signal }).then((r) => r.items), { staleTime: 15_000, enabled })

export function AddressLines({ a }) {
  return (
    <address>
      <strong>{a.name}</strong> · +91 {a.phone}<br />
      {a.line1}{a.line2 && <>, {a.line2}</>}<br />
      {a.landmark && <>Near {a.landmark}<br /></>}
      {a.city}, {a.state} — {a.pincode}
    </address>
  )
}

/** Add / edit form. `onSaved(address)` after the server accepted it. */
export function AddressForm({ initial, onSaved, onCancel, defaultName = '', defaultPhone = '', first = false }) {
  const toast = useToast()
  const [f, setF] = useState(() => (initial ? { ...blank, ...initial, line2: initial.line2 || '', landmark: initial.landmark || '', location: initial.location || null, phone: fmtPhone(initial.phone) } : { ...blank, name: defaultName, phone: fmtPhone(defaultPhone), isDefault: first }))
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: k === 'pincode' ? fmtPin(e.target.value) : k === 'phone' ? fmtPhone(e.target.value) : e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    const v = { ...validateAddress(f) }
    if (f.name.trim().length < 2) v.name = 'Enter the recipient name'
    if (!isPhone(f.phone)) v.phone = 'Enter a valid 10-digit mobile number'
    if (!f.label.trim()) v.label = 'Give this address a label'
    setErrors(v)
    if (Object.keys(v).length) { document.getElementById(`a-${Object.keys(v)[0]}`)?.focus(); return }
    setBusy(true)
    const body = { label: f.label.trim(), name: f.name.trim(), phone: cleanPhone(f.phone), line1: f.line1.trim(), line2: f.line2.trim() || null, landmark: f.landmark.trim() || null, city: f.city.trim(), state: f.state, pincode: f.pincode, location: f.location, isDefault: f.isDefault }
    try {
      const saved = initial ? await api.patch(`/me/addresses/${initial.id}`, body) : await api.post('/me/addresses', body)
      invalidate('["addresses"')
      onSaved?.(saved)
    } catch (er) {
      const mapped = mapServerErrors(fieldErrors(er))
      if (er instanceof ApiError && er.code === 'ADDRESS_LABEL_EXISTS') setErrors({ label: 'You already have an address with this label' })
      else if (Object.keys(mapped).length) setErrors(mapped)
      else toast.push(authMessage(er, "We couldn't save this address."), { tone: 'error' })
    } finally { setBusy(false) }
  }

  return (
    <form className="addr-form auth-form" onSubmit={submit} noValidate aria-label={initial ? 'Edit address' : 'Add address'}>
      <div className="fld-row">
        <Field id="a-label" label="Label" required error={errors.label}>
          <input {...fieldAria('a-label', errors.label)} list="a-labels" value={f.label} onChange={set('label')} maxLength={40} autoComplete="off" />
          <datalist id="a-labels">{LABELS.map((l) => <option key={l} value={l} />)}</datalist>
        </Field>
        <Field id="a-name" label="Recipient name" required error={errors.name}><input {...fieldAria('a-name', errors.name)} value={f.name} onChange={set('name')} autoComplete="name" maxLength={100} /></Field>
      </div>
      <Field id="a-phone" label="Mobile number" required error={errors.phone}><input {...fieldAria('a-phone', errors.phone)} value={f.phone} onChange={set('phone')} type="tel" inputMode="tel" autoComplete="tel" /></Field>
      <Field id="a-line1" label="House / flat no. and street" required error={errors.line1}><input {...fieldAria('a-line1', errors.line1)} value={f.line1} onChange={set('line1')} autoComplete="address-line1" maxLength={200} /></Field>
      <div className="fld-row">
        <Field id="a-line2" label="Area / locality"><input id="a-line2" value={f.line2} onChange={set('line2')} autoComplete="address-line2" maxLength={200} /></Field>
        <Field id="a-landmark" label="Landmark"><input id="a-landmark" value={f.landmark} onChange={set('landmark')} maxLength={100} /></Field>
      </div>
      <div className="fld-row three">
        <Field id="a-city" label="City" required error={errors.city}><input {...fieldAria('a-city', errors.city)} value={f.city} onChange={set('city')} autoComplete="address-level2" maxLength={80} /></Field>
        <Field id="a-state" label="State" required error={errors.state}>
          <select {...fieldAria('a-state', errors.state)} value={f.state} onChange={set('state')} autoComplete="address-level1"><option value="">Select</option>{STATES.map((s) => <option key={s}>{s}</option>)}</select>
        </Field>
        <Field id="a-pincode" label="Pincode" required error={errors.pincode}><input {...fieldAria('a-pincode', errors.pincode)} value={f.pincode} onChange={set('pincode')} inputMode="numeric" autoComplete="postal-code" maxLength={6} /></Field>
      </div>
      <AddressMapPicker location={f.location} onChange={(location) => setF((s) => ({ ...s, location }))} />
      <label className="check-row"><input type="checkbox" checked={f.isDefault} disabled={initial?.isDefault || first} onChange={(e) => setF({ ...f, isDefault: e.target.checked })} /> <span>Use as my default delivery address</span></label>
      <div className="t-actions">
        <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : initial ? 'Save address' : 'Add address'}</button>
        {onCancel && <button className="btn btn-ghost" type="button" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  )
}

export default function Addresses() {
  const q = useAddresses()
  const toast = useToast()
  const [mode, setMode] = useState(null) // null | 'new' | address
  const [confirmId, setConfirmId] = useState(null)
  useSeo({ title: 'My addresses', noindex: true })

  const makeDefault = async (a) => {
    try { await api.patch(`/me/addresses/${a.id}`, { isDefault: true }); invalidate('["addresses"'); toast.push(`${a.label} is now your default address`) } catch (e) { toast.push(authMessage(e, "We couldn't change your default address."), { tone: 'error' }) }
  }
  const remove = async (a) => {
    try { await api.del(`/me/addresses/${a.id}`); invalidate('["addresses"'); setConfirmId(null); toast.push('Address deleted') } catch (e) { toast.push(authMessage(e, "We couldn't delete that address."), { tone: 'error' }) }
  }

  return (
    <section className="acct-card" aria-labelledby="h-addr">
      <div className="acct-card-head">
        <h2 id="h-addr">Saved addresses</h2>
        {mode === null && <button className="btn btn-ghost" onClick={() => setMode('new')} disabled={(q.data?.length || 0) >= 10}>Add address</button>}
      </div>
      {mode !== null && (
        <AddressForm
          key={mode === 'new' ? 'new' : mode.id}
          initial={mode === 'new' ? null : mode}
          first={!q.data?.length}
          onSaved={() => { setMode(null); toast.push('Address saved') }}
          onCancel={() => setMode(null)}
        />
      )}
      <Async q={q} compact skeleton={<div role="status" aria-busy="true" aria-label="Loading addresses" className="addr-list"><div className="skel" style={{ height: 120, borderRadius: 18 }} /><div className="skel" style={{ height: 120, borderRadius: 18 }} /></div>}>
        {(list) => list.length === 0 && mode === null ? (
          <EmptyState art={false} title="No saved addresses yet" action={<button className="btn btn-primary" onClick={() => setMode('new')}>Add your first address</button>}>Saved addresses fill in your delivery details at checkout.</EmptyState>
        ) : (
          <ul className="addr-list">
            {list.map((a) => (
              <li key={a.id} className={`addr-card ${a.isDefault ? 'default' : ''}`}>
                <div className="addr-top"><span className="addr-label">{a.label}</span>{a.isDefault && <span className="ochip ok">Default</span>}</div>
                <AddressLines a={a} />
                {confirmId === a.id ? (
                  <p className="wish-confirm" role="alert">Delete this address? <button className="link-btn" onClick={() => remove(a)}>Yes, delete</button> <button className="link-btn" onClick={() => setConfirmId(null)} autoFocus>Cancel</button></p>
                ) : (
                  <div className="addr-actions">
                    <button className="link-btn" onClick={() => setMode(a)}>Edit</button>
                    {!a.isDefault && <button className="link-btn" onClick={() => makeDefault(a)}>Make default</button>}
                    <button className="link-btn" onClick={() => setConfirmId(a.id)}>Delete</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Async>
    </section>
  )
}
