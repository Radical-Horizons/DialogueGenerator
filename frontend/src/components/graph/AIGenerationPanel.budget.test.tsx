/**
 * Story 20.10 : budget mensuel atteint. Le panneau le dit en place dès l'ouverture ou sur un 429
 * `QUOTA_EXCEEDED`, avec plafond, date de reprise et lien vers les réglages du budget
 * (`/reglages?section=modeles`, story 20.27) ; « Générer » s'éteint, la fenêtre « Budget dépassé »
 * n'existe plus.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { useGraphStore } from '../../store/graphStore'
import type { SaveGraphResponse } from '../../types/graph'
import { toastManager } from '../shared/Toast'
import { toTextCardsWorkingLayout } from '../../utils/syncDocLayout'

vi.mock('../../api/costs', () => ({ getBudget: vi.fn() }))
vi.mock('../../api/graph', () => ({ generateNode: vi.fn(), detectContextDropping: vi.fn() }))
vi.mock('../../api/config', () => ({
  listLLMModels: vi.fn().mockResolvedValue({ models: [], total: 0 }),
  getLLMModels: vi.fn().mockResolvedValue({ models: [], total: 0 }),
}))
vi.mock('./CostEstimationBadge', () => ({ CostEstimationBadge: () => null }))

import { AIGenerationPanel } from './AIGenerationPanel'
import { BudgetReachedNotice } from './BudgetReachedNotice'
import { isBudgetReached, nextBudgetResetMonth } from '../../utils/budgetReached'
import { getBudget } from '../../api/costs'
import * as graphAPI from '../../api/graph'

const budget = (percentage: number, quota = 20) => ({
  quota,
  amount: (quota * percentage) / 100,
  percentage,
  remaining: Math.max(0, quota - (quota * percentage) / 100),
})

function open() {
  useGraphStore.setState({
    nodes: [
      {
        id: 'START',
        type: 'dialogueNode',
        position: { x: 0, y: 0 },
        data: { id: 'START', speaker: 'PNJ', line: 'Bonjour.', choices: [{ choiceId: 'c0', text: 'Saluer' }] },
      },
    ],
    edges: [],
  })
  render(
    <MemoryRouter initialEntries={['/scene?scene=s1&vue=graphe']}>
      <Routes>
        <Route
          path="/scene"
          element={<AIGenerationPanel parentNodeId="START" initialChoiceIndex={0} onClose={() => {}} />}
        />
        <Route path="/reglages" element={<SettingsProbe />} />
      </Routes>
    </MemoryRouter>,
  )
}

function SettingsProbe() {
  const location = useLocation()
  return <div data-testid="settings-location">{`${location.pathname}${location.search}`}</div>
}

const submit = () => screen.getByTestId('ai-generation-submit')
const normalize = (text: string | null) => (text ?? '').replace(/[\u00a0\u202f]/g, ' ')

describe('AIGenerationPanel — budget atteint (story 20.10)', () => {
  beforeEach(() => {
    vi.mocked(getBudget).mockReset()
    vi.mocked(graphAPI.generateNode).mockReset()
    toastManager.clear()
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({ layout: toTextCardsWorkingLayout({ nodes: {}, nodesLR: {} }), canEditDocument: true })
  })

  afterEach(() => {
    toastManager.clear()
  })

  it('100 % à l’ouverture : ligne mono, plafond, date, lien vers Réglages › Modèles et budget ; Générer éteint', async () => {
    vi.mocked(getBudget).mockResolvedValue(budget(100))
    open()

    const notice = await screen.findByTestId('budget-reached')
    expect(within(notice).getByRole('status')).toHaveTextContent('BUDGET MENSUEL ATTEINT · 100 %')
    expect(normalize(notice.textContent)).toContain(
      `Plafond de 20,00 $ consommé : aucun appel avant le 1er ${nextBudgetResetMonth(new Date())}. Le changer dans les réglages du budget.`,
    )
    expect(submit()).toBeDisabled()
    expect(screen.queryByText('Budget dépassé')).toBeNull()

    expect(screen.getByRole('link', { name: 'réglages du budget' })).toHaveAttribute('href', '/reglages?section=modeles')
    fireEvent.click(screen.getByRole('link', { name: 'réglages du budget' }))
    expect(await screen.findByTestId('settings-location')).toHaveTextContent('/reglages?section=modeles')
  })

  it('« réglages du budget » : la scène est enregistrée avant de partir', async () => {
    vi.mocked(getBudget).mockResolvedValue(budget(100))
    open()
    await screen.findByTestId('budget-reached')
    let finishSave: () => void = () => {}
    const saveDialogue = vi.fn(
      () => new Promise<SaveGraphResponse>((resolve) => { finishSave = () => resolve({} as SaveGraphResponse) }),
    )
    act(() => {
      useGraphStore.setState({ hasUnsavedChanges: true, documentId: 's1.json', clientSeq: 3, saveDialogue })
    })

    fireEvent.click(screen.getByRole('link', { name: 'réglages du budget' }))
    await waitFor(() => expect(saveDialogue).toHaveBeenCalledTimes(1))
    expect(screen.queryByTestId('settings-location')).toBeNull()
    await act(async () => {
      useGraphStore.setState({ hasUnsavedChanges: false })
      finishSave()
    })
    expect(await screen.findByTestId('settings-location')).toHaveTextContent('/reglages?section=modeles')
  })

  it.each([
    ['95 %', budget(95)],
    ['quota nul', budget(100, 0)],
  ])('%s : pas de bloc, Générer reste actif', async (_label, value) => {
    vi.mocked(getBudget).mockResolvedValue(value)
    open()
    await waitFor(() => expect(getBudget).toHaveBeenCalled())
    await Promise.resolve()
    expect(screen.queryByTestId('budget-reached')).toBeNull()
    expect(submit()).toBeEnabled()
  })

  it('429 QUOTA_EXCEEDED, budget relu à 100 % : bloc budget, pas de toast', async () => {
    vi.mocked(getBudget)
      .mockResolvedValueOnce(budget(50))
      .mockResolvedValueOnce(budget(50))
      .mockResolvedValue(budget(100))
    vi.mocked(graphAPI.generateNode).mockRejectedValue({
      response: { status: 429, data: { error: { code: 'QUOTA_EXCEEDED', message: 'Monthly quota reached' } } },
    })
    const show = vi.spyOn(toastManager, 'show')
    open()
    await waitFor(() => expect(getBudget).toHaveBeenCalledTimes(1))
    expect(submit()).toBeEnabled()

    fireEvent.click(submit())

    expect(await screen.findByTestId('budget-reached')).toHaveTextContent('BUDGET MENSUEL ATTEINT · 100 %')
    expect(submit()).toBeDisabled()
    expect(show.mock.calls.filter(([, type]) => type === 'error')).toEqual([])
    show.mockRestore()
  })

  it('429 QUOTA_EXCEEDED, budget relu à 60 % (dépensé + estimation ≥ plafond) : message du serveur, pas de bloc', async () => {
    vi.mocked(getBudget).mockResolvedValue(budget(60))
    vi.mocked(graphAPI.generateNode).mockRejectedValue({
      response: { status: 429, data: { error: { code: 'QUOTA_EXCEEDED', message: 'Cet appel dépasserait le plafond mensuel' } } },
    })
    const show = vi.spyOn(toastManager, 'show')
    open()
    await waitFor(() => expect(getBudget).toHaveBeenCalledTimes(1))

    fireEvent.click(submit())

    await waitFor(() =>
      expect(show.mock.calls.filter(([, type]) => type === 'error').map(([message]) => message)).toEqual([
        'Cet appel dépasserait le plafond mensuel',
      ]),
    )
    expect(screen.queryByTestId('budget-reached')).toBeNull()
    expect(submit()).toBeEnabled()
    show.mockRestore()
  })

  it('plafond relevé dans les Réglages : le panneau rouvert relit le budget, le bloc disparaît', async () => {
    vi.mocked(getBudget).mockResolvedValue(budget(100))
    open()
    await screen.findByTestId('budget-reached')
    expect(submit()).toBeDisabled()
    cleanup()

    // Témoin : rouvert sans changement, le panneau relit le budget et rebloque.
    open()
    await waitFor(() => expect(getBudget).toHaveBeenCalledTimes(2))
    expect(await screen.findByTestId('budget-reached')).toBeInTheDocument()
    cleanup()

    vi.mocked(getBudget).mockResolvedValue(budget(50))
    open()
    await waitFor(() => expect(getBudget).toHaveBeenCalledTimes(3))
    await act(async () => {
      await vi.mocked(getBudget).mock.results[2].value
    })
    expect(screen.queryByTestId('budget-reached')).toBeNull()
    expect(submit()).toBeEnabled()
  })

  it('100 % atteint entre l’ouverture et le clic : le bloc remplace la fenêtre, rien n’est appelé', async () => {
    vi.mocked(getBudget).mockResolvedValueOnce(budget(80)).mockResolvedValue(budget(100))
    open()
    await waitFor(() => expect(getBudget).toHaveBeenCalledTimes(1))

    fireEvent.click(submit())

    await screen.findByTestId('budget-reached')
    expect(graphAPI.generateNode).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('BudgetReachedNotice', () => {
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
