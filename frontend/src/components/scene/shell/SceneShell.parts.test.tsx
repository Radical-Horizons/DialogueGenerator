/**
 * Première ouverture de chaque vue et de chaque tiroir, morceaux non téléchargés : leur attente ne
 * remonte jamais jusqu'à `GraphEditor`. Sinon React nettoie ses effets, le graphe est cru quitté et
 * un texte payé qui arrive ne se pose plus.
 */
import { Suspense, useEffect, useLayoutEffect } from 'react'
import { SAMPLE_LISTING } from '../../../testFixtures/sampleListing'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as unityDialoguesAPI from '../../../api/unityDialogues'
import { useAskStore } from '../../../store/askStore'
import { useAuthStore } from '../../../store/authStore'
import { useCommandPaletteStore } from '../../../store/commandPaletteStore'
import { useDiscussionStore } from '../../../store/discussionStore'
import { useDrawerStore } from '../../../store/drawerStore'
import { useGraphStore } from '../../../store/graphStore'
import { useRenameMechanicStore } from '../../../store/renameMechanicStore'
import { useReplyComparisonStore } from '../../../store/replyComparisonStore'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import { mockViewportWidth, type ViewportMock } from '../../../test/mockViewportWidth'
import * as sceneParts from './sceneParts'
import { SceneShell } from './SceneShell'

const effects = vi.hoisted(() => ({ log: [] as string[] }))
/** Chaque morceau attend qu'on le libère : l'attente est observée, pas supposée. */
const chunks = vi.hoisted(() => {
  const waiting = new Map<string, () => void>()
  return {
    waiting,
    stub: (exported: string) => async () => {
      await new Promise<void>((resolve) => waiting.set(exported, resolve))
      return { [exported]: () => <p>{`${exported} affiché`}</p> }
    },
  }
})

vi.mock('../../../api/unityDialogues', () => ({ listUnityDialogues: vi.fn() }))
vi.mock('../../../api/graph', () => ({ estimateCost: vi.fn().mockRejectedValue(new Error('hors test')) }))
vi.mock('../../../api/config', () => ({ listLLMModels: vi.fn().mockResolvedValue({ models: [] }) }))
vi.mock('../../../api/sceneLots', () => ({ getSceneLotForDialogue: vi.fn().mockResolvedValue(null) }))
vi.mock('../../../api/llmUsage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/llmUsage')>()),
  getDialogueCosts: vi.fn().mockResolvedValue({ breakdown: [] }),
}))
// Rien d'avance : c'est la première ouverture qui est jugée.
vi.mock('../../../utils/whenIdle', () => ({ whenIdle: () => () => undefined }))

vi.mock('../../graph/GraphEditor', () => ({
  GraphEditor: () => {
    useLayoutEffect(() => {
      effects.log.push('mise en page')
      return () => void effects.log.push('mise en page nettoyée')
    }, [])
    useEffect(() => {
      effects.log.push('monté')
      return () => void effects.log.push('démonté')
    }, [])
    return <p>graphe monté</p>
  },
}))
vi.mock('../SceneSheetBar', chunks.stub('SceneSheetBar'))
vi.mock('../script/ScriptView', chunks.stub('ScriptView'))
vi.mock('../play/PlayView', chunks.stub('PlayView'))
vi.mock('../lot/SceneLotReview', chunks.stub('SceneLotReview'))
vi.mock('../lot/SceneLotDrawer', chunks.stub('SceneLotDrawer'))
vi.mock('./SceneContextDrawer', chunks.stub('SceneContextDrawer'))
vi.mock('../discussion/DiscussionDrawer', chunks.stub('DiscussionDrawer'))
vi.mock('../discussion/AskDrawer', chunks.stub('AskDrawer'))
vi.mock('../versions/VersionsDrawer', chunks.stub('VersionsDrawer'))
vi.mock('../versions/SceneVersionsDrawer', chunks.stub('SceneVersionsDrawer'))
vi.mock('../SceneFlagsWindow', chunks.stub('SceneFlagsWindow'))
vi.mock('../mechanics/RenameMechanicWindow', chunks.stub('RenameMechanicWindow'))
vi.mock('../compare/ReplyComparisonWindow', chunks.stub('ReplyComparisonWindow'))

let viewport: ViewportMock

beforeEach(() => {
  viewport = mockViewportWidth(1440)
  vi.mocked(unityDialoguesAPI.listUnityDialogues).mockResolvedValue({
    dialogues: [
      { filename: 'forgeron.json', file_path: '', size_bytes: 0, modified_time: '2026-12-02T09:00:00', title: 'Le forgeron', reply_count: 1 },
    ],
    total: 1, sample: SAMPLE_LISTING,
  })
  useAuthStore.setState({ user: { id: 'w', username: 'marc', role: 'writer', is_active: true }, isAuthenticated: true })
  useGraphStore.getState().resetGraph()
  useGraphStore.setState({
    documentId: 'forgeron',
    dialogueMetadata: { ...useGraphStore.getState().dialogueMetadata, filename: 'forgeron.json' },
    document: { schemaVersion: '1.2.0', title: 'Le forgeron', nodes: [{ id: 'START', line: 'Bonjour.' }] },
  })
})
afterEach(() => viewport.restore())

const viewButton = (name: string) => screen.getByRole('button', { name })

it('aucune première ouverture ne démonte le graphe ni ne relance ses effets', async () => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/scene?scene=forgeron&vue=graphe']}>
        {/* Comme `App` : une frontière au-dessus de tous les écrans. */}
        <Suspense fallback={<p>écran entier en attente</p>}>
          <Routes>
            <Route path="/scene" element={<SceneShell />} />
          </Routes>
        </Suspense>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  await screen.findByText('graphe monté')
  const expected = ['mise en page', 'monté']

  const openings: Array<[part: string, open: (() => unknown) | Array<() => unknown>]> = [
    ['SceneSheetBar', () => undefined],
    ['ScriptView', () => fireEvent.click(viewButton('SCRIPT'))],
    ['PlayView', () => fireEvent.click(viewButton('JOUER'))],
    ['SceneLotReview', () => useSceneLotStore.setState({ reviewOpen: true })],
    ['SceneLotDrawer', () => useDrawerStore.getState().openDrawer({ kind: 'lot' })],
    ['SceneContextDrawer', () => fireEvent.click(screen.getByRole('button', { name: /CONTEXTE/i }))],
    ['DiscussionDrawer', () => useDiscussionStore.getState().open('START', 'writer')],
    ['AskDrawer', () => useAskStore.getState().open({ mode: 'gdd', text: 'Qui est le forgeron ?', screen: 'scene.graphe' })],
    ['VersionsDrawer', () => useDrawerStore.getState().openDrawer({ kind: 'versions', nodeId: 'START' })],
    ['SceneVersionsDrawer', () => useDrawerStore.getState().openDrawer({ kind: 'versions', nodeId: null })],
    [
      'SceneFlagsWindow',
      [
        () => useDrawerStore.getState().closeDrawer(),
        () => fireEvent.click(screen.getByTestId('scene-health-button')),
        () => fireEvent.click(screen.getByTestId('scene-health-check-flags')),
      ],
    ],
    ['RenameMechanicWindow', () => useRenameMechanicStore.getState().openRename()],
    ['ReplyComparisonWindow', () => useReplyComparisonStore.getState().openPicker('START')],
  ]
  for (const [part, open] of openings) {
    // Accolades : `act` ne doit pas recevoir la promesse d'un ouvreur asynchrone.
    for (const step of [open].flat()) {
      act(() => {
        step()
      })
    }
    await waitFor(() => expect(chunks.waiting.has(part), `${part} demandé`).toBe(true))
    expect(screen.queryByText(`${part} affiché`)).toBeNull()
    expect(effects.log, `pendant l'attente de ${part}`).toEqual(expected)
    expect(screen.queryByText('écran entier en attente')).toBeNull()
    await act(async () => chunks.waiting.get(part)?.())
    expect(await screen.findByText(`${part} affiché`)).toBeInTheDocument()
    expect(effects.log, `après ${part}`).toEqual(expected)
  }
  expect(useCommandPaletteStore.getState().isOpen).toBe(false)
})

it('chaque morceau est téléchargé d’avance, avec la scène ou une fois qu’elle est ouverte', async () => {
  const parts = Object.entries(sceneParts).filter(([, part]) => 'preload' in part)
  const spies = parts.map(([name, part]) => ({
    name,
    preload: vi.spyOn(part as { preload: () => Promise<void> }, 'preload').mockResolvedValue(undefined),
  }))
  await Promise.all([sceneParts.preloadScene(), sceneParts.preloadSceneExtras()])
  expect(spies.filter(({ preload }) => preload.mock.calls.length === 0).map(({ name }) => name)).toEqual([])
  expect(spies.map(({ name }) => name)).toContain('ReplyComparisonWindow')
  spies.forEach(({ preload }) => preload.mockRestore())
})
