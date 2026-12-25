import { describe, expect, it } from 'vitest'
import { budgetStatusOf, defaultPeriod, durationScale, nextSort, sortState } from './usageModel'

describe('usageModel', () => {
  it('période par défaut : trente jours à l’horloge du poste, aujourd’hui compris', () => {
    for (const hour of [0, 12, 23]) {
      expect(defaultPeriod(new Date(2026, 11, 24, hour, 30))).toEqual({ start: '2026-11-25', end: '2026-12-24' })
    }
    // Trente jours à cheval sur un passage à l'heure d'hiver.
    expect(defaultPeriod(new Date(2026, 9, 26, 0, 30))).toEqual({ start: '2026-09-27', end: '2026-10-26' })
  })

  it('tri : la colonne active s’inverse, l’autre part du plus récent ou du plus long', () => {
    expect(nextSort('date_desc', 'date')).toBe('date_asc')
    expect(nextSort('date_asc', 'date')).toBe('date_desc')
    expect(nextSort('date_asc', 'duration')).toBe('duration_desc')
    expect(sortState('duration_asc', 'duration')).toBe('ascending')
    expect(sortState('duration_asc', 'date')).toBe('none')
  })

  it('échelle commune : la plus longue durée à 95 %, sinon la médiane', () => {
    const group = (median: number | null, p95: number | null) => ({
      key: null,
      label: '',
      calls_count: 1,
      median_duration_ms: median,
      p95_duration_ms: p95,
    })
    expect(durationScale([group(100, 300), group(400, null)])).toBe(400)
    expect(durationScale([group(null, null)])).toBe(1)
  })

  it('budget : le dépassement l’emporte sur l’approche', () => {
    expect([50, 90, 100].map((p) => budgetStatusOf(p).label)).toEqual([
      'DANS LES LIMITES',
      'APPROCHE DE LA LIMITE',
      'BUDGET DÉPASSÉ',
    ])
  })
})
