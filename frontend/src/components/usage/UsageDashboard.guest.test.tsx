/** `/usage` par URL : un invité lit « réservé aux comptes », sans aucune requête (refusées, 403). */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as costsAPI from '../../api/costs'
import * as usageAPI from '../../api/llmUsage'
import { USAGE_GUEST_TEXT } from './UsageDashboard'
import { renderUsage, setUsageRole } from './usageTestUtils'

vi.mock('../../api/llmUsage', () => ({ getUsageStatistics: vi.fn(), getUsageHistory: vi.fn(), exportUsage: vi.fn() }))
vi.mock('../../api/costs', () => ({ getBudget: vi.fn() }))

describe('UsageDashboard et invité', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    const forbidden = new Error('Request failed with status code 403')
    vi.mocked(usageAPI.getUsageStatistics).mockRejectedValue(forbidden)
    vi.mocked(usageAPI.getUsageHistory).mockRejectedValue(forbidden)
    vi.mocked(costsAPI.getBudget).mockRejectedValue(forbidden)
  })

  it('invité : écran réservé aux comptes, aucune requête, Connexion mène à /login', async () => {
    setUsageRole('guest')
    renderUsage()

    expect(screen.getByRole('heading', { name: 'Usage et coûts' })).toBeInTheDocument()
    expect(screen.getByTestId('usage-guest')).toHaveTextContent(USAGE_GUEST_TEXT)
    expect(screen.queryByText(/erreur/i)).not.toBeInTheDocument()
    expect(screen.queryByLabelText('DU')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Exporter/ })).not.toBeInTheDocument()
    for (const read of [usageAPI.getUsageStatistics, usageAPI.getUsageHistory, usageAPI.exportUsage, costsAPI.getBudget]) {
      expect(read).not.toHaveBeenCalled()
    }

    await userEvent.click(screen.getByRole('button', { name: 'Connexion' }))
    expect(screen.getByTestId('location')).toHaveTextContent('/login')
  })

  it('compte : les statistiques sont demandées, sans écran réservé', async () => {
    setUsageRole('writer')
    renderUsage()

    expect(await screen.findByRole('alert')).toHaveTextContent(/^Erreur/)
    expect(usageAPI.getUsageStatistics).toHaveBeenCalledOnce()
    expect(screen.queryByTestId('usage-guest')).not.toBeInTheDocument()
  })
})
