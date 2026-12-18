import { useQuery } from './useQuery'
import { getCategories, getCombos, getPublicSettings } from '../lib/shop'

const LONG = 5 * 60_000

export const useCategories = () => useQuery(['categories'], getCategories, { staleTime: LONG })
export const useCombos = () => useQuery(['combos'], getCombos, { staleTime: LONG })
export const useSettings = () => useQuery(['settings'], getPublicSettings, { staleTime: LONG })

/** The "within" delivery rule from public settings, or null while unknown (callers fall back to neutral wording). */
export function deliveryRule(settings) {
  const d = settings?.delivery
  const within = d?.zones?.find((z) => z.type === 'within')
  if (!within) return null
  return { radiusKm: d.radiusKm ?? within.radiusKm, freeAbove: within.freeAbove, charge: within.charge, estDays: within.estDays }
}

