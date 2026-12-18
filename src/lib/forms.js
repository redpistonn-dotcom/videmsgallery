// Client-side form checks. They mirror the API rules only to give instant feedback; the server validates everything again
// and its `details[].path` messages are mapped back onto the same fields (see fieldErrors in api.js).
export const STATES = ['Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Delhi', 'Jammu & Kashmir', 'Chandigarh', 'Puducherry']

export const cleanPhone = (v) => String(v || '').replace(/[\s-]/g, '').replace(/^(\+91|91|0)(?=\d{10}$)/, '')
export const fmtPhone = (v) => {
  if (!/^[\d\s]*$/.test(v)) return v
  const d = v.replace(/\s/g, '').slice(0, 10)
  return d.length > 5 ? `${d.slice(0, 5)} ${d.slice(5)}` : d
}
export const fmtPin = (v) => String(v || '').replace(/\D/g, '').slice(0, 6)

export const isPhone = (v) => /^[6-9]\d{9}$/.test(cleanPhone(v))
export const isPin = (v) => /^[1-9]\d{5}$/.test(v || '')
export const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((v || '').trim())

export function validateContact(f) {
  const e = {}
  if ((f.name || '').trim().length < 2) e.name = 'Enter your full name'
  if (!isPhone(f.phone)) e.phone = 'Enter a valid 10-digit mobile number'
  if ((f.email || '').trim() && !isEmail(f.email)) e.email = 'Enter a valid email address'
  return e
}

export function validateAddress(f) {
  const e = {}
  if ((f.line1 || '').trim().length < 5) e.line1 = 'Enter your house / flat number and street'
  if ((f.city || '').trim().length < 2) e.city = 'Enter your city'
  if (!f.state) e.state = 'Select your state'
  if (!isPin(f.pincode)) e.pincode = 'Enter a valid 6-digit pincode'
  return e
}

/** Checkout form (guest or new address): contact + address. */
export const validateCheckout = (f) => ({ ...validateContact(f), ...validateAddress(f) })

// Same rules as the API (backend/src/lib/password.js) so the checklist agrees with what the server will accept.
export function passwordChecks(pw, { email = '', phone = '' } = {}) {
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(pw)).length
  const local = (email || '').toLowerCase().split('@')[0]
  const lower = pw.toLowerCase()
  return [
    { id: 'len', label: 'At least 10 characters', ok: pw.length >= 10 },
    { id: 'mix', label: 'Two kinds of characters (letters, digits, symbols)', ok: kinds >= 2 },
    { id: 'own', label: 'Not your e-mail or phone number', ok: pw.length > 0 && !(email && (lower === email.toLowerCase() || (local.length >= 6 && lower.includes(local)))) && !(phone && lower.includes(cleanPhone(phone))) },
  ]
}
export const passwordOk = (pw, ctx) => passwordChecks(pw, ctx).every((c) => c.ok)

/** Map API field paths ("address.pincode", "customer.phone", "newPassword") onto form field ids. */
export function mapServerErrors(serverErrors, map = {}) {
  const out = {}
  for (const [path, msg] of Object.entries(serverErrors)) {
    const id = map[path] || path.split('.').pop()
    if (!(id in out)) out[id] = msg
  }
  return out
}

/** a*****@gmail.com: enough to recognise the address, not enough to read it over someone's shoulder */
export const maskEmail = (email) => {
  const [user = '', domain = ''] = String(email).split('@')
  return `${user.slice(0, 1)}${'*'.repeat(Math.max(2, Math.min(user.length - 1, 6)))}@${domain}`
}
