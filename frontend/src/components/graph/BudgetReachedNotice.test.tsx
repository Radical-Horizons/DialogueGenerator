/**
 * Story 20.10 : budget mensuel atteint, dit en place dans l'emplacement à écrire (repris du
 * panneau de génération retiré en 20.11 lot D) : ligne mono, plafond, date de reprise et lien vers
 * Réglages › Modèles et budget (`/reglages?section=modeles`, story 20.27).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { BudgetReachedNotice } from './BudgetReachedNotice'
import { isBudgetReached, nextBudgetResetMonth } from '../../utils/budgetReached'
import { useAuthStore } from '../../store/authStore'
import { mockViewportWidth } from '../../test/mockViewportWidth'

const budget = (percentage: number, quota = 20) => ({
  quota,
  amount: (quota * percentage) / 100,
  percentage,
  remaining: Math.max(0, quota - (quota * percentage) / 100),
})

const normalize = (text: string | null) => (text ?? '').replace(/[\u00a0\u202f]/g, ' ')

function SettingsProbe() {
  const location = useLocation()
  return <div data-testid="settings-location">{`${location.pathname}${location.search}`}</div>
}

function signIn(role: 'admin' | 'writer') {
  useAuthStore.setState({ user: { id: '1', username: 'marc', role, is_active: true } })
}

beforeEach(() => signIn('admin'))
afterEach(cleanup)

describe('BudgetReachedNotice', () => {
  it('téléphone (20.18 lot A) : le lien des réglages a 44 px de haut ; à la souris, lien en ligne', () => {
    const viewport = mockViewportWidth(375)
    try {
      render(
        <MemoryRouter>
          <BudgetReachedNotice quota={20} />
        </MemoryRouter>,
      )
      expect(screen.getByRole('link', { name: 'réglages du budget' })).toHaveStyle({ minHeight: '44px' })
      cleanup()
      viewport.setWidth(1300)
      render(
        <MemoryRouter>
          <BudgetReachedNotice quota={20} />
        </MemoryRouter>,
      )
      expect(screen.getByRole('link', { name: 'réglages du budget' }).style.minHeight).toBe('')
    } finally {
      viewport.restore()
    }
  })

  it('ligne mono, plafond, date de reprise, lien vers les réglages du budget qui y mène', async () => {
    render(
      <MemoryRouter initialEntries={['/scene?scene=s1&vue=graphe']}>
        <Routes>
          <Route path="/scene" element={<BudgetReachedNotice quota={20} />} />
          <Route path="/reglages" element={<SettingsProbe />} />
        </Routes>
      </MemoryRouter>,
    )
    const notice = screen.getByTestId('budget-reached')
    expect(within(notice).getByRole('status')).toHaveTextContent('BUDGET MENSUEL ATTEINT · 100 %')
    expect(normalize(notice.textContent)).toContain(
      `Plafond de 20,00 $ consommé : aucun appel avant le 1er ${nextBudgetResetMonth(new Date())}. Le changer dans les réglages du budget.`,
    )
    const link = screen.getByRole('link', { name: 'réglages du budget' })
    expect(link).toHaveAttribute('href', '/reglages?section=modeles')
    fireEvent.click(link)
    expect(await screen.findByTestId('settings-location')).toHaveTextContent('/reglages?section=modeles')
  })

  it('auteur : renvoyé à l’administrateur, sans lien vers un champ qu’il n’a pas', () => {
    signIn('writer')
    render(
      <MemoryRouter>
        <BudgetReachedNotice quota={20} now={new Date(2026, 11, 11)} />
      </MemoryRouter>,
    )
    expect(normalize(screen.getByTestId('budget-reached').textContent)).toContain(
      'aucun appel avant le 1er janvier. Seul l’administrateur peut le changer.',
    )
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('date de reprise : premier jour du mois suivant, heure locale (décembre → janvier)', () => {
    expect(nextBudgetResetMonth(new Date(2026, 11, 11))).toBe('janvier')
    expect(nextBudgetResetMonth(new Date(2026, 10, 30, 23, 59))).toBe('décembre')
    render(
      <MemoryRouter>
        <BudgetReachedNotice quota={20} now={new Date(2026, 11, 11)} />
      </MemoryRouter>,
    )
    expect(normalize(screen.getByTestId('budget-reached').textContent)).toContain(
      'Plafond de 20,00 $ consommé : aucun appel avant le 1er janvier.',
    )
  })

  it('un plafond positif consommé seulement', () => {
    expect(isBudgetReached(budget(100))).toBe(true)
    expect(isBudgetReached(budget(99.9))).toBe(false)
    expect(isBudgetReached(budget(100, 0))).toBe(false)
    expect(isBudgetReached(null)).toBe(false)
  })
})
