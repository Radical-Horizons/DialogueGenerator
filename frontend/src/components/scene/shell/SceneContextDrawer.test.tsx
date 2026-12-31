/**
 * Tiroir Contexte (story 20.25, lot A) : matrice d'entrée de la spec, fonctions de la colonne
 * Contexte reprises sur la fiche de scène, `inert` et focus.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef } from 'react'
import type { Node } from 'reactflow'
import * as graphAPI from '../../../api/graph'
import * as contextAPI from '../../../api/context'
import { useAuthStore } from '../../../store/authStore'
import { useDrawerHost } from '../../../hooks/useDrawerHost'
import { useDrawerStore } from '../../../store/drawerStore'
import { useContextConfigStore } from '../../../store/contextConfigStore'
import { useSceneCatalogStore } from '../../../store/sceneCatalogStore'
import { useGddRevisionStore } from '../../../store/gddRevisionStore'
import { useGraphStore } from '../../../store/graphStore'
import { expectInactive } from '../../../testFixtures/inactiveAction'
import { useLLMStore } from '../../../store/llmStore'
import { SCENE_ESTIMATE_DEBOUNCE_MS } from '../../../hooks/useSceneReplyEstimate'
import type { PromptPreviewResponse } from '../../../types/graph'
import type { SceneSheet } from '../../../utils/sceneSheet'
import { SceneStatusBar } from './SceneStatusBar'
import { SceneContextDrawer } from './SceneContextDrawer'
import { networkFailure } from '../../../testFixtures/apiErrors'

vi.mock('../../../api/graph', () => ({ estimateCost: vi.fn(), previewPrompt: vi.fn() }))
vi.mock('../../../api/config', () => ({ listLLMModels: vi.fn().mockResolvedValue({ models: [] }) }))
vi.mock('../../../api/context', () => ({
  getSuggestions: vi.fn(),
  optimizeContextSelection: vi.fn(),
  selectContext: vi.fn(),
  estimateSelectContext: vi.fn().mockResolvedValue({ max_cost_eur: 0.039 }),
  cancelSelectContext: vi.fn().mockResolvedValue(undefined),
  chosenFichesStatus: vi.fn().mockResolvedValue({ missing: {}, sections_gone: {} }),
  listNarrativeContexts: vi.fn(),
}))
vi.mock('../../../api/llmUsage', () => ({
  getNodeContextRelevance: vi.fn().mockResolvedValue({ record_present: false }),
  getContextRelevanceHistory: vi.fn().mockResolvedValue({ entries: [] }),
  getNodeContextSectionUsage: vi.fn().mockResolvedValue({ record_present: false }),
}))

const MODELS = [
  {
    api_identifier: 'gpt-6.2-sol',
    display_name: 'GPT-6.2 Sol',
    client_type: 'openai' as const,
  },
  {
    api_identifier: 'mistral-large-latest',
    display_name: 'Mistral Large',
    client_type: 'mistral' as const,
  },
]

const dialogueNode = (id: string, line: string, speaker = 'Grish'): Node => ({
  id,
  type: 'dialogueNode',
  position: { x: 0, y: 0 },
  data: { id, speaker, line },
})

const SHEET: SceneSheet = {
  npcs: [{ name: 'Grish', entryId: 'grish' }],
  pc: { name: 'Uresaïr', entryId: 'uresair' },
  place: null,
  linkedEntries: [{ category: 'characters', name: 'Ama', mode: 'full', entryId: 'ama' }],
  brief: 'Grish propose de réparer.',
  tones: [],
  authorProfileId: null,
}

const PREVIEW: PromptPreviewResponse = {
  sections: [
    { key: 'scene', label: 'FICHE DE SCÈNE', tokens: 420, items: [] },
    {
      key: 'linked',
      label: 'FICHES LIÉES',
      tokens: 6030,
      items: [
        { name: 'Grish', tokens: 3150, role: 'PNJ', category: 'characters', mode: 'full' },
        { name: 'Uresaïr', tokens: 1880, role: 'PJ', category: 'characters', mode: 'excerpt' },
        { name: 'Ama', tokens: 800, role: 'LIÉE', category: 'characters', mode: 'full' },
        { name: 'Korga', tokens: 200, role: 'LIEU', category: 'locations', mode: 'excerpt' },
      ],
    },
    {
      key: 'path',
      label: 'CHEMIN PARCOURU',
      tokens: 380,
      items: [{ name: 'Grish', tokens: 180, tag: 'RÉPLIQUE' }],
    },
    { key: 'author_profile', label: "PROFIL D'AUTEUR", tokens: 0, items: [] },
    { key: 'technical', label: 'INSTRUCTIONS TECHNIQUES', tokens: 1280, items: [] },
  ],
  prompt_tokens: 8110,
  completion_tokens: 480,
  estimated_cost_eur: 0.04,
  model_id: 'gpt-6.2-sol',
  max_context_tokens: 40000,
  context_budget_auto: true,
  reasoning_effort: null,
  raw_prompt: '<prompt>…</prompt>',
  structured_prompt: null,
  abridged_fiches: [],
  removed_fiches: [],
}

function setScene(sheet: SceneSheet = SHEET) {
  useGraphStore.setState({
    documentId: 'forgeron.json',
    document: { title: 'Forgeron', nodes: [{ id: 'START', line: 'Ah.' }] },
    nodes: [dialogueNode('START', 'Ah. Une présence.'), dialogueNode('node-1', 'Bien.')],
    edges: [{ id: 'e', source: 'START', target: 'node-1' }],
    validationErrors: [],
    intentionalCycles: [],
    scene: sheet as never,
    selectedNodeId: null,
    canEditDocument: true,
  })
}

function setWriter() {
  useAuthStore.setState({
    user: { id: 'w', username: 'marc', role: 'writer', is_active: true },
    isAuthenticated: true,
  })
}

/** Barre, enveloppe et tiroir câblés comme dans `SceneShell`. */
function Harness() {
  const open = useDrawerHost('context', true)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const envelopeRef = useRef<HTMLDivElement>(null)
  return (
    <>
      <div ref={envelopeRef} data-testid="envelope">
        <SceneStatusBar
          hasScene
          contextDrawerAllowed
          contextButtonRef={buttonRef}
        />
      </div>
      {open && (
        <SceneContextDrawer
          onClose={() => useDrawerStore.getState().closeDrawer('context')}
          returnFocusRef={buttonRef}
          inertRootRef={envelopeRef}
        />
      )}
    </>
  )
}

function elapseDebounce() {
  act(() => {
    vi.advanceTimersByTime(SCENE_ESTIMATE_DEBOUNCE_MS)
  })
}

async function openDrawer() {
  fireEvent.click(screen.getByTestId('scene-context-count'))
  const drawer = screen.getByRole('dialog', { name: 'Contexte de génération' })
  elapseDebounce()
  await act(async () => {
    await Promise.resolve()
  })
  return drawer
}

const lastPreviewRequest = () => vi.mocked(graphAPI.previewPrompt).mock.calls.at(-1)?.[0]

describe('SceneContextDrawer (story 20.25, lot A)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    useGraphStore.getState().resetGraph()
    useLLMStore.setState({
      model: 'gpt-6.2-sol',
      availableModels: MODELS,
      reasoningEffort: 'default',
    })
    useContextConfigStore.setState({ loadDefaultConfig: vi.fn().mockResolvedValue(undefined) })
    vi.mocked(graphAPI.estimateCost).mockResolvedValue({
      estimated_cost_usd: 0.01,
      estimated_cost_eur: 0.01,
      prompt_tokens: 8110,
      completion_tokens: 480,
      model_id: 'gpt-6.2-sol',
      provider: 'openai',
    })
    vi.mocked(graphAPI.previewPrompt).mockResolvedValue(PREVIEW)
    vi.mocked(contextAPI.getSuggestions).mockResolvedValue({ suggestions: [] })
    setWriter()
    setScene()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it("ouvre depuis la barre : suite de l'ouverture, sections du board, total et coût", async () => {
    render(<Harness />)
    const button = screen.getByTestId('scene-context-count')
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(button).toHaveAttribute('aria-controls', 'contexte')

    const drawer = await openDrawer()
    expect(drawer).toHaveAttribute('aria-modal', 'true')
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(within(drawer).getByTestId('context-drawer-target')).toHaveTextContent("SUITE DE L'OUVERTURE")
    await waitFor(() => expect(within(drawer).getByTestId('context-drawer-total')).toHaveTextContent('≈ 8 100'))
    expect(lastPreviewRequest()?.parent_node_id).toBe('START')
    expect(lastPreviewRequest()?.max_context_tokens).toBeUndefined()
    expect(lastPreviewRequest()?.reasoning_effort).toBeUndefined()

    const labels = within(drawer)
      .getAllByRole('region')
      .map((region) => region.getAttribute('aria-label'))
    expect(labels.slice(0, 6)).toEqual([
      'Recherche dans le GDD',
      'Fiche de scène',
      'Fiches liées',
      'Chemin parcouru',
      "Consignes du profil d'auteur",
      'Instructions techniques',
    ])
    expect(within(drawer).getByText('FICHES LIÉES · 4')).toBeInTheDocument()
    expect(within(drawer).getByText('CHEMIN PARCOURU · 1 RÉPLIQUE')).toBeInTheDocument()
    expect(within(drawer).getByTestId('context-drawer-cost')).toHaveTextContent('≈ 0,04 € LA SUITE')
    expect(within(drawer).getByTestId('context-drawer-budget-sentence')).toHaveTextContent(
      'AUTO : tout passe tel quel.',
    )
  })

  it('sans recherche, AUTO nomme les fiches coupées ; avant l’aperçu, il ne dit que son plafond', async () => {
    let arrive!: (preview: PromptPreviewResponse) => void
    vi.mocked(graphAPI.previewPrompt).mockReturnValue(new Promise((resolve) => (arrive = resolve)))
    render(<Harness />)
    const drawer = await openDrawer()
    const sentence = () =>
      within(drawer).getByTestId('context-drawer-budget-sentence').textContent?.replace(/\s/g, ' ')
    expect(sentence()).toBe('AUTO : 40 000 tokens de fiches au plus.')
    elapseDebounce()
    await waitFor(() => expect(graphAPI.previewPrompt).toHaveBeenCalled())
    arrive({ ...PREVIEW, abridged_fiches: ['Ama', 'Grish'], removed_fiches: ['Korga'] })
    await waitFor(() =>
      expect(sentence()).toBe('AUTO : 2 fiches abrégées, Ama et Grish ; 1 fiche retirée, Korga.'),
    )
  })

  it('charge la configuration des champs : « OPTIMISER » la lit', async () => {
    const loadDefaultConfig = vi.fn().mockResolvedValue(undefined)
    useContextConfigStore.setState({ loadDefaultConfig })
    render(<Harness />)
    expect(loadDefaultConfig).not.toHaveBeenCalled()
    await openDrawer()
    expect(loadDefaultConfig).toHaveBeenCalledTimes(1)
  })

  it('« Ajouter une fiche » propose structures, chapitres et scènes du GDD ; la fiche ajoutée part avec la génération', async () => {
    useSceneCatalogStore.setState({ narrativeRevision: null, narrative_structures: [], chapters: [], scenes: [] })
    vi.mocked(contextAPI.listNarrativeContexts).mockResolvedValue({
      total: 3,
      items: [
        { name: 'Le retour du forgeron', category: 'chapters', label: 'Chapitres', data: { notion_page_id: 'chap-1' } },
        { name: 'Le retour au seuil', category: 'scenes', label: 'Scènes', data: {} },
        { name: 'Le retour en trois actes', category: 'narrative_structures', label: 'Structure narrative', data: {} },
      ],
    })
    render(<Harness />)
    const drawer = await openDrawer()
    expect(contextAPI.listNarrativeContexts).not.toHaveBeenCalled()
    fireEvent.click(await within(drawer).findByRole('button', { name: /Ajouter une fiche/ }))
    fireEvent.change(within(drawer).getByRole('combobox', { name: 'Chercher une fiche du GDD' }), {
      target: { value: 'le retour' },
    })
    const list = within(drawer).getByRole('listbox', { name: 'Fiches du GDD' })
    expect(await within(list).findByRole('button', { name: /Le retour au seuil/ })).toHaveTextContent('SCÈNES')
    expect(within(list).getByRole('button', { name: /Le retour en trois actes/ })).toHaveTextContent('STRUCTURES')

    fireEvent.click(within(list).getByRole('button', { name: /Le retour du forgeron/ }))
    expect(useGraphStore.getState().scene?.linkedEntries).toContainEqual({
      category: 'chapters',
      name: 'Le retour du forgeron',
      entryId: 'chap-1',
    })
    elapseDebounce()
    await waitFor(() =>
      expect(lastPreviewRequest()?.context_selections).toMatchObject({ chapters: ['Le retour du forgeron'] }),
    )
  })

  it('« Ajouter une fiche », structures non lues : un message, et « Réessayer » sans refermer le champ', async () => {
    useSceneCatalogStore.setState({
      loadedRevision: useGddRevisionStore.getState().revision,
      narrativeRevision: null,
      narrative_structures: [],
      chapters: [],
      scenes: [],
    })
    vi.mocked(contextAPI.listNarrativeContexts).mockRejectedValueOnce(networkFailure())
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<Harness />)
    const drawer = await openDrawer()
    fireEvent.click(await within(drawer).findByRole('button', { name: /Ajouter une fiche/ }))

    const notice = await within(drawer).findByTestId('catalog-failure')
    expect(notice).toHaveTextContent('Fiches du GDD non chargées (structures, chapitres, scènes) : serveur injoignable.')
    const search = within(drawer).getByRole('combobox', { name: 'Chercher une fiche du GDD' })
    fireEvent.change(search, { target: { value: 'le retour' } })
    expect(within(drawer).queryByText('Aucune fiche de ce nom à ajouter.')).toBeNull()
    fireEvent.change(search, { target: { value: '' } })

    vi.mocked(contextAPI.listNarrativeContexts).mockResolvedValue({
      total: 1,
      items: [{ name: 'Le retour au seuil', category: 'scenes', label: 'Scènes', data: {} }],
    })
    await user.click(within(notice).getByRole('button', { name: 'Réessayer' }))
    await waitFor(() => expect(within(drawer).queryByTestId('catalog-failure')).toBeNull())
    fireEvent.change(search, { target: { value: 'le retour' } })
    expect(within(drawer).getByRole('button', { name: /Le retour au seuil/ })).toBeInTheDocument()
  })

  it('suit la réplique sélectionnée', async () => {
    useGraphStore.setState({ selectedNodeId: 'node-1' })
    render(<Harness />)
    const drawer = await openDrawer()
    await waitFor(() => expect(lastPreviewRequest()?.parent_node_id).toBe('node-1'))
    expect(within(drawer).getByTestId('context-drawer-target')).toHaveTextContent(
      'SUITE DE LA RÉPLIQUE DE GRISH',
    )
  })

  it('budget 20 000 : écrit dans la fiche, envoyé par l’aperçu', async () => {
    render(<Harness />)
    const drawer = await openDrawer()
    await waitFor(() => expect(graphAPI.previewPrompt).toHaveBeenCalled())
    fireEvent.change(within(drawer).getByTestId('context-drawer-budget'), { target: { value: '20000' } })
    expect(useGraphStore.getState().scene?.contextBudget).toBe(20000)
    expect(within(drawer).getByTestId('context-drawer-budget-sentence')).toHaveTextContent(
      'PLAFOND : 20 000 tokens de fiches au plus.',
    )
    elapseDebounce()
    await waitFor(() => expect(lastPreviewRequest()?.max_context_tokens).toBe(20000))

    fireEvent.change(within(drawer).getByTestId('context-drawer-budget'), { target: { value: 'auto' } })
    expect(useGraphStore.getState().scene?.contextBudget).toBeUndefined()
  })

  it('raisonnement « élevé » sur GPT-6.2 Sol : envoyé et retenu pour la session, sans « Aucun »', async () => {
    render(<Harness />)
    const drawer = await openDrawer()
    const select = within(drawer).getByTestId('context-drawer-reasoning')
    const values = Array.from((select as HTMLSelectElement).options).map((option) => option.value)
    expect(values).not.toContain('none')
    fireEvent.change(select, { target: { value: 'high' } })
    expect(useLLMStore.getState().reasoningEffort).toBe('high')
    elapseDebounce()
    await waitFor(() => expect(lastPreviewRequest()?.reasoning_effort).toBe('high'))
  })

  it('modèle sans raisonnement (Mistral) : pas de sélecteur, rien envoyé', async () => {
    useLLMStore.setState({ model: 'mistral-large-latest', reasoningEffort: 'high' })
    render(<Harness />)
    const drawer = await openDrawer()
    await waitFor(() => expect(graphAPI.previewPrompt).toHaveBeenCalled())
    expect(within(drawer).queryByTestId('context-drawer-reasoning')).not.toBeInTheDocument()
    expect(lastPreviewRequest()?.reasoning_effort).toBeUndefined()
  })

  it('fiche liée : passer en extrait puis retirer modifie la fiche ; PNJ, PJ et lieu en verrou', async () => {
    render(<Harness />)
    const drawer = await openDrawer()
    await waitFor(() => expect(within(drawer).getByText('Ama')).toBeInTheDocument())
    expect(within(drawer).queryByRole('button', { name: 'Retirer Grish' })).not.toBeInTheDocument()
    expect(within(drawer).queryByRole('button', { name: 'Retirer Korga' })).not.toBeInTheDocument()
    expect(within(drawer).getAllByText('PNJ').length).toBeGreaterThan(0)

    fireEvent.click(within(drawer).getByRole('button', { name: 'Ama : passer en extrait' }))
    expect(useGraphStore.getState().scene?.linkedEntries[0].mode).toBe('excerpt')
    const callsBefore = vi.mocked(graphAPI.previewPrompt).mock.calls.length
    elapseDebounce()
    await waitFor(() => expect(vi.mocked(graphAPI.previewPrompt).mock.calls.length).toBeGreaterThan(callsBefore))
    expect(lastPreviewRequest()?.context_selections).toMatchObject({ characters_excerpt: expect.arrayContaining(['Ama']) })

    fireEvent.click(within(drawer).getByRole('button', { name: 'Retirer Ama' }))
    expect(useGraphStore.getState().scene?.linkedEntries).toEqual([])
  })

  it('pendant le recalcul, les sections restent affichées (le bouton « retirer » ne se démonte pas)', async () => {
    render(<Harness />)
    const drawer = await openDrawer()
    await waitFor(() => expect(within(drawer).getByRole('button', { name: 'Retirer Ama' })).toBeInTheDocument())
    vi.mocked(graphAPI.previewPrompt).mockReturnValue(new Promise(() => {}))
    const callsBefore = vi.mocked(graphAPI.previewPrompt).mock.calls.length

    fireEvent.click(within(drawer).getByRole('button', { name: 'Ama : passer en extrait' }))
    elapseDebounce()
    await waitFor(() => expect(vi.mocked(graphAPI.previewPrompt).mock.calls.length).toBeGreaterThan(callsBefore))

    expect(within(drawer).getByRole('region', { name: 'Fiches liées' })).toBeInTheDocument()
    expect(within(drawer).getByRole('button', { name: 'Retirer Ama' })).toBeInTheDocument()
    expect(within(drawer).getByTestId('context-drawer-total')).toBeInTheDocument()
  })

  it('accepter une suggestion ajoute la fiche à la scène', async () => {
    vi.mocked(contextAPI.getSuggestions).mockResolvedValue({
      suggestions: [{ type: 'location', name: 'Caravane-atelier' }],
    })
    render(<Harness />)
    const drawer = await openDrawer()
    const accept = await within(drawer).findByRole('button', { name: 'Accepter Caravane-atelier' })
    fireEvent.click(accept)
    expect(useGraphStore.getState().scene?.linkedEntries).toContainEqual(
      expect.objectContaining({ category: 'locations', name: 'Caravane-atelier', mode: 'full' }),
    )
    expect(vi.mocked(contextAPI.getSuggestions).mock.calls[0][0]).toMatchObject({
      trigger_type: 'character',
      trigger_name: 'Grish',
    })
  })

  it('optimiser : la proposition acceptée change les modes de la fiche', async () => {
    vi.mocked(contextAPI.optimizeContextSelection).mockResolvedValue({
      proposed_context_selections: { characters_full: ['Grish'], characters_excerpt: ['Uresaïr', 'Ama'] },
      selection_tokens_before: 6000,
      selection_tokens_after: 5000,
      tokens_saved: 1000,
      changes: [{ entity_type: 'characters', entity_name: 'Ama', from_mode: 'full', to_mode: 'excerpt' }],
      effect_report: {
        changes_by_entity_type: {},
        pinned_entity_keys: [],
        tokens_before_by_entity_type: {},
        tokens_after_by_entity_type: {},
      },
      no_op: false,
      budget_respected: true,
      warnings: [],
    } as never)
    render(<Harness />)
    const drawer = await openDrawer()
    fireEvent.click(within(drawer).getByRole('button', { name: 'OPTIMISER' }))
    const accept = await screen.findByRole('button', { name: 'Accepter' })
    await waitFor(() => expect(accept).not.toBeDisabled())
    expect(screen.getByText(/plafond :/)).toHaveTextContent(/plafond : 40\D?000\)/)
    const body = vi.mocked(contextAPI.optimizeContextSelection).mock.calls[0][0]
    expect(body.context_selections.characters_full).toContain('Ama')
    expect(body.max_context_tokens).toBe(40000)
    fireEvent.click(accept)
    expect(useGraphStore.getState().scene?.linkedEntries[0].mode).toBe('excerpt')

    // Annuler ne rend que les fiches liées : le brief et le budget modifiés entre-temps restent.
    act(() => {
      useGraphStore.getState().updateScene((sheet) => ({ ...sheet, brief: 'Nouveau brief.', contextBudget: 20000 }))
    })
    fireEvent.click(screen.getByRole('button', { name: 'Annuler (restaurer la sélection)' }))
    const scene = useGraphStore.getState().scene
    expect(scene?.linkedEntries[0].mode).toBe('full')
    expect(scene?.brief).toBe('Nouveau brief.')
    expect(scene?.contextBudget).toBe(20000)
  })

  it('aperçu en échec : cause dite, aucun chiffre ; « Réessayer » le relit, sans perdre le bouton', async () => {
    vi.mocked(graphAPI.previewPrompt).mockRejectedValueOnce(networkFailure())
    render(<Harness />)
    const drawer = await openDrawer()
    const notice = await within(drawer).findByTestId('context-drawer-unavailable')
    expect(notice).toHaveTextContent('Aperçu indisponible : serveur injoignable.')
    expect(within(drawer).queryByTestId('context-drawer-total')).not.toBeInTheDocument()
    expect(within(drawer).queryByTestId('context-drawer-cost')).not.toBeInTheDocument()
    expect(within(drawer).queryByRole('region', { name: 'Fiches liées' })).not.toBeInTheDocument()

    const calls = vi.mocked(graphAPI.previewPrompt).mock.calls.length
    const retry = within(notice).getByRole('button', { name: 'Réessayer' })
    fireEvent.click(retry)
    expect(retry).toHaveAttribute('aria-disabled', 'true')
    elapseDebounce()
    await waitFor(() => expect(within(drawer).getByTestId('context-drawer-total')).toHaveTextContent('≈ 8 100'))
    expect(vi.mocked(graphAPI.previewPrompt).mock.calls.length).toBe(calls + 1)
    expect(within(drawer).queryByTestId('context-drawer-unavailable')).toBeNull()
  })

  it('scène sans réplique : elle le dit, rien à réessayer', async () => {
    useGraphStore.setState({ nodes: [], edges: [], document: { title: 'Forgeron', nodes: [] } })
    render(<Harness />)
    const drawer = await openDrawer()
    expect(within(drawer).getByTestId('context-drawer-empty')).toHaveTextContent(
      'Aucune réplique : écrire ou générer la première pour voir le contexte envoyé.',
    )
    expect(within(drawer).queryByRole('button', { name: 'Réessayer' })).toBeNull()
    expect(graphAPI.previewPrompt).not.toHaveBeenCalled()
  })

  it('ÉCHAP ferme, rend le focus à CONTEXTE et l’enveloppe n’est plus inert', async () => {
    render(<Harness />)
    const drawer = await openDrawer()
    expect(screen.getByTestId('envelope')).toHaveAttribute('inert')
    expect(drawer.contains(document.activeElement)).toBe(true)

    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Contexte de génération' })).not.toBeInTheDocument()
    expect(screen.getByTestId('envelope')).not.toHaveAttribute('inert')
    expect(screen.getByTestId('scene-context-count')).toHaveFocus()
  })

  it('« ÉCHAP × » ferme aussi', async () => {
    render(<Harness />)
    const drawer = await openDrawer()
    fireEvent.click(within(drawer).getByRole('button', { name: 'Fermer le tiroir, ÉCHAP' }))
    expect(screen.queryByTestId('scene-context-drawer')).not.toBeInTheDocument()
    expect(screen.getByTestId('scene-context-count')).toHaveFocus()
  })

  it('TAB reste dans le tiroir', async () => {
    render(<Harness />)
    const drawer = await openDrawer()
    const close = within(drawer).getByRole('button', { name: 'Fermer le tiroir, ÉCHAP' })
    close.focus()
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true })
    expect(drawer.contains(document.activeElement)).toBe(true)
    expect(document.activeElement).not.toBe(close)
  })

  it('« Voir le prompt complet › » ouvre le prompt ; ÉCHAP le ferme sans fermer le tiroir', async () => {
    render(<Harness />)
    const drawer = await openDrawer()
    const link = within(drawer).getByRole('button', { name: 'Voir le prompt complet ›' })
    await waitFor(() => expect(link).not.toHaveAttribute('aria-disabled'))
    fireEvent.click(link)
    expect(screen.getByTestId('context-prompt-modal')).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByTestId('context-prompt-modal')).not.toBeInTheDocument()
    expect(screen.getByTestId('scene-context-drawer')).toBeInTheDocument()
  })

  it('« Voir le prompt complet › » inactif : calcul, échec, scène sans réplique', async () => {
    const link = (drawer: HTMLElement) => within(drawer).getByRole('button', { name: 'Voir le prompt complet ›' })
    let fail!: (error: Error) => void
    vi.mocked(graphAPI.previewPrompt).mockReturnValue(new Promise((_, reject) => (fail = reject)))
    render(<Harness />)
    const drawer = await openDrawer()
    expectInactive(link(drawer), "L'aperçu se calcule.")
    await waitFor(() => expect(graphAPI.previewPrompt).toHaveBeenCalled())
    await act(async () => fail(new Error('réseau')))
    expectInactive(link(drawer), 'Aperçu indisponible : réessayer.')
    act(() => useGraphStore.setState({ nodes: [], document: { title: 'Forgeron', nodes: [] } }))
    expectInactive(link(drawer), 'La scène est vide : écrire une première réplique.')
    expect(screen.queryByTestId('context-prompt-modal')).toBeNull()
  })

  it('modale « Règles de contexte » : TAB reste dedans, ÉCHAP rend le focus au bouton', async () => {
    render(<Harness />)
    const drawer = await openDrawer()
    const opener = within(drawer).getByRole('button', { name: 'Règles de contexte' })
    opener.focus()
    fireEvent.click(opener)
    const modal = screen.getByTestId('context-rules-modal')
    const close = within(modal).getByRole('button', { name: 'Fermer, ÉCHAP' })
    close.focus()
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true })
    expect(modal.contains(document.activeElement)).toBe(true)

    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByTestId('context-rules-modal')).not.toBeInTheDocument()
    expect(screen.getByTestId('scene-context-drawer')).toBeInTheDocument()
    expect(document.activeElement).toBe(opener)
  })

  it('« Accepter tout » : une seule écriture de la fiche', async () => {
    vi.mocked(contextAPI.getSuggestions).mockResolvedValue({
      suggestions: [
        { type: 'location', name: 'Caravane-atelier' },
        { type: 'location', name: 'Route du col' },
      ],
    })
    render(<Harness />)
    const drawer = await openDrawer()
    await within(drawer).findByRole('button', { name: 'Accepter Caravane-atelier' })
    const updateScene = vi.spyOn(useGraphStore.getState(), 'updateScene')
    useGraphStore.setState({ updateScene })
    fireEvent.click(within(drawer).getByRole('button', { name: /accepter tout/i }))
    expect(updateScene).toHaveBeenCalledTimes(1)
    expect(useGraphStore.getState().scene?.linkedEntries.map((entry) => entry.name)).toEqual(
      expect.arrayContaining(['Caravane-atelier', 'Route du col']),
    )
  })

  it('invité : ni CONTEXTE ni tiroir, aucun appel', () => {
    useAuthStore.setState({
      user: { id: 'g', username: 'guest', role: 'guest', is_active: true },
      isAuthenticated: true,
    })
    render(<SceneStatusBar hasScene />)
    expect(screen.queryByTestId('scene-context-count')).toBeNull()
    elapseDebounce()
    expect(graphAPI.previewPrompt).not.toHaveBeenCalled()
    expect(graphAPI.estimateCost).not.toHaveBeenCalled()
  })
})
