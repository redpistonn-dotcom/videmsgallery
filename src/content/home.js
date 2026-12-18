// Static marketing copy: things the API has no model for. Edit here, not in the components.
// Everything that is a *price, stock level, product, combo, delivery rule, store detail, announcement, offer chip, trust line or
// review* comes from the API instead (settings.store / settings.home edited in the admin, GET /reviews/featured).

export const craft = [
  ['01', 'Seasoned solid wood', 'Kiln-dried sheesham, teak and mango for strength that holds shape for decades.'],
  ['02', 'Designed in-house', 'Proportions tested for real homes: comfortable, compact and elegant.'],
  ['03', 'Delivered by our team', 'Careful delivery and assembly by our own people. Outside our delivery area we arrange it separately.'],
  ['04', 'Transparent pricing', 'Clear prices and no hidden charges. Delivery is shown before you pay.'],
]

// Service band. `icon` keys are drawn in pages/Home.jsx.
export const services = [
  ['Free delivery', 'On qualifying orders, delivered by our own team', 'truck'],
  ['Free assembly', 'Installed by our trained carpenters', 'tool'],
  ['Up to 3 years warranty', 'On structure and workmanship', 'shield'],
  ['Easy EMI', 'Pay over time on larger orders', 'card'],
]

export const budgets = [['Under ₹10,000', 10000], ['Under ₹25,000', 25000], ['Under ₹50,000', 50000], ['Under ₹75,000', 75000]]
