/**
 * Recherche dans le GDD du tiroir Contexte (story 15.4) : états du board `Contexte` et lignes des
 * fiches sous une recherche.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { createRef } from 'react'
import * as contextAPI from '../../../api/context'
import { previewPrompt } from '../../../api/graph'
import { useAuthStore } from '../../../store/authStore'
import { useGraphStore } from '../../../store/graphStore'
import { useSceneSearchStore } from '../../../store/sceneSearchStore'
import type { PromptPreviewResponse } from '../../../types/graph'
import type { SceneGddSearch, SelectedElement } from '../../../types/sceneSearch'
import type { SceneSheet } from '../../../utils/sceneSheet'
import { SceneContextDrawer } from './SceneContextDrawer'

vi.mock('../../../api/graph', () => ({ estimateCost: vi.fn(), previewPrompt: vi.fn() }))
vi.mock('../../../api/config', () => ({ listLLMModels: vi.fn().mockResolvedValue({ models: [] }) }))
vi.mock('../../../api/context', () => ({
  getSuggestions: vi.fn(),
  selectContext: vi.fn(),
  estimateSelectContext: vi.fn(),
  cancelSelectContext: vi.fn(),
}))

const element = (patch: Partial<SelectedElement>): SelectedElement => ({
  id: 'x',
  mode: 'excerpt',
  section_filters: null,
  justification: { reason: 'deduction', proof: null },
  sections: [],
  sections_chosen: false,
  ...patch,
})

const SEARCH: SceneGddSearch = {
  elements: {
    characters: {
      Grish: element({
        id: 'grish',
        justification: { reason: 'hint_explicit' },
        sections: [
          { path: 'r', title: 'Résumé', added: false },
          { path: 'c', title: 'Contexte', added: true },
        ],
        sections_chosen: true,
      }),
      Ama: element({ id: 'ama', justification: { reason: 'hint_explicit' } }),
    },
    species: {
      Moribandons: element({
        id: 'mori',
        justification: { reason: 'mentioned_explicitly', proof: 'Le Moribandon propose de réparer ce qui souffre' },
        sections: [
          { path: 'r', title: 'Résumé', added: false },
          { path: 'v', title: 'Valeurs', added: true },
        ],
        sections_chosen: true,
      }),
    },
    flags: { Flag_grish: element({ id: 'flag', mode: 'full' }) },
  },
  searchedAt: new Date().toISOString(),
  costEur: 0.012,
  start: { npcs: [], pc: null, place: null, tones: [], brief: 'x' },
}

const SHEET: SceneSheet = {
  npcs: [{ name: 'Grish', entryId: 'grish' }],
  pc: { name: 'Uresaïr', entryId: 'uresair' },
  place: null,
  linkedEntries: [{ category: 'characters', name: 'Ama', mode: 'full', entryId: 'ama' }],
  brief: 'Grish propose de réparer.',
}

const PREVIEW: PromptPreviewResponse = {
  sections: [
    {
      key: 'linked',
      label: 'FICHES LIÉES',
      tokens: 6030,
      items: [
        { name: 'Grish', tokens: 908, role: 'PNJ', category: 'characters', mode: 'excerpt' },
        { name: 'Ama', tokens: 800, role: 'LIÉE', category: 'characters', mode: 'excerpt' },
        { name: 'Moribandons', tokens: 4587, role: 'LIÉE', category: 'species', mode: 'excerpt', chosen: true, fiche_id: 'mori' },
        { name: 'Flag_grish', tokens: 224, role: 'LIÉE', category: 'flags', mode: 'full', chosen: true, fiche_id: 'flag' },
      ],
    },
  ],
  prompt_tokens: 8110,
  completion_tokens: 480,
  estimated_cost_eur: 0.04,
  model_id: 'gpt-6.2-sol',
  max_context_tokens: 40000,
  context_budget_auto: true,
  reasoning_effort: null,
  raw_prompt: '',
  structured_prompt: null,
  abridged_fiches: [],
  removed_fiches: [],
}

function setScene(sheet: SceneSheet, line = 'Ah.') {
  useGraphStore.setState({
    documentId: 'forgeron.json',
    document: { title: 'Forgeron', nodes: [{ id: 'START', line }] },
    nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { id: 'START', speaker: 'Grish', line } }],
    edges: [],
    scene: sheet as never,
    selectedNodeId: null,
    canEditDocument: true,
    isLoading: false,
  })
}

const renderDrawer = () =>
  render(
    <MemoryRouter>
      <SceneContextDrawer onClose={() => undefined} returnFocusRef={createRef()} />
    </MemoryRouter>,
  )
const section = () => screen.getByRole('region', { name: 'Recherche dans le GDD' })
const rowOf = async (name: string) => (await screen.findByText(name)).closest('li') as HTMLElement

describe('SceneContextSearch (story 15.4)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(contextAPI.estimateSelectContext).mockResolvedValue({ max_cost_eur: 0.0381 })
    vi.mocked(contextAPI.cancelSelectContext).mockResolvedValue(undefined)
    vi.mocked(contextAPI.getSuggestions).mockResolvedValue({ suggestions: [] })
    vi.mocked(previewPrompt).mockResolvedValue(PREVIEW)
    useSceneSearchStore.setState({ runs: {}, failures: {}, received: {}, maxCostEur: null })
    useGraphStore.getState().resetGraph()
    useAuthStore.setState({ user: { id: 'w', username: 'a', role: 'writer', is_active: true }, isAuthenticated: true })
    setScene(SHEET)
  })

  it('repos : coût au plus arrondi au-dessus ; ouvrir le tiroir ne lance rien', async () => {
    renderDrawer()
    expect(await within(section()).findByText('AU PLUS 0,04 €')).toBeInTheDocument()
    expect(within(section()).getByRole('button', { name: 'Chercher les fiches utiles' })).toBeEnabled()
    expect(within(section()).queryByText('Effacer')).toBeNull()
    expect(contextAPI.selectContext).not.toHaveBeenCalled()
  })

  it('en cours, tiroir fermé puis rouvert : la recherche continue ; interrompre revient au repos', async () => {
    vi.mocked(contextAPI.selectContext).mockReturnValue(new Promise(() => undefined))
    const first = renderDrawer()
    fireEvent.click(screen.getByRole('button', { name: 'Chercher les fiches utiles' }))
    expect(within(section()).getByText('Recherche en cours…')).toBeInTheDocument()
    expect(screen.getByTestId('context-search-status')).toHaveTextContent('0 S · ENVIRON 20 S')
    first.unmount()

    renderDrawer()
    fireEvent.click(screen.getByRole('button', { name: 'Interrompre' }))
    expect(contextAPI.cancelSelectContext).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Chercher les fiches utiles' })).toBeInTheDocument()
  })

  it('résultat : compte, heure et coût, fiches choisies après celles de l’auteur, étiquettes sans bouton', async () => {
    setScene({ ...SHEET, gddSearch: SEARCH })
    renderDrawer()
    expect(section()).toHaveTextContent('2 fiches choisies. Celles de la scène partent en extrait')
    expect(screen.getByTestId('context-search-status').textContent).toMatch(/^\d\d:\d\d · 0,01 €$/)
    expect(await screen.findByText('CHOISIES PAR LA RECHERCHE · 2')).toBeInTheDocument()

    expect(within(await rowOf('Grish')).getByText('SECTIONS')).toBeInTheDocument()
    expect(within(await rowOf('Grish')).getByRole('button', { name: '+ Contexte' })).toBeInTheDocument()
    const ama = within(await rowOf('Ama'))
    expect(ama.getByText('EXTRAIT').tagName).toBe('SPAN')
    expect(ama.getAllByRole('button').map((button) => button.textContent)).toEqual(['retirer'])
    expect(within(await rowOf('Flag_grish')).getByText('COMPLET')).toBeInTheDocument()
    expect(within(await rowOf('Flag_grish')).queryByText('retirer')).toBeNull()
    expect(screen.getByTestId('context-drawer-budget-sentence')).toHaveTextContent('AUTO : tout passe tel quel.')
  })

  it('raison dépliée : passage cité et sections envoyées', async () => {
    setScene({ ...SHEET, gddSearch: SEARCH })
    renderDrawer()
    const row = within(await rowOf('Moribandons'))
    const why = row.getByRole('button', { name: 'Espèce · Citée dans le brief' })
    expect(why).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(why)
    expect(why).toHaveAttribute('aria-expanded', 'true')
    const panel = row.getByTestId('context-search-reason-panel')
    expect(panel).toHaveTextContent('« Le Moribandon propose de réparer ce qui souffre »')
    expect(panel).toHaveTextContent('Résumé, Valeurs')

    const flag = within(await rowOf('Flag_grish'))
    fireEvent.click(flag.getByRole('button'))
    expect(flag.getByTestId('context-search-reason-panel')).toHaveTextContent('Toute la fiche')
  })

  it('région du lieu : hors du compte des fiches choisies, extrait habituel et sections ajoutées', async () => {
    const region = element({
      id: 'cote',
      mode: 'full',
      sections: [{ path: 'h', title: 'Histoire', added: true }],
      sections_chosen: true,
    })
    vi.mocked(previewPrompt).mockResolvedValue({
      ...PREVIEW,
      sections: [
        {
          ...PREVIEW.sections[0],
          items: [
            ...PREVIEW.sections[0].items,
            { name: 'Côte des Brisants', tokens: 300, role: 'LIEU', category: 'locations', mode: 'excerpt' },
          ],
        },
      ],
    })
    setScene({
      ...SHEET,
      place: { name: 'Port-Gris', entryId: 'port' },
      gddSearch: { ...SEARCH, elements: { ...SEARCH.elements, locations: { 'Côte des Brisants': region } } },
    })
    renderDrawer()
    const row = within(await rowOf('Côte des Brisants'))
    expect(row.getByText('SECTIONS')).toBeInTheDocument()
    fireEvent.click(row.getByRole('button', { name: '+ Histoire' }))
    expect(row.getByTestId('context-search-reason-panel')).toHaveTextContent('Extrait habituel, Histoire')
    expect(section()).toHaveTextContent('2 fiches choisies.')
  })

  it('aucune fiche de plus : le tiroir le dit', () => {
    setScene({ ...SHEET, gddSearch: { ...SEARCH, elements: { characters: SEARCH.elements.characters } } })
    renderDrawer()
    expect(section()).toHaveTextContent('Aucune fiche de plus.')
  })

  it('budget serré : fiches abrégées et retirées nommées', async () => {
    vi.mocked(previewPrompt).mockResolvedValue({
      ...PREVIEW,
      abridged_fiches: ['Moribandons', 'Artisans'],
      removed_fiches: ['Flag_grish'],
    })
    setScene({ ...SHEET, gddSearch: SEARCH, contextBudget: 10000 })
    renderDrawer()
    await waitFor(() =>
      expect(screen.getByTestId('context-drawer-budget-sentence').textContent?.replace(/\s/g, ' ')).toBe(
        '10 000 : 2 fiches abrégées, Moribandons et Artisans ; 1 fiche retirée, Flag_grish.',
      ),
    )
  })

  it('échec : cause, contexte inchangé, « Réessayer » relance ; sans modèle, pas de relance', () => {
    vi.mocked(contextAPI.selectContext).mockReturnValue(new Promise(() => undefined))
    const failed = (retry: boolean) =>
      useSceneSearchStore.setState({ failures: { 'forgeron.json': { kind: 'failed', message: 'Cause.', retry } } })
    failed(false)
    const { unmount } = renderDrawer()
    expect(within(section()).getByRole('alert')).toHaveTextContent('Cause.')
    expect(screen.queryByTestId('context-search-action')).toBeNull()
    unmount()

    failed(true)
    renderDrawer()
    expect(section()).toHaveTextContent('Le contexte de la scène n’a pas changé.')
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(contextAPI.selectContext).toHaveBeenCalledTimes(1)
  })

  it('budget mensuel atteint : avis de budget', () => {
    useSceneSearchStore.setState({ failures: { 'forgeron.json': { kind: 'budget', quota: 20 } } })
    renderDrawer()
    expect(within(section()).getByTestId('budget-reached')).toBeInTheDocument()
  })

  it('ni brief ni réplique : bouton inactif, raison dite', () => {
    setScene({ ...SHEET, brief: '' }, '')
    renderDrawer()
    const button = screen.getByRole('button', { name: 'Chercher les fiches utiles' })
    expect(button).toBeDisabled()
    expect(button).toHaveAccessibleDescription('Rien à chercher : la scène n’a ni brief ni réplique.')
  })

  it('effacer : la fiche redevient celle d’avant, OPTIMISER redevient actif', () => {
    setScene({ ...SHEET, gddSearch: SEARCH })
    renderDrawer()
    const optimize = screen.getByRole('button', { name: 'OPTIMISER' })
    expect(optimize).toBeDisabled()
    expect(optimize).toHaveAccessibleDescription(/la recherche choisit déjà/)
    fireEvent.click(screen.getByRole('button', { name: 'Effacer la recherche' }))
    expect(useGraphStore.getState().scene).toEqual(SHEET)
    expect(optimize).toBeEnabled()
  })

  it('suggestions : sans les fiches déjà choisies', async () => {
    vi.mocked(contextAPI.getSuggestions).mockResolvedValue({
      suggestions: [
        { type: 'species', name: 'Moribandons', reason: 'x' },
        { type: 'species', name: 'Autre espèce', reason: 'x' },
      ],
    } as never)
    setScene({ ...SHEET, gddSearch: SEARCH })
    renderDrawer()
    await waitFor(() => expect(contextAPI.getSuggestions).toHaveBeenCalled())
    const tools = screen.getByTestId('context-drawer-tools')
    expect(await within(tools).findByText(/Autre espèce/)).toBeInTheDocument()
    expect(within(tools).queryByText(/Moribandons/)).toBeNull()
  })

  it('lecture seule : ni recherche ni effacement', () => {
    useGraphStore.setState({ canEditDocument: false })
    renderDrawer()
    expect(screen.queryByTestId('context-search')).toBeNull()
    expect(contextAPI.estimateSelectContext).not.toHaveBeenCalled()
  })
})
