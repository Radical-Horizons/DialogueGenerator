/** Monte l'écran Usage et coûts comme l'application : requêtes, routes et compte. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import type { LLMUsageStatistics, UsageDay } from '../../api/llmUsage'
import { useAuthStore } from '../../store/authStore'
import { UsageDashboard } from './UsageDashboard'

// eslint-disable-next-line react-refresh/only-export-components -- utilitaire de test, jamais rechargé à chaud
function Location() {
  const { pathname, search } = useLocation()
  return <div data-testid="location">{pathname + search}</div>
}

export function setUsageRole(role: 'writer' | 'guest', id = '1') {
  useAuthStore.setState({
    isAuthenticated: true,
    user: { id, username: role === 'guest' ? 'invité' : 'camille', role, is_active: true } as never,
  })
}

export function renderUsage(client = new QueryClient()) {
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/usage']}>
        <Routes>
          <Route path="/usage" element={<UsageDashboard />} />
          <Route path="*" element={<Location />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

/** Jour d'un graphique, sans appel sauf mention contraire. */
export function usageDay(date: string, extra: Partial<UsageDay> = {}): UsageDay {
  return {
    date,
    calls_count: 0,
    success_count: 0,
    error_count: 0,
    interrupted_count: 0,
    median_duration_ms: null,
    total_cost: 0,
    cost_by_model: [],
    ...extra,
  }
}

/** Chiffres du board `Usage`, état `evolution`. */
export const STATISTICS: LLMUsageStatistics = {
  total_tokens: 6_412_380,
  total_prompt_tokens: 6_000_000,
  total_completion_tokens: 412_380,
  total_cost: 21.82,
  calls_count: 470,
  success_count: 452,
  error_count: 9,
  interrupted_count: 9,
  success_rate: 96.2,
  median_duration_ms: 13_800,
  p95_duration_ms: 33_100,
  by_action: [
    { key: 'continuation', label: 'Suite', calls_count: 458, median_duration_ms: 14_200, p95_duration_ms: 31_800 },
    { key: 'regeneration', label: 'Régénération', calls_count: 12, median_duration_ms: 14_900, p95_duration_ms: null },
  ],
  by_model: [
    { key: 'modele-a', label: 'modele-a', calls_count: 470, median_duration_ms: 13_800, p95_duration_ms: 33_100 },
  ],
  models: ['modele-a', 'modele-b'],
  accounts: [
    { value: 'camille', label: 'camille' },
    { value: '__unknown__', label: 'Autre' },
  ],
  days: [
    usageDay('2026-12-11', {
      calls_count: 26,
      success_count: 24,
      error_count: 1,
      interrupted_count: 1,
      median_duration_ms: 17_900,
      total_cost: 1.21,
      cost_by_model: [
        { model: 'modele-a', cost: 0.99 },
        { model: 'modele-c', cost: 0.22 },
      ],
    }),
  ],
  previous: {
    start_date: '2026-10-26',
    end_date: '2026-11-24',
    calls_count: 409,
    success_count: 389,
    error_count: 13,
    interrupted_count: 7,
    median_duration_ms: 12_600,
    p95_duration_ms: 29_700,
    total_cost: 18.77,
  },
  start_date: '2026-11-25',
  end_date: '2026-12-24',
}
