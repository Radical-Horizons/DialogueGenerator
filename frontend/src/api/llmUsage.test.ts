/** Usage et coûts : chiffres, historique et export demandent les mêmes appels (story 13.2). */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import apiClient from './client'
import { exportUsage, getUsageHistory, getUsageStatistics } from './llmUsage'

vi.mock('./client', () => ({ default: { get: vi.fn() } }))

describe('lectures de l’usage', () => {
  beforeEach(() => {
    vi.mocked(apiClient.get).mockReset().mockResolvedValue({ data: {} })
  })

  it('mêmes filtres et fuseau du poste sur les trois lectures', async () => {
    const filters = { startDate: '2026-12-01', endDate: '2026-12-20', model: 'modele-a', account: 'camille' }
    await getUsageStatistics(filters)
    await getUsageHistory(filters, { sort: 'date_desc', page: 1, pageSize: 50 })
    await exportUsage(filters)

    const urls = vi.mocked(apiClient.get).mock.calls.map(([url]) => new URL(url, 'http://localhost'))
    expect(urls.map((url) => url.pathname)).toEqual([
      '/api/v1/llm-usage/statistics',
      '/api/v1/llm-usage/history',
      '/api/v1/llm-usage/export',
    ])
    for (const { searchParams } of urls) {
      expect(Object.fromEntries(searchParams)).toMatchObject({
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        start_date: '2026-12-01',
        end_date: '2026-12-20',
        model: 'modele-a',
        account: 'camille',
      })
    }
    expect(vi.mocked(apiClient.get).mock.calls[2][1]).toMatchObject({ responseType: 'blob' })
  })
})
