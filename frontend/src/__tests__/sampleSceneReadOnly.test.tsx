/**
 * Scène en lecture seule (story 11.4) : exemple, scène partagée en lecture et invité ne perdent
 * aucune lecture et n'écrivent rien ; la scène modifiable garde tous ses gestes. Les vrais appels
 * d'API tournent derrière un adaptateur espion : tout ce qui partirait au serveur s'y verrait.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { ReactFlowProvider } from 'reactflow'
import apiClient from '../api/client'
import { GraphCanvas } from '../components/graph/GraphCanvas'
import { GraphQualityLlmPanel } from '../components/graph/GraphQualityLlmPanel'
import { HealthFooter } from '../components/scene/shell/health/HealthFooter'
import { useBatchGenerateFromNodes } from '../hooks/useBatchGenerateFromNodes'
import { graphUndoRedoShortcuts } from '../hooks/useGraphToolbar'
import { useAuthStore } from '../store/authStore'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { pendingJournalEntry } from '../store/persistence/journalEntry'
import { mockViewportWidth, type ViewportMock } from '../test/mockViewportWidth'
import { signInAs } from '../testFixtures/accounts'
import { expectInactive } from '../testFixtures/inactiveAction'
import { READ_ONLY_REASON, SAMPLE_READ_ONLY_REASON } from '../utils/inactiveReasons'
import { SAMPLE_SCENE_ID } from '../utils/sampleScene'
import { computeSceneDiagnostics } from '../utils/sceneDiagnostics'
import { makeMockToolbar, renderGraphEditorHeader } from './graphEditorHeaderTestUtils'

interface SceneFile {
  document: Record<string, unknown> & { nodes: { id: string }[] }
  scene: Record<string, unknown>
  layout: Record<string, unknown>
}
const SAMPLE = JSON.parse(
  readFileSync(resolve(__dirname, '../../../services/sample_scene/passeur-du-gue.json'), 'utf-8'),
) as SceneFile

const FORGE_LINES = ['Entre.', 'Le fer attend.']
const requests: { method: string; url: string }[] = []
const written = () => requests.filter(({ method }) => method !== 'get')

function sceneOf(id: string) {
  if (id === SAMPLE_SCENE_ID) return { body: { ...SAMPLE.document, scene: SAMPLE.scene }, layout: SAMPLE.layout }
  return {
    body: {
      schemaVersion: '1.2.0',
      title: 'Forge',
      nodes: FORGE_LINES.map((line, i) => ({ id: i ? 'N2' : 'START', speaker: 'Grish', line, choices: [] })),
    },
    layout: { nodesLR: { START: { x: 0, y: 0 }, N2: { x: 600, y: 0 } } },
  }
}

const EDITABLE = new Set(['forge'])

/** Le serveur, réduit à ce que l'écran lit ; toute autre requête est notée et refusée. */
async function serve(config: { method?: string; url?: string }) {
  const url = config.url ?? ''
  requests.push({ method: config.method ?? 'get', url })
  const reply = (data: unknown) => ({ data, status: 200, statusText: 'OK', headers: {}, config }) as never
  const id = /documents\/([^/]+)/.exec(url)?.[1]
  if (config.method === 'get' && id) {
    const { body, layout } = sceneOf(id)
    if (url.endsWith('/layout')) return reply({ layout, revision: 1 })
    if (!url.endsWith('/journal'))
      return reply({
        document: structuredClone(body),
        schemaVersion: '1.2.0',
        revision: 1,
        capabilities: { can_read: true, can_edit: EDITABLE.has(id), can_delete: false, is_owner: false },
      })
  }
  if (config.method === 'put' || url.endsWith('/validate')) return reply({ revision: 2, errors: [], warnings: [] })
  throw new Error(`requête inattendue : ${config.method} ${url}`)
}

const load = (id: string) => act(() => useGraphStore.getState().loadDialogueByDocumentId(id))
const graph = () => useGraphStore.getState()
const snapshot = () => JSON.stringify([graph().document, graph().scene, graph().layout, graph().nodes.length])

const realAdapter = apiClient.defaults.adapter
let viewport: ViewportMock

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe = vi.fn()
    unobserve = vi.fn()
    disconnect = vi.fn()
  }
})

beforeEach(() => {
  viewport = mockViewportWidth(1440)
  requests.length = 0
  apiClient.defaults.adapter = serve as never
  signInAs('admin')
  graph().resetGraph()
  useGraphViewStore.setState({ zoomTier: 'write' })
})

afterEach(() => {
  viewport.restore()
  apiClient.defaults.adapter = realAdapter
  useGraphViewStore.getState().closeContextMenu()
  graph().resetGraph()
})

const renderCanvas = () =>
  render(
    <ReactFlowProvider>
      <GraphCanvas />
    </ReactFlowProvider>,
  )

/** Chaque écriture du store, telle qu'un geste oublié la ferait encore partir. */
function tryEveryWrite(): void {
  const s = graph()
  const id = s.nodes[0].id
  s.updateNode(id, { data: { line: 'Changé' } })
  s.addNode(s.createEmptyNode())
  s.duplicateNode(id)
  s.deleteNode(id)
  s.updateNodePosition(id, { x: 9, y: 9 }, false, true)
  s.applyAutoLayout('TB')
  s.undo()
  s.redo()
  s.markDirty()
}

describe('scène d’exemple, administrateur', () => {
  beforeEach(() => load(SAMPLE_SCENE_ID))

  it('clic droit : les gestes d’écriture sont inactifs et disent quoi faire ; les lectures restent', () => {
    const { container } = renderCanvas()
    const card = container.querySelector(`[data-testid="rf__node-${graph().nodes[0].id}"]`) as HTMLElement
    // Un clic ailleurs referme le menu : il se rouvre pour chaque entrée.
    for (const name of ['Éditer', 'Générer', 'Dupliquer', 'Supprimer']) {
      fireEvent.contextMenu(card.querySelector('article') ?? card, { clientX: 20, clientY: 20 })
      expectInactive(screen.getByRole('menuitem', { name }), SAMPLE_READ_ONLY_REASON)
    }
    fireEvent.contextMenu(card.querySelector('article') ?? card, { clientX: 20, clientY: 20 })
    expect(screen.getByRole('menu')).toBeInTheDocument()
    expect(screen.queryByTestId('node-context-regenerate')).toBeNull()
    expect(screen.queryByTestId('text-card-grip')).toBeNull()

    const pane = container.querySelector('.react-flow__pane') as HTMLElement
    for (const name of ['Nouvelle réplique', 'Disposer les répliques']) {
      fireEvent.contextMenu(pane, { clientX: 300, clientY: 300 })
      expectInactive(screen.getByRole('menuitem', { name }), SAMPLE_READ_ONLY_REASON)
    }
  })

  it('barre du graphe : ni ↶ ↷, écriture, export et « Note de qualité » inactifs ; le reste s’ouvre', () => {
    renderGraphEditorHeader({
      toolbar: makeMockToolbar({ showActionsDropdown: true, showValidationToolsDropdown: true }),
    })
    for (const name of ['Nouvelle réplique', 'Générer une réplique', 'Export Unity', "Aperçu de l'export", 'Note de qualité', "Vérifier l'export Unity"])
      expectInactive(screen.getByRole('menuitem', { name }), SAMPLE_READ_ONLY_REASON)
    expectInactive(screen.getByRole('button', { name: /^Disposer/ }), SAMPLE_READ_ONLY_REASON)
    for (const name of ['Filtres', 'Vérifier les chemins', "Tics d'écriture IA", 'Jouer'])
      expect(screen.getByRole('menuitem', { name })).not.toHaveAttribute('aria-disabled', 'true')
    expect(screen.queryByRole('button', { name: /Annuler|Refaire|Rétablir/ })).toBeNull()
  })

  it('aucune requête payante ne part : évaluation, lot, vérification d’export', async () => {
    requests.length = 0
    render(<GraphQualityLlmPanel onClose={() => {}} />)
    expectInactive(screen.getByTestId('graph-quality-llm-evaluate'), SAMPLE_READ_ONLY_REASON)
    render(<HealthFooter view="script" canReview={false} onClose={() => {}} onOpenFlags={() => {}} />)
    expectInactive(screen.getByTestId('scene-health-export-check'), SAMPLE_READ_ONLY_REASON)
    const ids = graph().nodes.filter((n) => n.type === 'dialogueNode').map((n) => n.id)
    const { result } = renderHook(() => useBatchGenerateFromNodes(vi.fn()))
    await act(() => result.current.startBatchGenerate(ids.slice(0, 2)))
    await act(() => result.current.startBatchGenerate(ids))
    expect(requests).toEqual([])
  })

  it('second filet : une écriture appelée quand même ne change rien et ne laisse rien à enregistrer', () => {
    const before = snapshot()
    act(tryEveryWrite)
    expect(snapshot()).toBe(before)
    expect(graph().hasUnsavedChanges).toBe(false)
    expect(graph().undoStack).toEqual([])
    expect(pendingJournalEntry(graph())).toBeNull()
  })

  it('Santé n’a rien à signaler', () => {
    expect(computeSceneDiagnostics(SAMPLE.document.nodes)).toEqual({ errors: [], emptyChoices: [], unreached: [] })
  })
})

describe('scène partagée en lecture, et invité', () => {
  it('compte lecteur : écriture inactive, export et « Note de qualité » ouverts', async () => {
    signInAs('writer')
    await load('partagee')
    renderGraphEditorHeader({
      toolbar: makeMockToolbar({ showActionsDropdown: true, showValidationToolsDropdown: true }),
    })
    expectInactive(screen.getByRole('menuitem', { name: 'Nouvelle réplique' }), READ_ONLY_REASON)
    for (const name of ['Export Unity', "Aperçu de l'export", 'Note de qualité', "Vérifier l'export Unity"])
      expect(screen.getByRole('menuitem', { name })).not.toHaveAttribute('aria-disabled', 'true')
    const before = snapshot()
    act(tryEveryWrite)
    expect(snapshot()).toBe(before)
  })

  it('sélection multiple d’un lecteur : valider reste ouvert, le reste est inactif', async () => {
    await load('partagee')
    act(() => useGraphStore.setState({ selectedNodeIds: ['START', 'N2'] }))
    renderGraphEditorHeader()
    for (const name of ['Ajouter une étiquette', 'Générer en lot', 'Supprimer la sélection'])
      expectInactive(screen.getByRole('button', { name }), READ_ONLY_REASON)
    expect(screen.getByRole('button', { name: 'Valider la sélection' })).not.toHaveAttribute('aria-disabled', 'true')
  })

  it('invité, scène ouverte aux invités : aucune écriture non plus', async () => {
    useAuthStore.setState({ isAuthenticated: true, user: { id: 'g', username: 'invité', role: 'guest', is_active: true } })
    await load('forge')
    const before = snapshot()
    act(tryEveryWrite)
    expect(snapshot()).toBe(before)
    expect(graph().hasUnsavedChanges).toBe(false)
  })
})

describe('d’une scène à l’autre, sans rechargement', () => {
  it('exemple → scène modifiable → exemple : elle s’écrit et s’annule, l’exemple ne reçoit rien', async () => {
    const [undo] = graphUndoRedoShortcuts(false)
    const canUndo = () => (undo.enabled as () => boolean)()

    await load(SAMPLE_SCENE_ID)
    act(tryEveryWrite)

    await load('forge')
    act(() => graph().updateNode('START', { data: { line: 'Dehors.' } }))
    expect(graph().hasUnsavedChanges).toBe(true)
    expect(canUndo()).toBe(true)
    expect(pendingJournalEntry(graph())?.documentId).toBe('forge')
    act(() => graph().undo())
    expect(graph().nodes[0].data.line).toBe('Entre.')
    act(() => graph().redo())
    expect(graph().nodes[0].data.line).toBe('Dehors.')
    const { container, unmount } = renderCanvas()
    const card = container.querySelector('[data-testid="rf__node-START"]') as HTMLElement
    fireEvent.contextMenu(card.querySelector('article') ?? card, { clientX: 20, clientY: 20 })
    for (const name of ['Éditer', 'Générer', 'Dupliquer', 'Supprimer'])
      expect(screen.getByRole('menuitem', { name })).not.toHaveAttribute('aria-disabled', 'true')
    unmount()

    await load(SAMPLE_SCENE_ID)
    const before = snapshot()
    act(tryEveryWrite)
    expect(canUndo()).toBe(false)
    expect(snapshot()).toBe(before)
    expect(pendingJournalEntry(graph())).toBeNull()
    expect(written().filter(({ url }) => url.includes(SAMPLE_SCENE_ID))).toEqual([])
  })
})
