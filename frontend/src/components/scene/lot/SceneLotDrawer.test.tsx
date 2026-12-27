/**
 * Tiroir Lot (story 20.12 lot B) : réglage (portées, retraits, estimation en euros, portée vide),
 * lot en cours, interrompu et terminé. Les montants viennent du serveur ; aucun appel de
 * génération avant le clic ou CTRL+↵.
 */
import { createRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { SceneLotDrawer } from './SceneLotDrawer'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import { useLLMStore } from '../../../store/llmStore'
import { useGraphStore } from '../../../store/graphStore'
import type { SceneLotJob, SceneLotPreviewResponse } from '../../../api/sceneLots'
import { previewSceneLot } from '../../../api/sceneLots'
import { LOT_LABELS } from '../../../utils/sceneLotModel'
import { expectInactive } from '../../../testFixtures/inactiveAction'
import { networkFailure } from '../../../testFixtures/apiErrors'

vi.mock('../../../api/sceneLots', () => ({
  previewSceneLot: vi.fn(),
  startSceneLot: vi.fn(),
  getSceneLot: vi.fn(),
  getSceneLotForDialogue: vi.fn(),
  cancelSceneLot: vi.fn(),
  abandonSceneLot: vi.fn(),
}))
vi.mock('../../../api/config', () => ({ listLLMModels: vi.fn().mockResolvedValue({ models: [] }) }))

const counts = (scope: 'choice' | 'node' | 'level' | 'scene', slot_count: number, raw_count: number) => ({
  scope,
  slot_count,
  raw_count,
  removed_empty: scope === 'scene' ? 12 : 0,
  removed_unreached: scope === 'scene' ? 84 : 0,
  removed_both: 5,
  removed_depth: 0,
})

const PREVIEW: SceneLotPreviewResponse = {
  counts: counts('scene', 105, 209),
  scopes: [counts('node', 7, 7), counts('level', 31, 40), counts('scene', 105, 209)],
  slots: [
    { key: 'START|0|-', parent_node_id: 'START', choice_index: 0, outcome: null, outcome_rank: null, level: 0 },
    { key: 'node-a|1|2', parent_node_id: 'node-a', choice_index: 1, outcome: 'success', outcome_rank: 2, level: 1 },
  ],
  parents: [],
  prompt_tokens: 24000,
  completion_tokens: 1000,
  estimated_cost_usd: 0.5,
  estimated_cost_eur: 0.46,
  model_id: 'gpt-test',
}

function lot(overrides: Partial<SceneLotJob> = {}): SceneLotJob {
  return {
    job_id: 'lot-1',
    dialogue_id: 'forge',
    status: 'running',
    current: 1,
    total: 2,
    detail: 'node-a|1|2',
    cancelled: false,
    created_at: '',
    slots: PREVIEW.slots,
    results: { 'START|0|-': { key: 'START|0|-', status: 'ok', response: null, cost_usd: 0.02 } },
    prompt_tokens: 24000,
    completion_tokens: 1000,
    estimated_cost_eur: 0.46,
    spent_tokens: 11_830,
    spent_cost_eur: 0.0184,
    ...overrides,
  }
}

function renderDrawer() {
  const ref = createRef<HTMLButtonElement>()
  return render(
    <>
      <button ref={ref}>retour</button>
      <SceneLotDrawer onClose={vi.fn()} returnFocusRef={ref} />
    </>,
  )
}

const { refreshPreview } = useSceneLotStore.getState()

beforeEach(() => {
  useSceneLotStore.getState().reset()
  useSceneLotStore.setState({ dialogueId: 'forge', refreshPreview: vi.fn().mockResolvedValue(undefined) })
  useLLMStore.setState({
    model: 'gpt-test',
    availableModels: [{ api_identifier: 'gpt-test', display_name: 'GPT Test', client_type: 'openai' }] as never,
  })
  useGraphStore.setState({
    nodes: [
      { id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { title: 'Ouverture' } },
      { id: 'node-a', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { title: 'Réussite' } },
    ] as never,
  })
})

afterEach(() => {
  useSceneLotStore.getState().reset()
})

describe('SceneLotDrawer — réglage', () => {
  it('portées, retraits et estimation en euros lus de l’aperçu', () => {
    useSceneLotStore.setState({ preview: PREVIEW })
    renderDrawer()
    expect(screen.getByTestId('lot-drawer-label')).toHaveTextContent(LOT_LABELS.setupHeader)
    expect(screen.getByTestId('lot-drawer-title')).toHaveTextContent('209 suites à écrire dans la scène')
    expect(screen.getByTestId('lot-scope-count-scene')).toHaveTextContent('105 / 209')
    expect(screen.getByTestId('lot-scope-count-node')).toHaveTextContent('7')
    expect(screen.getByTestId('lot-scope-count-node')).not.toHaveTextContent('/')
    expect(within(screen.getByTestId('lot-filter-skipUnreached')).getByText('−84')).toBeInTheDocument()
    expect(within(screen.getByTestId('lot-filter-skipEmpty')).getByText('−12')).toBeInTheDocument()
    expect(screen.getByText(LOT_LABELS.estimateSection)).toBeInTheDocument()
    expect(screen.getByTestId('lot-estimate-suites')).toHaveTextContent('2 · 2 RÉPLIQUES PARENTES')
    expect(screen.getByTestId('lot-estimate-tokens')).toHaveTextContent('≈ 25 000 · 2 × ≈ 12 500')
    expect(screen.getByTestId('lot-estimate-cost')).toHaveTextContent('≈ 0,46 €')
    expect(screen.getByTestId('lot-generate')).toHaveTextContent('Générer 2 suites')
  })

  it('sans ancre, les portées réponse et réplique sont grisées', () => {
    useSceneLotStore.setState({ preview: PREVIEW, anchor: null })
    renderDrawer()
    expect(within(screen.getByTestId('lot-scope-choice')).getByRole('radio')).toBeDisabled()
    expect(within(screen.getByTestId('lot-scope-node')).getByRole('radio')).toBeDisabled()
    expect(within(screen.getByTestId('lot-scope-level')).getByRole('radio')).toBeEnabled()
  })

  it('portée vide : message, aucun bouton Générer', () => {
    useSceneLotStore.setState({ preview: { ...PREVIEW, slots: [], counts: counts('scene', 0, 209) } })
    renderDrawer()
    expect(screen.queryByTestId('lot-generate')).not.toBeInTheDocument()
    expect(screen.getByTestId('lot-generate-empty')).toHaveTextContent(LOT_LABELS.emptyScope)
  })

  it('suites déjà en génération : le tiroir dit combien sont exclues', () => {
    useSceneLotStore.setState({ preview: { ...PREVIEW, counts: { ...counts('scene', 2, 3), removed_busy: 1 } } })
    renderDrawer()
    expect(screen.getByTestId('lot-estimate-excluded')).toHaveTextContent(LOT_LABELS.excludedBusy(1))
  })

  it('suites ignorées par la reprise : le tiroir en dit le nombre et la raison', () => {
    const gone = 'Réponse supprimée depuis le lancement.'
    const base = lot({ status: 'completed' })
    const [first] = base.slots
    useSceneLotStore.setState({ job: { ...base, results: { ...base.results, [first.key]: { key: first.key, status: 'skipped', error: gone } } } })
    renderDrawer()
    expect(screen.getByTestId('lot-skipped')).toHaveTextContent(`1 · ${gone}`)
  })

  it('changer un filtre relit l’aperçu ; CTRL+↵ lance', () => {
    const launch = vi.fn().mockResolvedValue(undefined)
    const setSettings = vi.fn()
    useSceneLotStore.setState({ preview: PREVIEW, launch, setSettings })
    renderDrawer()
    fireEvent.click(within(screen.getByTestId('lot-filter-skipEmpty')).getByRole('checkbox'))
    expect(setSettings).toHaveBeenCalledWith({ skipEmpty: false })
    fireEvent.keyDown(screen.getByTestId('lot-generate'), { key: 'Enter', ctrlKey: true })
    expect(launch).toHaveBeenCalledTimes(1)
  })

  it('estimation en échec : cause dite, pas de Générer ; « Réessayer » la relit et rend le bouton', async () => {
    vi.mocked(previewSceneLot).mockRejectedValueOnce(networkFailure()).mockResolvedValue(PREVIEW)
    useSceneLotStore.setState({ refreshPreview })
    renderDrawer()
    await act(() => refreshPreview())
    const notice = screen.getByTestId('lot-preview-error')
    expect(notice).toHaveTextContent('Estimation indisponible : serveur injoignable.')
    expect(screen.queryByTestId('lot-generate')).not.toBeInTheDocument()
    fireEvent.click(within(notice).getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByTestId('lot-generate')).toBeInTheDocument()
    expect(screen.queryByTestId('lot-preview-error')).toBeNull()
    expect(previewSceneLot).toHaveBeenCalledTimes(2)
  })

  it('profondeur : seulement pour niveau et scène, la raison sur la case et les niveaux', () => {
    const setSettings = vi.fn()
    useSceneLotStore.setState({ preview: PREVIEW, setSettings, settings: { ...useSceneLotStore.getState().settings, scope: 'node' } })
    renderDrawer()
    expectInactive(screen.getByTestId('lot-depth-toggle'), LOT_LABELS.depthReason)
    for (const level of [0, 1, 2]) {
      expectInactive(screen.getByRole('radio', { name: LOT_LABELS.depthOption(level) }), LOT_LABELS.depthReason)
    }
    expect(setSettings).not.toHaveBeenCalled()
  })
})

describe('SceneLotDrawer — lot', () => {
  it('en cours : avancement, réplique en cours, dépense SUR estimation, Interrompre', () => {
    const cancel = vi.fn().mockResolvedValue(undefined)
    useSceneLotStore.setState({ job: lot(), cancel })
    renderDrawer()
    expect(screen.getByTestId('lot-drawer-label')).toHaveTextContent(LOT_LABELS.runningHeader)
    expect(screen.getByTestId('lot-drawer-title')).toHaveTextContent('1 / 2 suites générées')
    expect(screen.getByTestId('lot-drawer-sub')).toHaveTextContent('En cours : RÉUSSITE › RÉPONSE 02 · RÉUSSITE.')
    expect(screen.getByTestId('lot-cost')).toHaveTextContent('0,02 € SUR ≈ 0,46 €')
    expect(screen.getByTestId('lot-tokens')).toHaveTextContent('11 830 SUR ≈ 25 000')
    expect(screen.getByTestId('lot-rest')).toHaveTextContent('1 SUITE')
    expect(within(screen.getByTestId('lot-parents')).getByText('Ouverture')).toBeInTheDocument()
    expect(within(screen.getByTestId('lot-parents')).getByLabelText(LOT_LABELS.stateNow)).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('lot-interrupt'))
    expect(cancel).toHaveBeenCalled()
    expect(screen.queryByTestId('lot-resume')).not.toBeInTheDocument()
  })

  it('interrompu par redémarrage : raison, Reprendre — k et Abandonner', () => {
    const resume = vi.fn().mockResolvedValue(undefined)
    const abandon = vi.fn().mockResolvedValue(undefined)
    const stoppedAt = new Date(2026, 11, 16, 11, 24).toISOString()
    useSceneLotStore.setState({ job: lot({ status: 'interrupted', detail: '', stopped_at: stoppedAt }), resume, abandon })
    renderDrawer()
    expect(screen.getByTestId('lot-drawer-label')).toHaveTextContent(LOT_LABELS.interruptedHeader)
    expect(screen.getByTestId('lot-drawer-sub')).toHaveTextContent('Interrompu par un redémarrage du serveur à 11:24.')
    expect(screen.getByTestId('lot-resume')).toHaveTextContent('Reprendre : 1 suite restante')
    act(() => {
      fireEvent.keyDown(screen.getByTestId('lot-resume'), { key: 'Enter', ctrlKey: true })
    })
    expect(resume).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByTestId('lot-abandon'))
    expect(abandon).toHaveBeenCalled()
  })

  it('appel interrompu pas encore arrivé : Reprendre et Abandonner désactivés', () => {
    useSceneLotStore.setState({ job: lot({ status: 'cancelled', detail: '', busy: true }) })
    renderDrawer()
    expect(screen.getByTestId('lot-resume')).toBeDisabled()
    expect(screen.getByTestId('lot-abandon')).toBeDisabled()
  })

  it('terminé : toutes générées, Nouveau lot', () => {
    useSceneLotStore.setState({
      job: lot({
        status: 'completed',
        detail: '',
        results: {
          'START|0|-': { key: 'START|0|-', status: 'ok', response: null, cost_usd: 0.02 },
          'node-a|1|2': { key: 'node-a|1|2', status: 'ok', response: null, cost_usd: 0.02 },
        },
      }),
    })
    renderDrawer()
    expect(screen.getByTestId('lot-drawer-label')).toHaveTextContent(LOT_LABELS.doneHeader)
    expect(screen.getByTestId('lot-drawer-sub')).toHaveTextContent(LOT_LABELS.doneLine)
    expect(screen.getByTestId('lot-rest')).toHaveTextContent('—')
    expect(screen.getByTestId('lot-new')).toBeInTheDocument()
  })

  it('interrompu ou terminé avec des répliques À VALIDER : « Revoir en série › » ouvre la revue', () => {
    const openReview = vi.fn()
    useGraphStore.setState({
      nodes: [
        ...useGraphStore.getState().nodes,
        { id: 'lot-a', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { status: 'pending' } },
      ] as never,
    })
    const results = {
      'START|0|-': { key: 'START|0|-', status: 'ok' as const, response: { node: { id: 'lot-a' }, suggested_connections: [], parent_node_id: 'START' }, cost_usd: 0.02 },
    }
    useSceneLotStore.setState({ job: lot({ status: 'cancelled', detail: '', results }), openReview })
    const { unmount } = renderDrawer()
    fireEvent.click(screen.getByTestId('lot-review'))
    expect(openReview).toHaveBeenCalledTimes(1)
    unmount()
    // En cours : pas d'entrée dans le tiroir.
    useSceneLotStore.setState({ job: lot({ results }) })
    renderDrawer()
    expect(screen.queryByTestId('lot-review')).not.toBeInTheDocument()
  })
})
