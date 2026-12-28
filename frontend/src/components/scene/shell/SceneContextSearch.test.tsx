/**
 * Recherche dans le GDD du tiroir Contexte (stories 15.4 et 15.5) : états du board `Contexte`,
 * lignes des fiches sous une recherche, choix de l'auteur (COMPLET, garder, écarter) ; recherche à
 * refaire, fiches introuvables et sections disparues (story 15.6).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { createRef } from 'react'
import * as contextAPI from '../../../api/context'
import { previewPrompt } from '../../../api/graph'
import { useAuthStore } from '../../../store/authStore'
import { useContextConfigStore } from '../../../store/contextConfigStore'
import { useGraphStore } from '../../../store/graphStore'
import { useSceneFicheStatusStore } from '../../../store/sceneFicheStatusStore'
import { useSceneSearchStore } from '../../../store/sceneSearchStore'
import { expectInactive } from '../../../testFixtures/inactiveAction'
import type { PromptPreviewResponse } from '../../../types/graph'
import type { SceneGddSearch, SelectedElement } from '../../../types/sceneSearch'
import { addMentionedEntry, type SceneSheet } from '../../../utils/sceneSheet'
import { SCENE_ESTIMATE_DEBOUNCE_MS } from '../../../hooks/useSceneReplyEstimate'
import { SceneContextDrawer } from './SceneContextDrawer'

vi.mock('../../../api/graph', () => ({ estimateCost: vi.fn(), previewPrompt: vi.fn() }))
vi.mock('../../../api/config', () => ({ listLLMModels: vi.fn().mockResolvedValue({ models: [] }) }))
vi.mock('../../../api/context', () => ({
  getSuggestions: vi.fn(),
  selectContext: vi.fn(),
  estimateSelectContext: vi.fn(),
  cancelSelectContext: vi.fn(),
  chosenFichesStatus: vi.fn(),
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
  start: {
    npcs: [{ name: 'Grish', entryId: 'grish' }],
    pc: { name: 'Uresaïr', entryId: 'uresair' },
    place: null,
    tones: [],
    brief: 'Grish propose de réparer.',
  },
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
    vi.mocked(contextAPI.chosenFichesStatus).mockResolvedValue({ missing: {}, sections_gone: {} })
    useSceneFicheStatusStore.setState({ statuses: {} })
    useContextConfigStore.setState({ loadDefaultConfig: vi.fn().mockResolvedValue(undefined) })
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
    expect(screen.getByTestId('context-search-status')).toHaveTextContent('0 S · ENVIRON 10 S')
    first.unmount()

    renderDrawer()
    fireEvent.click(screen.getByRole('button', { name: 'Interrompre' }))
    expect(contextAPI.cancelSelectContext).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Chercher les fiches utiles' })).toBeInTheDocument()
  })

  it('résultat : compte, heure et coût, fiches choisies après celles de l’auteur, modes', async () => {
    setScene({ ...SHEET, gddSearch: SEARCH })
    renderDrawer()
    expect(section()).toHaveTextContent('2 fiches choisies. Celles de la scène partent en extrait')
    expect(screen.getByTestId('context-search-status').textContent).toMatch(/^\d\d:\d\d · 0,01 €$/)
    expect(await screen.findByText('CHOISIES PAR LA RECHERCHE · 2')).toBeInTheDocument()

    expect(within(await rowOf('Grish')).getByText('SECTIONS')).toBeInTheDocument()
    expect(within(await rowOf('Grish')).getByRole('button', { name: '+ Contexte' })).toBeInTheDocument()
    const ama = within(await rowOf('Ama'))
    expect(ama.getAllByRole('button').map((button) => button.textContent)).toEqual(['EXTRAIT', 'retirer'])
    expect(within(await rowOf('Flag_grish')).getByText('COMPLET').tagName).toBe('SPAN')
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
    fireEvent.click(flag.getByRole('button', { name: 'Flag · Déduit de la scène' }))
    expect(flag.getByTestId('context-search-reason-panel')).toHaveTextContent('Toute la fiche')
  })

  it('passages choisis : ligne PASSAGES, texte envoyé sous sa section, retour depuis COMPLET ; disparus, la ligne le dit', async () => {
    const mori = SEARCH.elements.species.Moribandons
    const elements = {
      ...SEARCH.elements,
      species: {
        Moribandons: {
          ...mori,
          justification: { ...mori.justification, proof: 'Grish' },
          section_filters: { include: ['Nom', 'r', 'v'], passages: { v: ['**Rien** ne se jette.', 'Tout se répare.'] } },
        },
      },
    }
    vi.mocked(contextAPI.chosenFichesStatus).mockResolvedValue({ missing: {}, sections_gone: {} })
    setScene({ ...SHEET, gddSearch: { ...SEARCH, elements } })
    const { unmount } = renderDrawer()
    const row = within(await rowOf('Moribandons'))
    fireEvent.click(row.getByRole('button', { name: 'Espèce · Citée dans le brief' }))
    const sent = row.getByRole('region', { name: 'Passages envoyés : Espèce · Citée dans le brief' })
    expect(sent.textContent).toBe('ValeursRien ne se jette.Tout se répare.')
    expect(row.getByTestId('context-search-reason-panel')).toHaveTextContent('SECTIONS ENVOYÉESRésumé')
    expect(row.queryByText('PASSAGE CITÉ')).toBeNull()

    const mode = row.getByRole('button', { name: 'Moribandons : passer en complet' })
    expect(mode).toHaveTextContent('PASSAGES')
    fireEvent.click(mode)
    expect(row.getByTestId('context-search-reason-panel')).toHaveTextContent('Toute la fiche')
    expect(row.queryByRole('region')).toBeNull()
    fireEvent.click(row.getByRole('button', { name: 'Moribandons : revenir aux passages' }))
    unmount()

    vi.mocked(contextAPI.chosenFichesStatus).mockResolvedValue({ missing: {}, sections_gone: { species: ['mori'] } })
    renderDrawer()
    expect(await screen.findByText('Les passages choisis n’existent plus : extrait habituel envoyé.')).toBeInTheDocument()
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
      gddSearch: {
        ...SEARCH,
        elements: { ...SEARCH.elements, locations: { 'Côte des Brisants': region } },
        start: { ...SEARCH.start, place: { name: 'Port-Gris', entryId: 'port' } },
      },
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
      max_context_tokens: 10000,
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
    const NOTHING = 'Rien à chercher : la scène n’a ni brief ni réplique.'
    setScene({ ...SHEET, brief: '' }, '')
    renderDrawer()
    const button = screen.getByRole('button', { name: 'Chercher les fiches utiles' })
    expectInactive(button, NOTHING)

    // Après un échec, la même raison sur « Réessayer ».
    act(() => useSceneSearchStore.setState({ failures: { 'forgeron.json': { kind: 'failed', message: 'Cause.', retry: true } } }))
    expectInactive(screen.getByRole('button', { name: 'Réessayer' }), NOTHING)
    expect(contextAPI.selectContext).not.toHaveBeenCalled()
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

  describe('choix de l’auteur (story 15.5)', () => {
    const scene = () => useGraphStore.getState().scene as SceneSheet
    const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

    it('COMPLET : PNJ et fiche choisie basculent et reviennent, sans appel au modèle ; la raison reste', async () => {
      setScene({ ...SHEET, gddSearch: SEARCH })
      renderDrawer()
      await rowOf('Grish')
      const button = screen.getByRole('button', { name: 'Grish : passer en complet' })
      expect(button).toHaveAttribute('title', 'Envoyer la fiche entière')
      fireEvent.click(button)
      click('Moribandons : passer en complet')

      expect(scene().gddFull).toEqual(['grish', 'mori'])
      const grish = within(await rowOf('Grish'))
      expect(grish.getByRole('button')).toHaveTextContent('COMPLET')
      expect(grish.getByRole('button')).toHaveAttribute('title', 'Revenir aux sections de la recherche')
      const mori = within(await rowOf('Moribandons'))
      fireEvent.click(mori.getByRole('button', { name: 'Espèce · Citée dans le brief' }))
      expect(mori.getByTestId('context-search-reason-panel')).toHaveTextContent('Toute la fiche')
      await waitFor(() =>
        expect(vi.mocked(previewPrompt).mock.lastCall?.[0].context_selections?.gdd_search).toMatchObject({
          full_ids: ['grish', 'mori'],
        }),
      )

      click('Grish : revenir aux sections')
      click('Moribandons : revenir aux sections')
      expect(scene()).not.toHaveProperty('gddFull')
      expect(contextAPI.selectContext).not.toHaveBeenCalled()
    })

    it('fiche liée depuis la recherche : son bouton change son mode, pas le COMPLET des fiches cherchées', async () => {
      const added = { category: 'items', name: 'Marteau', mode: 'full' as const, entryId: 'marteau' }
      vi.mocked(previewPrompt).mockResolvedValue({
        ...PREVIEW,
        sections: [{ ...PREVIEW.sections[0], items: [
          { name: 'Marteau', tokens: 10, role: 'LIÉE', category: 'items', mode: 'full', fiche_id: 'marteau' },
        ] }],
      })
      setScene({ ...SHEET, linkedEntries: [added], gddSearch: SEARCH, gddFull: ['marteau'] })
      renderDrawer()
      await rowOf('Marteau')
      click('Marteau : passer en extrait')
      expect(scene().linkedEntries[0].mode).toBe('excerpt')
      expect(scene()).not.toHaveProperty('gddFull')
    })

    it('fiche liée en COMPLET, aperçu sans id : l’id de la fiche de scène suffit', async () => {
      const added = { category: 'items', name: 'Marteau', mode: 'full' as const, entryId: 'marteau' }
      vi.mocked(previewPrompt).mockResolvedValue({
        ...PREVIEW,
        sections: [{ ...PREVIEW.sections[0], items: [
          { name: 'Marteau', tokens: 10, role: 'LIÉE', category: 'items', mode: 'full' },
        ] }],
      })
      setScene({ ...SHEET, linkedEntries: [added], gddSearch: SEARCH, gddFull: ['marteau'] })
      renderDrawer()
      await rowOf('Marteau')
      click('Marteau : passer en extrait')
      expect(scene()).not.toHaveProperty('gddFull')
    })

    it('PNJ changé depuis la recherche : part entier, étiquette sans bouton', async () => {
      setScene({ ...SHEET, npcs: [{ name: 'Voknir', entryId: 'vok' }], gddSearch: SEARCH })
      vi.mocked(previewPrompt).mockResolvedValue({
        ...PREVIEW,
        sections: [{ ...PREVIEW.sections[0], items: [
          { name: 'Voknir', tokens: 10, role: 'PNJ', category: 'characters', mode: 'full', fiche_id: 'vok' },
        ] }],
      })
      renderDrawer()
      const row = within(await rowOf('Voknir'))
      expect(row.getByText('COMPLET').tagName).toBe('SPAN')
      expect(row.queryByRole('button')).toBeNull()
    })

    it('garder puis ne plus garder : « GARDÉE », compte dit, la fiche reste', async () => {
      setScene({ ...SHEET, gddSearch: SEARCH })
      renderDrawer()
      await rowOf('Moribandons')
      click('Garder Moribandons')
      expect(screen.getByRole('button', { name: 'Ne plus garder Moribandons' })).toHaveTextContent('GARDÉE')
      expect(section()).toHaveTextContent('2 fiches choisies, dont 1 gardée.')
      expect(scene().gddKept?.species.Moribandons.reasonLabel).toBe('Espèce · Citée dans le brief')
      click('Ne plus garder Moribandons')
      expect(scene()).toEqual({ ...SHEET, gddSearch: expect.anything() })
      expect(screen.getByRole('button', { name: 'Garder Moribandons' })).toHaveTextContent('garder')
    })

    it('écarter : la ligne part aussitôt sous ÉCARTÉES ; remettre la garde', async () => {
      setScene({ ...SHEET, gddSearch: SEARCH })
      renderDrawer()
      await rowOf('Moribandons')
      click('Écarter Moribandons')
      expect(screen.getByText('CHOISIES PAR LA RECHERCHE · 1')).toBeInTheDocument()
      const group = within(screen.getByRole('group', { name: 'Fiches écartées' }))
      expect(group.getByText('ÉCARTÉES · 1')).toBeInTheDocument()
      expect(group.getByText('ESPÈCES')).toBeInTheDocument()

      click('Remettre Moribandons')
      expect(screen.queryByRole('group', { name: 'Fiches écartées' })).toBeNull()
      expect(scene().gddKept?.species.Moribandons.sections).toEqual(SEARCH.elements.species.Moribandons.sections)
      expect(contextAPI.selectContext).not.toHaveBeenCalled()
    })

    it('bilan d’une relance : noms ajoutés et partis, sans la région ; aucun écart dit ; rien à la première', async () => {
      vi.mocked(previewPrompt).mockResolvedValue({
        ...PREVIEW,
        sections: [{ ...PREVIEW.sections[0], items: [
          ...PREVIEW.sections[0].items,
          { name: 'Côte', tokens: 300, role: 'LIEU', category: 'locations', mode: 'excerpt', fiche_id: 'cote' },
        ] }],
      })
      const label = 'Changements depuis la recherche précédente'
      setScene({ ...SHEET, gddSearch: { ...SEARCH, changes: { added: ['Kurgarru', 'Côte', 'Bastions'], removed: ['Flag_1'] } } })
      const first = renderDrawer()
      await waitFor(() =>
        expect(screen.getByRole('group', { name: label }).textContent).toBe('AJOUTÉESKurgarru, BastionsPARTIEFlag_1'),
      )
      expect(screen.getByRole('button', { name: 'Côte : passer en complet' })).toBeInTheDocument()
      first.unmount()

      setScene({ ...SHEET, gddSearch: { ...SEARCH, changes: { added: [], removed: [] } } })
      const second = renderDrawer()
      expect(section()).toHaveTextContent('Aucune fiche ajoutée ni partie.')
      second.unmount()

      setScene({ ...SHEET, gddSearch: SEARCH })
      renderDrawer()
      expect(section()).not.toHaveTextContent('ajoutée')
    })

    it('« sauf en COMPLET » dès qu’une fiche de la scène part entière', async () => {
      const [grish, ...others] = PREVIEW.sections[0].items
      vi.mocked(previewPrompt).mockResolvedValue({
        ...PREVIEW,
        sections: [{ ...PREVIEW.sections[0], items: [{ ...grish, mode: 'full', fiche_id: 'grish' }, ...others] }],
      })
      setScene({ ...SHEET, gddSearch: SEARCH, gddFull: ['grish'] })
      renderDrawer()
      await waitFor(() => expect(section()).toHaveTextContent('passages utiles, sauf en COMPLET.'))
    })

    it('après « Effacer » : GARDÉES · n, écartées, recherche au repos, OPTIMISER actif', async () => {
      const mori = { ...SEARCH.elements.species.Moribandons, reasonLabel: 'Espèce · Citée dans le brief' }
      setScene({
        ...SHEET,
        gddKept: { species: { Moribandons: mori } },
        gddDropped: { flags: { Flag_grish: { ...element({ id: 'flag' }), reasonLabel: 'x' } } },
      })
      vi.mocked(previewPrompt).mockResolvedValue({
        ...PREVIEW,
        sections: [{ ...PREVIEW.sections[0], items: PREVIEW.sections[0].items.slice(0, 3) }],
      })
      renderDrawer()
      expect(await screen.findByText('GARDÉES · 1')).toBeInTheDocument()
      expect(screen.getByText('FICHES LIÉES · 3')).toBeInTheDocument()
      const grish = within(await rowOf('Grish'))
      expect(grish.getByText('PERSONNAGES')).toBeInTheDocument()
      expect(grish.queryByRole('button')).toBeNull()
      expect(within(await rowOf('Ama')).getByRole('button', { name: 'Ama : passer en extrait' })).toBeInTheDocument()
      const row = within(await rowOf('Moribandons'))
      expect(row.getByRole('button', { name: 'Moribandons : passer en complet' })).toHaveTextContent('SECTIONS')
      expect(row.getByRole('button', { name: 'Espèce · Citée dans le brief' })).toBeInTheDocument()
      expect(screen.getByText('ÉCARTÉES · 1')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Chercher les fiches utiles' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'OPTIMISER' })).toBeEnabled()

      click('Ne plus garder Moribandons')
      expect(screen.queryByText('GARDÉES · 1')).toBeNull()
      expect(scene()).not.toHaveProperty('gddKept')
    })

    describe('lieu devenu la région du lieu de la scène', () => {
      const cote = element({ id: 'cote', section_filters: { include: ['Nom'], exclude: [], reason: null } })
      const withRegion = (fiche_id?: string) =>
        vi.mocked(previewPrompt).mockResolvedValue({
          ...PREVIEW,
          sections: [{ ...PREVIEW.sections[0], items: [
            { name: 'Côte', tokens: 300, role: 'LIEU', category: 'locations', mode: 'excerpt', ...(fiche_id && { fiche_id }) },
          ] }],
        })
      const place = { name: 'Port-Gris', entryId: 'port' }

      it('gardé : COMPLET se règle sans recherche', async () => {
        withRegion('cote')
        setScene({ ...SHEET, place, gddKept: { locations: { Côte: cote } } })
        renderDrawer()
        await rowOf('Côte')
        click('Côte : passer en complet')
        expect(scene().gddFull).toEqual(['cote'])
        expect(within(await rowOf('Côte')).getByRole('button')).toHaveTextContent('COMPLET')
        click('Côte : revenir à l’extrait')
        expect(scene()).not.toHaveProperty('gddFull')
      })

      it.each([undefined, 'cote'])('écarté : pas sous ÉCARTÉES tant qu’il part (id de l’aperçu : %s)', async (id) => {
        withRegion(id)
        setScene({ ...SHEET, place, gddDropped: { locations: { Côte: cote }, species: { Autre: element({ id: 'autre' }) } } })
        const { unmount } = renderDrawer()
        await rowOf('Côte')
        expect(screen.getByText('ÉCARTÉES · 1')).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Remettre Côte' })).toBeNull()
        unmount()

        vi.mocked(previewPrompt).mockResolvedValue(PREVIEW)
        setScene({ ...scene(), place: null })
        renderDrawer()
        expect(await screen.findByRole('button', { name: 'Remettre Côte' })).toBeInTheDocument()
      })
    })

    it('suggestions : sans les fiches écartées', async () => {
      vi.mocked(contextAPI.getSuggestions).mockResolvedValue({
        suggestions: [
          { type: 'species', name: 'Moribandons', reason: 'x' },
          { type: 'species', name: 'Autre espèce', reason: 'x' },
        ],
      } as never)
      setScene({ ...SHEET, gddDropped: { species: { Moribandons: element({ id: 'mori' }) } } })
      renderDrawer()
      const tools = screen.getByTestId('context-drawer-tools')
      expect(await within(tools).findByText(/Autre espèce/)).toBeInTheDocument()
      expect(within(tools).queryByText(/Moribandons/)).toBeNull()
    })

    it.each(['invité', 'lecteur'])('%s : listes en lecture, aucun geste ; la fiche refuse l’écriture', async (who) => {
      const mori = SEARCH.elements.species.Moribandons
      const settled: SceneSheet = {
        ...SHEET,
        gddSearch: { ...SEARCH, elements: { flags: SEARCH.elements.flags } },
        gddKept: { species: { Moribandons: mori } },
        gddDropped: { communities: { Artisans: element({ id: 'arti' }) } },
      }
      setScene(settled)
      if (who === 'lecteur') useGraphStore.setState({ canEditDocument: false })
      else useAuthStore.setState({ user: { id: 'g', username: 'g', role: 'guest', is_active: true } as never })
      renderDrawer()
      expect(within(await rowOf('Moribandons')).getByText('GARDÉE').tagName).toBe('SPAN')
      expect(screen.getByText('ÉCARTÉES · 1')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /arder|carter|Remettre|passer en|revenir|Retirer|Ajouter une fiche/ })).toBeNull()

      useGraphStore.getState().updateScene((sheet) => ({ ...sheet, gddKept: undefined }))
      expect(scene()).toEqual(settled)
    })
  })

  describe('recherche à refaire (story 15.6)', () => {
    const scene = () => useGraphStore.getState().scene as SceneSheet
    const notice = () => within(section()).queryByRole('group', { name: 'Recherche à refaire' })
    const gone = (missing: Record<string, string[]>, sections_gone: Record<string, string[]> = {}) =>
      vi.mocked(contextAPI.chosenFichesStatus).mockResolvedValue({ missing, sections_gone })
    const lostRow = () => screen.findByTestId('context-lost-fiche')

    it('raisons du board à la place du bilan ; remettre la valeur d’origine rend le résultat', async () => {
      setScene({
        ...SHEET,
        brief: 'Grish refuse.',
        place: { name: 'Nécropole', entryId: 'n' },
        gddSearch: { ...SEARCH, changes: { added: ['Moribandons'], removed: [] } },
      })
      renderDrawer()
      expect(notice()).toHaveTextContent('▲ RECHERCHE À REFAIREBRIEFmodifiéLIEUNécropole, aucun à la recherche')
      expect(section()).toHaveTextContent('Les fiches choisies restent envoyées jusqu’à la prochaine recherche.')
      expect(section()).not.toHaveTextContent('AJOUTÉE')
      expect(within(section()).getByRole('button', { name: 'Refaire la recherche' })).toBeEnabled()
      expect(contextAPI.selectContext).not.toHaveBeenCalled()

      act(() => useGraphStore.getState().updateScene((sheet) => ({ ...sheet, brief: SHEET.brief, place: null })))
      expect(notice()).toBeNull()
      expect(section()).toHaveTextContent('AJOUTÉEMoribandons')
    })

    it('garder, écarter, COMPLET, lier une fiche, changer le titre : aucune mention', async () => {
      setScene({ ...SHEET, gddSearch: SEARCH })
      renderDrawer()
      await rowOf('Moribandons')
      fireEvent.click(screen.getByRole('button', { name: 'Garder Moribandons' }))
      fireEvent.click(screen.getByRole('button', { name: 'Moribandons : passer en complet' }))
      fireEvent.click(screen.getByRole('button', { name: 'Écarter Flag_grish' }))
      act(() => {
        useGraphStore.getState().updateScene((sheet) => addMentionedEntry(sheet, 'items', 'Marteau', 'm'))
        useGraphStore.getState().setDocumentTitle('Autre titre')
      })
      expect(scene().linkedEntries.map(({ name }) => name)).toEqual(['Ama', 'Marteau'])
      expect(useGraphStore.getState().document?.title).toBe('Autre titre')
      expect(notice()).toBeNull()
    })

    it('relance en échec : la mention et ses raisons restent au-dessus de l’échec', () => {
      useSceneSearchStore.setState({ failures: { 'forgeron.json': { kind: 'failed', message: 'Cause.', retry: true } } })
      setScene({ ...SHEET, brief: 'Autre.', gddSearch: SEARCH })
      renderDrawer()
      expect(notice()).toHaveTextContent('BRIEFmodifié')
      const failure = within(section()).getByText(/Cause\./)
      expect((notice() as HTMLElement).compareDocumentPosition(failure)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    })

    it('départ sans brief lisible : le tiroir s’affiche, sans mention', async () => {
      setScene({ ...SHEET, gddSearch: { ...SEARCH, start: { ...SEARCH.start, brief: undefined as never } } })
      renderDrawer()
      expect(within(await rowOf('Moribandons')).getByText('Espèce · Citée dans les premières répliques')).toBeInTheDocument()
      expect(notice()).toBeNull()
    })

    it('fiche perdue tiroir ouvert : aperçu rechargé une fois, l’ancien gardé ; rien si le contrôle ne trouve rien', async () => {
      const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, SCENE_ESTIMATE_DEBOUNCE_MS + 200)))
      const check = () => act(() => useSceneFicheStatusStore.getState().check())
      setScene({ ...SHEET, gddSearch: SEARCH })
      renderDrawer()
      await rowOf('Moribandons')
      expect(previewPrompt).toHaveBeenCalledTimes(1)

      await check()
      await settle()
      expect(previewPrompt).toHaveBeenCalledTimes(1)

      gone({ species: ['mori'] })
      await check()
      expect(screen.getByText('Flag_grish')).toBeInTheDocument()
      await settle()
      expect(previewPrompt).toHaveBeenCalledTimes(2)

      await check()
      await settle()
      expect(previewPrompt).toHaveBeenCalledTimes(2)
    })

    it('fiche choisie disparue : nommée, INTROUVABLE en dernier, hors des comptes ; « retirer » lève la mention', async () => {
      gone({ species: ['mori'] })
      setScene({ ...SHEET, gddSearch: SEARCH })
      renderDrawer()
      const row = await lostRow()
      expect(row).toHaveTextContent(
        'MoribandonsINTROUVABLEretirer—Cette fiche n’existe plus dans le GDD : elle n’est pas envoyée.',
      )
      expect(notice()).toHaveTextContent('INTROUVABLEMoribandons')
      expect(await screen.findByText('FICHES LIÉES · 3')).toBeInTheDocument()
      expect(screen.getByText('CHOISIES PAR LA RECHERCHE · 1')).toBeInTheDocument()
      expect(row.parentElement?.lastElementChild).toBe(row)

      fireEvent.click(within(row).getByRole('button', { name: 'Retirer Moribandons' }))
      expect(notice()).toBeNull()
      expect(screen.queryByTestId('context-lost-fiche')).toBeNull()
      expect(scene().gddSearch).not.toHaveProperty('elements.species')
      expect(scene()).not.toHaveProperty('gddDropped')
    })

    it('fiche gardée disparue sans recherche : ligne seule, aucune mention', async () => {
      gone({ species: ['mori'] })
      setScene({ ...SHEET, gddKept: { species: { Moribandons: SEARCH.elements.species.Moribandons } } })
      renderDrawer()
      fireEvent.click(within(await lostRow()).getByRole('button', { name: 'Retirer Moribandons' }))
      expect(notice()).toBeNull()
      expect(scene()).not.toHaveProperty('gddKept')
    })

    it.each(['invité', 'lecteur'])('%s : la ligne sans geste ni mention', async (who) => {
      gone({ species: ['mori'] })
      setScene({ ...SHEET, brief: 'Autre.', gddSearch: SEARCH })
      if (who === 'lecteur') useGraphStore.setState({ canEditDocument: false })
      else useAuthStore.setState({ user: { id: 'g', username: 'g', role: 'guest', is_active: true } as never })
      renderDrawer()
      expect(within(await lostRow()).queryByRole('button')).toBeNull()
      expect(screen.queryByText(/RECHERCHE À REFAIRE/)).toBeNull()
    })

    it('contrôle en échec : aucune fausse alerte', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      vi.mocked(contextAPI.chosenFichesStatus).mockRejectedValue(new Error('500'))
      setScene({ ...SHEET, gddSearch: SEARCH })
      renderDrawer()
      await rowOf('Moribandons')
      await waitFor(() => expect(warn).toHaveBeenCalled())
      expect(screen.queryByTestId('context-lost-fiche')).toBeNull()
      expect(notice()).toBeNull()
      warn.mockRestore()
    })

    it('sections disparues : EXTRAIT, dit sur la ligne, sans mention ; COMPLET l’emporte', async () => {
      gone({}, { species: ['mori'] })
      setScene({ ...SHEET, gddSearch: SEARCH })
      renderDrawer()
      const note = 'Les sections choisies n’existent plus : extrait habituel envoyé.'
      expect(await screen.findByText(note)).toBeInTheDocument()
      const row = await rowOf('Moribandons')
      const mode = within(row).getByRole('button', { name: 'Moribandons : passer en complet' })
      expect(mode).toHaveTextContent('EXTRAIT')
      fireEvent.click(within(row).getByRole('button', { name: 'Espèce · Citée dans le brief' }))
      expect(within(row).getByTestId('context-search-reason-panel')).toHaveTextContent('SECTIONS ENVOYÉESExtrait habituel')
      expect(notice()).toBeNull()

      fireEvent.click(mode)
      expect(screen.queryByText(note)).toBeNull()
      expect(within(await rowOf('Moribandons')).getByRole('button', { name: /revenir à l’extrait/ })).toHaveTextContent('COMPLET')
    })

    it('pendant la relance : l’avancement à la place de la mention', async () => {
      vi.mocked(contextAPI.selectContext).mockReturnValue(new Promise(() => undefined))
      setScene({ ...SHEET, brief: 'Autre.', gddSearch: SEARCH })
      renderDrawer()
      expect(notice()).not.toBeNull()
      fireEvent.click(within(section()).getByRole('button', { name: 'Refaire la recherche' }))
      expect(await within(section()).findByText('Recherche en cours…')).toBeInTheDocument()
      expect(notice()).toBeNull()
    })
  })

  it('lecture seule : ni recherche ni effacement', () => {
    useGraphStore.setState({ canEditDocument: false })
    renderDrawer()
    expect(screen.queryByTestId('context-search')).toBeNull()
    expect(contextAPI.estimateSelectContext).not.toHaveBeenCalled()
  })
})
