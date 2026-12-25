/** Usage et coûts (story 13.1) : libellés du board, filtres, tri, pagination, état des répliques. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as costsAPI from '../../api/costs'
import * as usageAPI from '../../api/llmUsage'
import type { LLMUsageRecord, LLMUsageStatistics } from '../../api/llmUsage'
import { consumePendingValidationFocus } from '../../utils/pendingValidationFocus'
import { USAGE_EMPTY_TEXT } from './UsageDashboard'
import { renderUsage, setUsageRole } from './usageTestUtils'

vi.mock('../../api/llmUsage', () => ({ getUsageStatistics: vi.fn(), getUsageHistory: vi.fn() }))
vi.mock('../../api/costs', () => ({ getBudget: vi.fn(), getUsage: vi.fn() }))

const STATISTICS: LLMUsageStatistics = {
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
}

function record(extra: Partial<LLMUsageRecord> = {}): LLMUsageRecord {
  return {
    request_id: 'r',
    timestamp: '2026-12-10T12:00:00Z',
    model_name: 'modele-a',
    prompt_tokens: 1,
    completion_tokens: 1,
    total_tokens: 14_812,
    estimated_cost: 0.12,
    duration_ms: 58_300,
    success: true,
    endpoint: 'unknown',
    k_variants: 1,
    action: 'continuation',
    action_label: 'Suite',
    account_label: 'camille',
    outcome: 'success',
    reply: null,
    ...extra,
  }
}

const NO_REPLY = { dialogue_id: null, node_id: null, scene_title: null, node_title: null }

/** Espaces insécables d'`Intl` ramenées à des espaces ordinaires. */
const text = (element: HTMLElement) => (element.textContent ?? '').replace(/\s/g, ' ')

const lastHistoryCall = () => vi.mocked(usageAPI.getUsageHistory).mock.calls.at(-1)!

beforeEach(() => {
  vi.clearAllMocks()
  consumePendingValidationFocus()
  setUsageRole('writer')
  vi.mocked(costsAPI.getBudget).mockResolvedValue({ quota: 50, amount: 18.4, percentage: 36.8, remaining: 31.6 })
  vi.mocked(costsAPI.getUsage).mockResolvedValue({ daily_costs: [], total: 0, percentage: 0 })
  vi.mocked(usageAPI.getUsageStatistics).mockResolvedValue(STATISTICS)
  vi.mocked(usageAPI.getUsageHistory).mockImplementation(async (_filters, { page, pageSize }) => ({
    records: [record()],
    total: 470,
    page,
    page_size: pageSize,
    total_pages: 10,
  }))
})

describe('Usage et coûts', () => {
  it('budget et chiffres de la période, dans l’ordre et avec les libellés du board', async () => {
    renderUsage()
    const figures = await screen.findByRole('region', { name: 'Appels de la période' })
    const cells = Array.from(figures.querySelectorAll('dl > div')).map((div) =>
      Array.from(div.children).map((child) => text(child as HTMLElement)),
    )
    expect(cells).toEqual([
      ['DURÉE MÉDIANE', '13,8 s', 'appels réussis'],
      ['95 % DES APPELS SOUS', '33,1 s', 'appels réussis'],
      ['APPELS', '470', '452 réussis'],
      ['ÉCHECS', '9', '1,9 % des appels'],
      ['INTERROMPUS', '9', "par l'auteur"],
      ['COÛT', '21,82 $', '6 412 380 tokens'],
    ])
    expect(text(screen.getByRole('region', { name: 'Budget du mois' }))).toBe(
      'BUDGET DU MOIS · VOTRE COMPTE18,40 $ dépensés sur 50,00 $37 %31,60 $ restantsDANS LES LIMITES',
    )
  })

  it('durées par action et par modèle : « — » sous vingt réussis', async () => {
    renderUsage()
    const byAction = await screen.findByRole('table', { name: "DURÉE PAR TYPE D'ACTION" })
    const rows = within(byAction).getAllByRole('row').slice(1)
    expect(rows.map((row) => within(row).getAllByRole('cell').map(text))).toEqual([
      ['Suite', '458', '14,2 s', '31,8 s'],
      ['Régénération', '12', '14,9 s', '—'],
    ])
    expect(within(screen.getByRole('table', { name: 'DURÉE PAR MODÈLE' })).getByText('modele-a')).toBeInTheDocument()
  })

  it('tri par durée depuis la page 2 : retour à la page 1, puis sens inverse', async () => {
    const user = userEvent.setup()
    renderUsage()
    await user.click(await screen.findByRole('button', { name: 'Suivant' }))
    await waitFor(() => expect(lastHistoryCall()[1]).toMatchObject({ sort: 'date_desc', page: 2 }))

    await user.click(screen.getByRole('button', { name: 'DURÉE' }))
    await waitFor(() => expect(lastHistoryCall()[1]).toMatchObject({ sort: 'duration_desc', page: 1 }))
    expect(screen.getByRole('columnheader', { name: 'DURÉE' })).toHaveAttribute('aria-sort', 'descending')
    expect(screen.getByRole('columnheader', { name: 'DATE' })).toHaveAttribute('aria-sort', 'none')

    await user.click(screen.getByRole('button', { name: 'DURÉE' }))
    await waitFor(() => expect(lastHistoryCall()[1]).toMatchObject({ sort: 'duration_asc', page: 1 }))
  })

  it('un filtre changé depuis la page 2 : page 1, mêmes filtres pour les chiffres et l’historique', async () => {
    const user = userEvent.setup()
    renderUsage()
    await user.click(await screen.findByRole('button', { name: 'Suivant' }))
    await user.selectOptions(screen.getByLabelText('COMPTE'), 'Autre')
    await user.selectOptions(screen.getByLabelText('MODÈLE'), 'modele-b')
    fireEvent.change(screen.getByLabelText('DU'), { target: { value: '2026-12-01' } })

    const filters = expect.objectContaining({ account: '__unknown__', model: 'modele-b', startDate: '2026-12-01' })
    await waitFor(() => expect(usageAPI.getUsageStatistics).toHaveBeenLastCalledWith(filters))
    expect(lastHistoryCall()).toEqual([filters, expect.objectContaining({ page: 1 })])
    expect(costsAPI.getBudget).toHaveBeenCalledOnce()
  })

  it('aucun appel : écran vide dit, filtres et budget gardés', async () => {
    vi.mocked(usageAPI.getUsageStatistics).mockResolvedValue({ ...STATISTICS, calls_count: 0 })
    renderUsage()
    expect(await screen.findByText(USAGE_EMPTY_TEXT)).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByLabelText('COMPTE')).toBeInTheDocument()
    expect(await screen.findByRole('region', { name: 'Budget du mois' })).toBeInTheDocument()
  })

  it('réplique : lien si elle existe, sinon la raison, sans lien', async () => {
    vi.mocked(usageAPI.getUsageHistory).mockResolvedValue({
      records: [
        record({
          reply: {
            state: 'present',
            dialogue_id: 'lac',
            node_id: 'n1',
            scene_title: 'Le passeur',
            node_title: 'Le prix',
          },
        }),
        record({ reply: { state: 'missing', ...NO_REPLY } }),
        record({
          reply: { state: 'forbidden', ...NO_REPLY, scene_title: 'La halle', node_title: 'Ouverture' },
          outcome: 'interrupted',
        }),
        record({ reply: { state: 'forbidden', ...NO_REPLY, scene_title: 'La halle' } }),
        record({ outcome: 'failure', error_message: 'délai dépassé' }),
      ],
      total: 5,
      page: 1,
      page_size: 50,
      total_pages: 1,
    })
    renderUsage()
    const table = await screen.findByRole('table', { name: 'Historique des appels' })
    const rows = within(table).getAllByRole('row').slice(1)
    const column = (index: number) => rows.map((row) => text(within(row).getAllByRole('cell')[index]))
    expect(column(4)).toEqual([
      'Le passeur · Le prix ›',
      'Réplique absente de la scène',
      'La halle · Ouverture (non partagée)',
      'La halle (non partagée)',
      '—',
    ])
    expect(column(8)).toEqual(['●RÉUSSI', '●RÉUSSI', '■INTERROMPU', '●RÉUSSI', '▲ÉCHEC'])
    expect(text(screen.getByTestId('usage-history-count'))).toBe('PAGE 1 SUR 1 · 5 APPELS')
    expect(screen.queryByRole('button', { name: 'Suivant' })).not.toBeInTheDocument()

    expect(within(table).getAllByRole('link')).toHaveLength(1)
    await userEvent.click(within(table).getByRole('link'))
    expect(screen.getByTestId('location')).toHaveTextContent('/scene?scene=lac&vue=graphe')
    expect(consumePendingValidationFocus()).toBe('n1')
  })

  it('un autre compte ne voit rien du précédent, même gardé en cache', async () => {
    const client = new QueryClient()
    vi.mocked(usageAPI.getUsageHistory).mockResolvedValue({
      records: [
        record({
          reply: { state: 'present', dialogue_id: 'lac', node_id: 'n1', scene_title: 'Titre réservé', node_title: 'Prix' },
        }),
      ],
      total: 1,
      page: 1,
      page_size: 50,
      total_pages: 1,
    })
    renderUsage(client)
    expect(await screen.findByText(/Titre réservé/)).toBeInTheDocument()
    expect(screen.getByText(/18,40/)).toBeInTheDocument()

    const never = new Promise<never>(() => {})
    vi.mocked(costsAPI.getBudget).mockReturnValue(never)
    vi.mocked(costsAPI.getUsage).mockReturnValue(never)
    vi.mocked(usageAPI.getUsageStatistics).mockReturnValue(never)
    vi.mocked(usageAPI.getUsageHistory).mockReturnValue(never)
    act(() => setUsageRole('writer', '2'))
    expect(screen.getByText('Chargement…')).toBeInTheDocument()
    expect(screen.queryByText(/Titre réservé/)).toBeNull()
    expect(screen.queryByText(/18,40/)).toBeNull()
  })

  it('une lecture refusée se dit, sans masquer les autres', async () => {
    vi.mocked(usageAPI.getUsageStatistics).mockRejectedValue(new Error('panne'))
    renderUsage()
    expect(await screen.findByRole('alert')).toHaveTextContent('Erreur : panne')
    expect(await screen.findByRole('region', { name: 'Budget du mois' })).toBeInTheDocument()
  })
})
