/**
 * Ce qu'une frappe et son enregistrement redessinent autour de la vue : rien de l'enveloppe, et de
 * chaque morceau seulement quand ce qu'il affiche change. On compte des rendus, jamais une durée.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { SAMPLE_LISTING } from '../../../testFixtures/sampleListing'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import * as unityDialoguesAPI from '../../../api/unityDialogues'
import { useAuthStore } from '../../../store/authStore'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { useCommandPaletteStore } from '../../../store/commandPaletteStore'
import { flushSceneDiagnostics } from '../../../store/sceneDiagnosticsStore'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import { useScriptPathStore } from '../../../store/scriptPathStore'
import { mockViewportWidth, type ViewportMock } from '../../../test/mockViewportWidth'
import { renderCounts, resetRenderCounts } from '../../../test/renderCounts'
import type { UnityDialogueMetadata } from '../../../types/api'
import { useJournalAvailability } from '../../../utils/graphJournal'
import { readSceneResume } from '../../../utils/sceneResume'
import type { SceneSheet } from '../../../utils/sceneSheet'
import type { SceneView } from '../../../utils/sceneRoute'
import { SceneShell } from './SceneShell'
import { preloadScene, preloadSceneExtras } from './sceneParts'

vi.mock('../../../api/unityDialogues', () => ({ listUnityDialogues: vi.fn() }))
vi.mock('../../../api/graph', () => ({ estimateCost: vi.fn(() => new Promise(() => {})) }))
vi.mock('../../../api/config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/config')>()),
  listLLMModels: vi.fn().mockResolvedValue({ models: [] }),
}))
vi.mock('../../../api/editJournal', () => ({
  getEditJournal: vi.fn().mockResolvedValue({ journal: { entries: {} }, revision: 1 }),
  putEditJournal: vi.fn().mockResolvedValue({ revision: 2 }),
  putEditJournalKeepalive: vi.fn().mockResolvedValue(null),
}))
vi.mock('../../../api/sceneLots', () => ({
  previewSceneLot: vi.fn(() => new Promise(() => {})),
  getSceneLotForDialogue: vi.fn().mockResolvedValue(null),
}))
vi.mock('../../../api/llmUsage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/llmUsage')>()),
  getDialogueCosts: vi.fn(() => new Promise(() => {})),
}))
// Tout autre appel reste en attente : rien n'arrive au milieu d'un compte.
vi.mock('../../../api/client', async (importOriginal) => {
  const pending = () => new Promise(() => {})
  return {
    ...(await importOriginal<typeof import('../../../api/client')>()),
    default: { get: pending, post: pending, put: pending, patch: pending, delete: pending },
  }
})
// L'éditeur a sa propre garde (`graphRenders.test.tsx`).
vi.mock('../../graph/GraphEditor', () => ({ GraphEditor: () => null }))

vi.mock('./useSceneShortcuts', async (importOriginal) => {
  const { countRender } = await import('../../../test/renderCounts')
  const actual = await importOriginal<typeof import('./useSceneShortcuts')>()
  return {
    useSceneShortcuts: (...args: Parameters<typeof actual.useSceneShortcuts>) => {
      countRender('SceneShell')
      return actual.useSceneShortcuts(...args)
    },
  }
})
// Barre d'état sans ses morceaux : le `Profiler` de `SceneStatusBar`, lui, les compte.
vi.mock('../../../hooks/useSceneReplyEstimate', async (importOriginal) => {
  const { countRender } = await import('../../../test/renderCounts')
  const actual = await importOriginal<typeof import('../../../hooks/useSceneReplyEstimate')>()
  return {
    ...actual,
    useSceneReplyEstimate: (...args: Parameters<typeof actual.useSceneReplyEstimate>) => {
      countRender('SceneStatusBar (corps)')
      return actual.useSceneReplyEstimate(...args)
    },
  }
})
vi.mock('../../graph/GraphSaveStatusIndicator', async (importOriginal) =>
  (await import('../../../test/renderCounts')).countedModule(await importOriginal<typeof import('../../graph/GraphSaveStatusIndicator')>(), 'GraphSaveStatusIndicator'))
vi.mock('./SceneHeader', async (importOriginal) =>
  (await import('../../../test/renderCounts')).countedModule(await importOriginal<typeof import('./SceneHeader')>(), 'SceneHeader'))
vi.mock('./SceneBinder', async (importOriginal) =>
  (await import('../../../test/renderCounts')).countedModule(await importOriginal<typeof import('./SceneBinder')>(), 'SceneBinder'))
vi.mock('./SceneViewBar', async (importOriginal) =>
  (await import('../../../test/renderCounts')).countedModule(await importOriginal<typeof import('./SceneViewBar')>(), 'SceneViewBar'))
vi.mock('./SceneStatusBar', async (importOriginal) =>
  (await import('../../../test/renderCounts')).countedModule(await importOriginal<typeof import('./SceneStatusBar')>(), 'SceneStatusBar'))
vi.mock('./SceneHealthPopover', async (importOriginal) =>
  (await import('../../../test/renderCounts')).countedModule(await importOriginal<typeof import('./SceneHealthPopover')>(), 'SceneHealthPopover'))
vi.mock('./SceneModelPopover', async (importOriginal) =>
  (await import('../../../test/renderCounts')).countedModule(await importOriginal<typeof import('./SceneModelPopover')>(), 'SceneModelPopover'))
vi.mock('./SceneShortcutsPopover', async (importOriginal) =>
  (await import('../../../test/renderCounts')).countedModule(await importOriginal<typeof import('./SceneShortcutsPopover')>(), 'SceneShortcutsPopover'))
vi.mock('./SceneResumeRecorder', async (importOriginal) =>
  (await import('../../../test/renderCounts')).countedModule(await importOriginal<typeof import('./SceneResumeRecorder')>(), 'SceneResumeRecorder'))
vi.mock('./SceneFicheStatusChecker', async (importOriginal) =>
  (await import('../../../test/renderCounts')).countedModule(await importOriginal<typeof import('./SceneFicheStatusChecker')>(), 'SceneFicheStatusChecker'))
vi.mock('./SceneDrawers', async (importOriginal) =>
  (await import('../../../test/renderCounts')).countedModule(await importOriginal<typeof import('./SceneDrawers')>(), 'SceneDrawers'))
vi.mock('./SceneToastRegion', async (importOriginal) =>
  (await import('../../../test/renderCounts')).countedModule(await importOriginal<typeof import('./SceneToastRegion')>(), 'SceneToastRegion'))
vi.mock('./SceneReadOnlyNote', async (importOriginal) =>
  (await import('../../../test/renderCounts')).countedModule(await importOriginal<typeof import('./SceneReadOnlyNote')>(), 'SceneReadOnlyNote'))
vi.mock('../lot/SceneLotStatus', async (importOriginal) =>
  (await import('../../../test/renderCounts')).countedModule(await importOriginal<typeof import('../lot/SceneLotStatus')>(), 'SceneLotStatus'))
vi.mock('../slot/UnplacedTexts', async (importOriginal) =>
  (await import('../../../test/renderCounts')).countedModule(await importOriginal<typeof import('../slot/UnplacedTexts')>(), 'UnplacedTexts'))
vi.mock('../mechanics/RenameMechanicHost', async (importOriginal) =>
  (await import('../../../test/renderCounts')).countedModule(await importOriginal<typeof import('../mechanics/RenameMechanicHost')>(), 'RenameMechanicHost'))
vi.mock('../palette/ScenePalette', async (importOriginal) =>
  (await import('../../../test/renderCounts')).countedModule(await importOriginal<typeof import('../palette/ScenePalette')>(), 'ScenePalette'))
vi.mock('../SceneSheetBar', async (importOriginal) =>
  (await import('../../../test/renderCounts')).countedModule(await importOriginal<typeof import('../SceneSheetBar')>(), 'SceneSheetBar'))
vi.mock('../script/ScriptView', async (importOriginal) =>
  (await import('../../../test/renderCounts')).countedModule(await importOriginal<typeof import('../script/ScriptView')>(), 'ScriptView'))

const SHEET: SceneSheet = {
  npcs: [{ entryId: 'grish', name: 'Grish' }],
  pc: null,
  place: { entryId: 'forge', name: 'La forge' },
  brief: 'Obtenir l’épée.',
  linkedEntries: [],
}

const DOCUMENT_NODES = [
  {
    id: 'START',
    title: 'Ouverture',
    speaker: 'Grish',
    line: 'Bonjour.',
    choices: [
      { choiceId: 'c1', text: 'Qui es-tu ?', targetNode: 'n2' },
      { choiceId: 'c2', text: 'Adieu.' },
    ],
  },
  { id: 'n2', title: 'Suite', speaker: 'Grish', line: 'Un forgeron.', choices: [{ choiceId: 'c1', text: 'Et alors ?' }] },
]

function loadScene(scene: SceneSheet | null): void {
  useGraphStore.getState().resetGraph()
  useGraphStore.setState({
    documentId: 'forgeron.json',
    dialogueMetadata: { title: 'Le forgeron', filename: 'forgeron.json', node_count: 2, edge_count: 1 },
    document: { schemaVersion: '1.1.0', title: 'Le forgeron', nodes: DOCUMENT_NODES },
    layout: { nodes: {} },
    nodes: DOCUMENT_NODES.map((node, i) => ({
      id: node.id,
      type: 'dialogueNode',
      position: { x: i * 400, y: 0 },
      data: { ...node },
    })),
    edges: [],
    scene,
    hasUnsavedChanges: false,
    isSaving: false,
  })
}

function serveScenes(patch: Partial<UnityDialogueMetadata> = {}): void {
  vi.mocked(unityDialoguesAPI.listUnityDialogues).mockResolvedValue({
    dialogues: [
      {
        filename: 'forgeron.json',
        file_path: '',
        size_bytes: 0,
        modified_time: '2026-12-02T09:00:00',
        title: 'Le forgeron',
        reply_count: 2,
        ...patch,
      },
    ],
    total: 1, sample: SAMPLE_LISTING,
  })
}

let viewport: ViewportMock

async function renderScene(view: SceneView, scene: SceneSheet | null): Promise<void> {
  loadScene(scene)
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[`/scene?scene=forgeron&vue=${view}`]}>
        <Routes>
          <Route path="/scene" element={<SceneShell />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  await screen.findByTestId('scene-status-bar')
  // Lectures lancées à l'ouverture (classeur, journal, lot, modèles) arrivées.
  await act(() => new Promise((resolve) => setTimeout(resolve, 300)))
}

/** Écrit dans une réplique, comme le champ de la carte et du bloc. */
function edit(patch: Record<string, unknown>, index = 0): void {
  act(() => {
    const node = useGraphStore.getState().nodes[index]
    useGraphStore.getState().updateNode(node.id, { data: { ...node.data, ...patch } })
  })
}
const type = (line: string) => edit({ line })

/** Rendus de `run`, une fois tout arrivé. */
async function rendersOf(run: () => void): Promise<Record<string, number>> {
  resetRenderCounts()
  run()
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
  return renderCounts()
}

function save(): void {
  act(() => useGraphStore.setState({ isSaving: true }))
  act(() => {
    useGraphStore.setState({ isSaving: false, hasUnsavedChanges: false, lastSavedAt: Date.now() })
    useGraphViewStore.getState().notifyDocumentSaved({ documentId: 'forgeron.json', revision: 2 })
  })
}

beforeAll(async () => {
  await Promise.all([preloadScene(), preloadSceneExtras()])
}, 120_000)

beforeEach(() => {
  viewport = mockViewportWidth(1440)
  vi.mocked(unityDialoguesAPI.listUnityDialogues).mockClear()
  // jsdom n'a pas d'IndexedDB : le journal local le découvrirait à la première frappe.
  useJournalAvailability.setState({ available: false })
  useGraphViewStore.setState({ documentSaved: null })
  serveScenes()
  useAuthStore.setState({ user: { id: 'w', username: 'marc', role: 'writer', is_active: true }, isAuthenticated: true })
})
afterEach(() => {
  cleanup()
  viewport.restore()
  useGraphStore.getState().resetGraph()
})

describe('une frappe puis son enregistrement', () => {
  it.each([
    ['script', 'enregistrée', SHEET],
    ['graphe', 'enregistrée', SHEET],
    ['graphe', 'déduite', null],
  ] as const)('vue %s, fiche %s : seul se redessine ce qui change à l’écran', async (view, _sheet, scene) => {
    await renderScene(view, scene)
    // Le Script affiche la réplique : il suit chaque caractère.
    const script = view === 'script' ? { ScriptView: 1 } : {}

    // Première frappe : « ENREGISTRÉ » devient « ENREGISTREMENT… ».
    expect(await rendersOf(() => type('Bonjoura.'))).toEqual({ ...script, GraphSaveStatusIndicator: 1, SceneStatusBar: 1 })
    act(() => flushSceneDiagnostics())

    expect(await rendersOf(() => type('Bonjourab.'))).toEqual(script)
    expect(await rendersOf(() => act(() => flushSceneDiagnostics()))).toEqual({})
    // Un mot de plus : le compte de mots.
    expect(await rendersOf(() => type('Bonjourab, vous.'))).toEqual({ ...script, SceneStatusBar: 1 })
    act(() => flushSceneDiagnostics())

    expect(await rendersOf(save)).toEqual({ GraphSaveStatusIndicator: 1, SceneStatusBar: 1 })
  })

  it('classeur relu après l’enregistrement : lui seul se redessine', async () => {
    await renderScene('graphe', SHEET)
    type('Bonjoura.')
    serveScenes({ modified_time: '2026-12-02T10:00:00' })

    const counts = await rendersOf(save)

    expect(unityDialoguesAPI.listUnityDialogues).toHaveBeenCalledTimes(2)
    expect(counts).toEqual({ GraphSaveStatusIndicator: 1, SceneBinder: 1, SceneStatusBar: 1 })
  })

  it('une réplique vidée : la Santé, et ni l’enveloppe ni le corps de la barre', async () => {
    await renderScene('graphe', SHEET)
    type('')

    expect(await rendersOf(() => act(() => flushSceneDiagnostics()))).toEqual({ SceneHealthPopover: 1, SceneStatusBar: 1 })
  })
})

describe('ce que l’enveloppe affiche suit la scène', () => {
  it('compte de mots, suites à écrire, santé fermée puis ouverte', async () => {
    await renderScene('graphe', SHEET)
    const bar = screen.getByTestId('scene-status-bar')
    expect(within(bar).getByTestId('scene-word-count')).toHaveTextContent('9 MOTS')
    expect(within(bar).getByTestId('scene-lot-entry')).toHaveTextContent('2 SUITES À ÉCRIRE')

    type('Bonjour à vous.')
    expect(within(bar).getByTestId('scene-word-count')).toHaveTextContent('11 MOTS')

    act(() => useGraphStore.getState().addChoice('START'))
    expect(within(bar).getByTestId('scene-lot-entry')).toHaveTextContent('3 SUITES À ÉCRIRE')

    type('')
    act(() => flushSceneDiagnostics())
    const health = within(bar).getByTestId('scene-health-button')
    expect(health).toHaveTextContent('1 ERREUR')
    fireEvent.click(health)
    expect(screen.getByText('Réplique vide')).toBeInTheDocument()

    type('Bonjour.')
    act(() => flushSceneDiagnostics())
    expect(screen.queryByText('Réplique vide')).toBeNull()
    expect(health).not.toHaveTextContent('ERREUR')
  })

  it('deux graphies d’un locuteur signalées dans la fiche, puis corrigées', async () => {
    await renderScene('graphe', SHEET)
    const sheet = await screen.findByTestId('scene-sheet')
    const states = sheet.textContent

    edit({ speaker: 'GRISH' })
    expect(sheet.textContent).not.toBe(states)

    edit({ speaker: 'Grish' })
    expect(sheet.textContent).toBe(states)
  })

  it('lieu et teinte : le lavis de la zone de lecture', async () => {
    await renderScene('graphe', SHEET)
    const main = screen.getByTestId('scene-main')
    expect(main).toHaveAttribute('data-ambiance-tint')

    act(() => useGraphStore.getState().updateScene((sheet) => ({ ...sheet, place: { entryId: null, name: 'Port', tint: 'ocre' } })))
    expect(main).toHaveAttribute('data-ambiance-tint', 'ocre')

    act(() => useGraphStore.getState().updateScene((sheet) => ({ ...sheet, place: null })))
    expect(main).not.toHaveAttribute('data-ambiance-tint')
  })

  it('palette fermée pendant la frappe : ouverte, elle nomme la réplique d’aujourd’hui, puis la suit', async () => {
    await renderScene('graphe', SHEET)
    act(() => useGraphStore.setState({ selectedNodeId: 'START' }))
    edit({ title: 'Au seuil' })

    act(() => useCommandPaletteStore.getState().open())
    const palette = await screen.findByTestId('scene-palette')
    fireEvent.change(within(palette).getByTestId('scene-palette-input'), { target: { value: '>versions' } })
    expect(palette).toHaveTextContent('Au seuil')

    edit({ title: 'Devant la forge' })
    expect(palette).toHaveTextContent('Devant la forge')
    act(() => useCommandPaletteStore.getState().close())
  })

  it('« REPRENDRE » : la suite écrite et l’étape suivie, sans rendu', async () => {
    window.localStorage.clear()
    await renderScene('graphe', SHEET)
    expect(readSceneResume()?.position).toBe('réponse 01, suite à écrire')

    const counts = await rendersOf(() => {
      act(() => useScriptPathStore.getState().setPath('forgeron', [{ choiceIndex: 1 }]))
    })
    expect(readSceneResume()?.position).toBe('réponse 02, suite à écrire')
    expect(counts.SceneResumeRecorder).toBeUndefined()

    act(() => useGraphStore.getState().setChoiceIntendedEnd('START', 'c2', true))
    expect(readSceneResume()?.position).toBe('réponse 02, fin')
  })

  it('ancre du lot : la carte sélectionnée, sa première réponse ouverte, puis la fin de lecture', async () => {
    await renderScene('graphe', SHEET)
    const anchor = () => useSceneLotStore.getState().anchor
    expect(anchor()).toBeNull()

    act(() => useGraphStore.setState({ selectedNodeId: 'START' }))
    expect(anchor()).toEqual({ parentNodeId: 'START', choiceIndex: 1 })

    act(() => useGraphStore.getState().unlinkChoiceTarget('START', 'c1', ['targetNode']))
    expect(anchor()).toEqual({ parentNodeId: 'START', choiceIndex: 0 })

    fireEvent.keyDown(document.body, { key: '1', code: 'Digit1', altKey: true })
    await screen.findByTestId('script-view')
    act(() => useScriptPathStore.getState().setPath('forgeron', [{ choiceIndex: 1 }]))
    expect(anchor()).toEqual({ parentNodeId: 'START', choiceIndex: 1 })
  })
})
