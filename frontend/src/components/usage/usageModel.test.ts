import { describe, expect, it } from 'vitest'
import { budgetStatusOf, defaultPeriod, durationScale, monthDays, nextSort, sortState } from './usageModel'

describe('usageModel', () => {
  it('période par défaut : trente jours, aujourd’hui compris', () => {
    expect(defaultPeriod(new Date('2026-12-24T10:00:00Z'))).toEqual({ start: '2026-11-25', end: '2026-12-24' })
  })

  it('tri : la colonne active s’inverse, l’autre part du plus récent ou du plus long', () => {
    expect(nextSort('date_desc', 'date')).toBe('date_asc')
    expect(nextSort('date_asc', 'date')).toBe('date_desc')
    expect(nextSort('date_asc', 'duration')).toBe('duration_desc')
    expect(sortState('duration_asc', 'duration')).toBe('ascending')
    expect(sortState('duration_asc', 'date')).toBe('none')
  })

  it('mois : un jour par barre, les jours sans coût compris', () => {
    const days = monthDays([{ date: '2026-12-02', cost: 1.5 }], new Date(2026, 11, 4))
    expect(days).toEqual([
      { day: 1, cost: 0 },
      { day: 2, cost: 1.5 },
      { day: 3, cost: 0 },
      { day: 4, cost: 0 },
    ])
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
