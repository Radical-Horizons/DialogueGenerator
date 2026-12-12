/**
 * Story 20.27 lot C : le panneau de génération ne perd aucune frappe en quittant la scène.
 * Vécu : « réglages du budget » (story 20.10) menait à `/reglages`, et les instructions tapées,
 * état local d'`AIGenerationPanel`, disparaissaient. Le brouillon vit par dialogue le temps de
 * la session : panneau rouvert au retour, texte et plafond compris ; une génération réussie
 * l'efface. Chaque test ouvre son propre dialogue : les brouillons ne se croisent pas.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { useGraphToolbar } from '../hooks/useGraphToolbar'
import { toastManager } from '../components/shared/Toast'
import { toTextCardsWorkingLayout } from '../utils/syncDocLayout'
import { useAIPanelDraftStore } from '../store/aiPanelDraftStore'
import { useSceneGenerationSettingsStore } from '../store/sceneGenerationSettingsStore'
import { defaultSceneGenerationSettings } from '../utils/sceneGenerationSettings'

vi.mock('../api/costs', () => ({
  getBudget: vi.fn().mockResolvedValue({ quota: 20, amount: 0, percentage: 0, remaining: 20 }),
}))
vi.mock('../api/graph', () => ({ generateNode: vi.fn(), detectContextDropping: vi.fn() }))
vi.mock('../api/config', () => ({
  listLLMModels: vi.fn().mockResolvedValue({ models: [], total: 0 }),
  getLLMModels: vi.fn().mockResolvedValue({ models: [], total: 0 }),
}))
const badgeRequests: unknown[] = []
vi.mock('../components/graph/CostEstimationBadge', () => ({
  CostEstimationBadge: ({ estimateRequest }: { estimateRequest: unknown }) => {
    badgeRequests.push(estimateRequest)
    return null
  },
}))
vi.mock('../hooks/useCostGovernance', () => ({
  useCostGovernance: () => ({ checkBudget: vi.fn().mockResolvedValue({ allowed: true }) }),
}))

import { AIGenerationPanel } from '../components/graph/AIGenerationPanel'

function openDialogue(documentId: string) {
  useGraphStore.getState().resetGraph()
  useGraphStore.setState({
    documentId,
    canEditDocument: true,
    layout: toTextCardsWorkingLayout({ nodes: {}, nodesLR: {} }),
    nodes: [
      {
        id: 'START',
        type: 'dialogueNode',
        position: { x: 0, y: 0 },
        data: {
          id: 'START',
          speaker: 'PNJ',
          line: 'Bonjour.',
          choices: [
            { choiceId: 'c0', text: 'Saluer' },
            { choiceId: 'c1', text: 'Partir' },
          ],
        },
      },
    ],
    edges: [],
  })
}

function renderPanel(onClose = () => {}) {
  return render(
    <MemoryRouter>
      <AIGenerationPanel parentNodeId="START" initialChoiceIndex={1} onClose={onClose} />
    </MemoryRouter>,
  )
}

const instructions = () =>
  screen.getByPlaceholderText('Décrivez ce que vous voulez générer...') as HTMLTextAreaElement
const maxChoicesInput = () =>
  screen.getByPlaceholderText('Laisser vide pour illimité') as HTMLInputElement

describe('AIGenerationPanel — brouillon de la scène (story 20.27 lot C)', () => {
  beforeEach(() => {
    toastManager.clear()
    badgeRequests.length = 0
    useSceneGenerationSettingsStore.setState({ settings: defaultSceneGenerationSettings() })
  })

  it('plafond des Réglages : le champ en part, estimation et génération l’envoient', async () => {
    useSceneGenerationSettingsStore.setState({
      settings: { ...defaultSceneGenerationSettings(), gameRules: 'Règle maison', choices: { mode: 'capped', max: 3 } },
    })
    openDialogue('reglages-plafond.json')
    const generateFromNode = vi.fn().mockResolvedValue({ nodeId: 'N1' })
    useGraphStore.setState({ generateFromNode })
    const onClose = vi.fn()
    renderPanel(onClose)

    expect(maxChoicesInput().value).toBe('3')
    await waitFor(() =>
      expect(badgeRequests.at(-1)).toMatchObject({ max_choices: 3, choices_mode: 'capped', game_rules: 'Règle maison' }),
    )
    fireEvent.click(screen.getByTestId('ai-generation-submit'))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(generateFromNode.mock.calls[0][2]).toMatchObject({ max_choices: 3 })
  })

  it('plafond non touché : au retour des Réglages, le panneau suit le nouveau réglage', () => {
    openDialogue('reglages-retour.json')
    renderPanel()
    fireEvent.change(instructions(), { target: { value: 'Gardé' } })
    cleanup()

    useSceneGenerationSettingsStore.setState({
      settings: { ...defaultSceneGenerationSettings(), choices: { mode: 'capped', max: 2 } },
    })
    renderPanel()
    expect(instructions().value).toBe('Gardé')
    expect(maxChoicesInput().value).toBe('2')
  })

  it('instructions et plafond tapés reviennent quand le panneau se remonte sur la même scène', async () => {
    openDialogue('brouillon-retour.json')
    renderPanel()
    fireEvent.change(instructions(), { target: { value: 'Le PNJ ment sur la forge.' } })
    fireEvent.change(maxChoicesInput(), { target: { value: '2' } })

    cleanup()
    renderPanel()

    expect(instructions().value).toBe('Le PNJ ment sur la forge.')
    expect(maxChoicesInput().value).toBe('2')
  })

  it('une autre scène ne reprend pas le brouillon', () => {
    openDialogue('brouillon-a.json')
    renderPanel()
    fireEvent.change(instructions(), { target: { value: 'Texte de la scène A' } })
    cleanup()

    openDialogue('brouillon-b.json')
    renderPanel()
    expect(instructions().value).toBe('')
  })

  it('une génération réussie efface le brouillon', async () => {
    openDialogue('brouillon-genere.json')
    const generateFromNode = vi.fn().mockResolvedValue({ nodeId: 'N1' })
    useGraphStore.setState({ generateFromNode })
    const onClose = vi.fn()
    renderPanel(onClose)
    fireEvent.change(instructions(), { target: { value: 'Écrit puis généré' } })

    fireEvent.click(screen.getByTestId('ai-generation-submit'))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(generateFromNode).toHaveBeenCalled()

    cleanup()
    renderPanel()
    expect(instructions().value).toBe('')
  })
})

describe('useGraphToolbar — panneau rouvert au retour dans la scène (story 20.27 lot C)', () => {
  it('quitter la scène panneau ouvert le rouvre au retour, sur la même réponse', () => {
    openDialogue('panneau-ouvert.json')
    const first = renderHook(() => useGraphToolbar(vi.fn(), 'panneau-ouvert.json', false, false))
    act(() => useGraphViewStore.getState().openAIGeneration('START', 1))
    expect(first.result.current.showAIGenerationPanel).toBe(true)
    first.unmount()

    act(() => useGraphStore.getState().setSelectedNode(null))
    const back = renderHook(() => useGraphToolbar(vi.fn(), 'panneau-ouvert.json', false, false))
    expect(back.result.current).toMatchObject({
      showAIGenerationPanel: true,
      aiGenerationChoiceIndex: 1,
    })
    expect(useGraphStore.getState().selectedNodeId).toBe('START')
  })

  it('au montage, la scène quittée encore dans le store ne rouvre pas son panneau sur une autre', () => {
    openDialogue('scene-quittee.json')
    const first = renderHook(() => useGraphToolbar(vi.fn(), 'scene-quittee.json', false, false))
    act(() => useGraphViewStore.getState().openAIGeneration('START', 1))
    first.unmount()

    const other = renderHook(() => useGraphToolbar(vi.fn(), 'autre-scene.json', false, false))
    expect(other.result.current.showAIGenerationPanel).toBe(false)
  })

  it('réplique supprimée depuis : le panneau ne se rouvre pas et le brouillon se ferme', () => {
    openDialogue('replique-supprimee.json')
    const first = renderHook(() => useGraphToolbar(vi.fn(), 'replique-supprimee.json', false, false))
    act(() => useGraphViewStore.getState().openAIGeneration('START', 1))
    first.unmount()

    useGraphStore.setState({
      nodes: [{ id: 'N2', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { id: 'N2', speaker: 'PNJ', line: 'Autre.' } }],
    })
    const back = renderHook(() => useGraphToolbar(vi.fn(), 'replique-supprimee.json', false, false))
    expect(back.result.current.showAIGenerationPanel).toBe(false)
    expect(useAIPanelDraftStore.getState().drafts['replique-supprimee.json']?.open).toBe(false)
  })

  it('un panneau fermé par l’auteur reste fermé au retour', () => {
    openDialogue('panneau-ferme.json')
    const first = renderHook(() => useGraphToolbar(vi.fn(), 'panneau-ferme.json', false, false))
    act(() => useGraphViewStore.getState().openAIGeneration('START', 1))
    act(() => first.result.current.setShowAIGenerationPanel(false))
    first.unmount()

    const back = renderHook(() => useGraphToolbar(vi.fn(), 'panneau-ferme.json', false, false))
    expect(back.result.current.showAIGenerationPanel).toBe(false)
  })
})
