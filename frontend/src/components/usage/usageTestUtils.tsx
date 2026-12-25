/** Monte l'écran Usage et coûts comme l'application : requêtes, routes et compte. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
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
