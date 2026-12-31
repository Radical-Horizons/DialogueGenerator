/** Évolution de l'usage (story 13.2, matrice) : jours vides, écarts, modèles, longue période. */
import { describe, expect, it } from 'vitest'
import type { LLMUsageStatistics } from '../../api/llmUsage'
import {
  axisLabels,
  barHeight,
  callsReading,
  chartDays,
  costReading,
  costSeries,
  dayLabeler,
  durationCeiling,
  durationPath,
  durationReading,
  figureDeltas,
  nothingBeforeText,
  readingText,
} from './evolutionModel'
import { STATISTICS, usageDay } from './usageTestUtils'

/** Espaces insécables d'`Intl` ramenées à des espaces ordinaires. */
const plain = (text: string | null) => text?.replace(/\s/g, ' ')

const period = (start: string, end: string, ...dates: string[]): LLMUsageStatistics => ({
  ...STATISTICS,
  start_date: start,
  end_date: end,
  days: dates.map((date) => usageDay(date, { calls_count: 1 })),
})

describe('jours', () => {
  it('complète les jours sans appel, changement d’heure compris', () => {
    const days = chartDays(period('2026-10-23', '2026-10-27', '2026-10-25'))
    expect(days.map((day) => [day.date, day.calls_count])).toEqual([
      ['2026-10-23', 0],
      ['2026-10-24', 0],
      ['2026-10-25', 1],
      ['2026-10-26', 0],
      ['2026-10-27', 0],
    ])
  })

  it('366 jours tiennent en entier ; au-delà, du premier au dernier jour qui a un appel', () => {
    expect(chartDays(period('2024-01-01', '2024-12-31', '2024-03-01'))).toHaveLength(366)
    const long = chartDays(period('2024-01-01', '2025-01-01', '2024-03-01', '2024-03-04'))
    expect(long.map((day) => day.date)).toEqual(['2024-03-01', '2024-03-02', '2024-03-03', '2024-03-04'])
  })

  it('année à demi tapée ou période à l’envers : ni échec ni siècles de jours', () => {
    expect(chartDays(period('0002-12-01', '2026-12-20', '2026-12-10'))).toHaveLength(1)
    expect(chartDays(period('0001-01-01', '9999-12-31', '2026-12-10'))).toHaveLength(1)
    expect(chartDays(period('2026-12-20', '2026-12-01'))).toEqual([])
  })

  it('libellés du board ; l’année au-delà d’un an', () => {
    const days = chartDays(period('2026-11-25', '2026-12-24', '2026-12-11'))
    expect(axisLabels(days)).toEqual(['25 NOV.', '9 DÉC.', '24 DÉC.'])
    expect(axisLabels(days.slice(0, 1))).toEqual(['25 NOV.'])
    expect(dayLabeler(days)('2026-12-11', 'long')).toBe('ven. 11 décembre')
    expect(dayLabeler(days)('2026-12-11', 'short')).toBe('ven. 11 déc.')
    const years = chartDays(period('2024-01-01', '2026-12-31', '2024-02-01', '2026-02-01'))
    expect(axisLabels(years)).toEqual(['1 FÉVR. 2024', '31 JANV. 2025', '1 FÉVR. 2026'])
    // 366 jours : le même jour aux deux bouts, un an d'écart.
    expect(axisLabels(chartDays(period('2025-12-25', '2026-12-25', '2026-02-01')))).toEqual([
      '25 DÉC. 2025',
      '25 JUIN 2026',
      '25 DÉC. 2026',
    ])
  })
})

describe('échelles', () => {
  const lasting = (...medians: (number | null)[]) =>
    medians.map((median_duration_ms, index) => usageDay(`2026-12-0${index + 1}`, { median_duration_ms }))

  it.each([
    [17_900, 20_000],
    [20_000, 20_000],
    [20_001, 40_000],
    [850, 1000],
    [95_000, 100_000],
    [null, 10],
  ])('haut de l’échelle : %s → %s', (median, ceiling) => {
    expect(durationCeiling(lasting(median))).toBe(ceiling)
  })

  it('la courbe s’interrompt aux jours sans valeur', () => {
    expect(durationPath(lasting(10_000, 20_000, null, null, 5000), 20_000)).toBe('M0.5 70.0 L1.5 0.0 M4.5 105.0')
  })

  it('une part infime reste visible, un jour vide n’a pas de barre', () => {
    expect([barHeight(0, 10), barHeight(0.001, 10), barHeight(10, 10), barHeight(0, 0)]).toEqual([0, 2, 126, 0])
  })
})

describe('modèles', () => {
  const costs = (...entries: [string, number][]) =>
    usageDay('2026-12-11', {
      calls_count: 1,
      total_cost: entries.reduce((sum, [, cost]) => sum + cost, 0),
      cost_by_model: entries.map(([model, cost]) => ({ model, cost })),
    })

  it('les trois plus chers de la période, puis les autres ensemble', () => {
    const days = [costs(['a', 0.1], ['b', 0.5], ['e', 0.01]), costs(['c', 0.3], ['d', 0.2], ['a', 0.3])]
    const series = costSeries(days)
    expect(series.map(({ name }) => name)).toEqual(['b', 'a', 'c', 'Autres modèles (2)'])
    expect(plain(readingText('x', costReading(days[0], series)))).toBe(
      'x, 0,57 €, 0,47 € b, 0,09 € a, 0,0093 € autres modèles',
    )
  })

  it('trois modèles : aucun « Autres » ; un seul : le total suffit', () => {
    expect(costSeries([costs(['a', 1], ['b', 2], ['c', 3])]).map(({ name }) => name)).toEqual(['c', 'b', 'a'])
    const one = costs(['a', 1])
    expect(plain(readingText('x', costReading(one, costSeries([one]))))).toBe('x, 0,93 €')
  })
})

describe('lecture d’un jour', () => {
  const read = (day: ReturnType<typeof usageDay>) =>
    [durationReading(day), callsReading(day), costReading(day, [])].map((one) => plain(readingText('x', one)))

  it('valeurs, échecs et parts', () => {
    expect(read(STATISTICS.days[0])).toEqual(['x, 17,9 s, 24 réussis', 'x, 26 appels, 1 échec (3,8 %)', 'x, 1,13 €'])
  })

  it('jour sans appel, jour sans réussite', () => {
    expect(read(usageDay('2026-12-11'))).toEqual(['x, aucun appel', 'x, aucun appel', 'x, aucun appel'])
    expect(read(usageDay('2026-12-11', { calls_count: 2, error_count: 2 }))).toEqual([
      'x, aucun appel réussi',
      'x, 2 appels, 2 échecs (100,0 %)',
      'x, 0,00 €',
    ])
  })
})

describe('écarts', () => {
  const deltas = (now: Partial<LLMUsageStatistics>, before: Partial<LLMUsageStatistics['previous']> = {}) =>
    figureDeltas({ ...STATISTICS, ...now, previous: { ...STATISTICS.previous!, ...before } })?.map(plain)

  it('ceux du board', () => {
    expect(deltas({})).toEqual(['+1,2 s sur la période d’avant', '+3,4 s', '+61', '−4', '+2', '+2,85 €'])
  })

  it('mesure absente avant ou maintenant : la valeur d’avant, sans écart', () => {
    expect(deltas({}, { p95_duration_ms: null })![1]).toBe('avant : moins de 20 réussis')
    expect(deltas({ p95_duration_ms: null }, { p95_duration_ms: 31_200 })![1]).toBe('avant : 31,2 s')
    expect(deltas({}, { median_duration_ms: null })![0]).toBe('avant : aucun appel réussi')
    expect(deltas({ median_duration_ms: null })![0]).toBe('avant : 12,6 s')
  })

  it('écart nul : inchangé, même avec un reste de flottant', () => {
    expect(
      deltas(
        { median_duration_ms: 12_600, calls_count: 409, total_cost: 0.1 + 0.2 },
        { median_duration_ms: 12_600.2, total_cost: 0.3 },
      ),
    ).toEqual(['inchangé sur la période d’avant', '+3,4 s', 'inchangé', '−4', '+2', 'inchangé'])
  })

  it('rien avant : une phrase datée ; aucun calendrier avant : rien', () => {
    const empty = { ...STATISTICS.previous!, calls_count: 0 }
    expect(figureDeltas({ ...STATISTICS, previous: empty })).toBeNull()
    expect(nothingBeforeText({ ...empty, start_date: '2026-12-09', end_date: '2026-12-09' })).toContain('(9 décembre)')
    expect(nothingBeforeText({ ...empty, start_date: '2025-12-09', end_date: '2026-01-09' })).toContain(
      '(9 décembre 2025 → 9 janvier 2026)',
    )
    expect(nothingBeforeText(STATISTICS.previous)).toBeNull()
    expect([figureDeltas({ ...STATISTICS, previous: null }), nothingBeforeText(null)]).toEqual([null, null])
  })
})
