/**
 * `/usage` par URL : un invité lit « réservé aux comptes », sans aucune requête (le serveur
 * refuse l'historique et les statistiques, 403).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import * as costsAPI from '../../api/costs'
import * as usageAPI from '../../api/llmUsage'
import { useAuthStore } from '../../store/authStore'
import { UsageDashboard, USAGE_GUEST_TEXT } from './UsageDashboard'

vi.mock('../../api/llmUsage', () => ({ getUsageStatistics: vi.fn(), getUsageHistory: vi.fn() }))
vi.mock('../../api/costs', () => ({ getBudget: vi.fn(), getUsage: vi.fn() }))

function setRole(role: 'writer' | 'guest') {
  useAuthStore.setState({
    isAuthenticated: true,
    user: { id: '1', username: role === 'guest' ? 'invité' : 'marc', role, is_active: true } as never,
  })
}

function renderUsage() {
  return render(
    <MemoryRouter initialEntries={['/usage']}>
      <Routes>
        <Route path="/usage" element={<UsageDashboard />} />
        <Route path="/login" element={<div>page de connexion</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('UsageDashboard et invité', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    const forbidden = new Error('Request failed with status code 403')
    vi.mocked(usageAPI.getUsageStatistics).mockRejectedValue(forbidden)
    vi.mocked(usageAPI.getUsageHistory).mockRejectedValue(forbidden)
    vi.mocked(costsAPI.getBudget).mockRejectedValue(forbidden)
    vi.mocked(costsAPI.getUsage).mockRejectedValue(forbidden)
  })

  it('invité : écran réservé aux comptes, aucune requête, Connexion mène à /login', async () => {
    setRole('guest')
    renderUsage()

    expect(screen.getByRole('heading', { name: "Suivi d'utilisation LLM" })).toBeInTheDocument()
    expect(screen.getByTestId('usage-guest')).toHaveTextContent(USAGE_GUEST_TEXT)
    expect(screen.queryByText(/erreur/i)).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Date de début')).not.toBeInTheDocument()
    for (const read of [usageAPI.getUsageStatistics, usageAPI.getUsageHistory, costsAPI.getBudget, costsAPI.getUsage]) {
      expect(read).not.toHaveBeenCalled()
    }

    await userEvent.click(screen.getByRole('button', { name: 'Connexion' }))
    expect(screen.getByText('page de connexion')).toBeInTheDocument()
  })

  it('compte : les statistiques sont demandées, sans écran réservé', async () => {
    setRole('writer')
    renderUsage()

    expect(await screen.findByText(/^Erreur/)).toBeInTheDocument()
    expect(usageAPI.getUsageStatistics).toHaveBeenCalledOnce()
    expect(screen.queryByTestId('usage-guest')).not.toBeInTheDocument()
  })
})
