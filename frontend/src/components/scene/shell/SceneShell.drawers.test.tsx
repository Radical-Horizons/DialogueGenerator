/**
 * Un seul tiroir à la fois (Contexte, Lot, Discussion, Demander, Versions), ouvert par les gestes
 * de l'auteur : celui qui arrive remplace celui qui est là, et la page reste inerte derrière lui.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { SAMPLE_LISTING } from '../../../testFixtures/sampleListing'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import * as unityDialoguesAPI from '../../../api/unityDialogues'
import { useAskStore } from '../../../store/askStore'
import { useAuthStore } from '../../../store/authStore'
import { useCommandPaletteStore } from '../../../store/commandPaletteStore'
import { useDiscussionStore } from '../../../store/discussionStore'
import { useDrawerStore } from '../../../store/drawerStore'
import { useGraphStore } from '../../../store/graphStore'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import { useSceneStatusPopoverStore } from '../../../store/sceneStatusPopoverStore'
import { mockViewportWidth, type ViewportMock } from '../../../test/mockViewportWidth'
import { SceneShell } from './SceneShell'
import { preloadScene, preloadSceneExtras } from './sceneParts'

vi.mock('../../../api/unityDialogues', () => ({ listUnityDialogues: vi.fn() }))
vi.mock('../../../api/graph', () => ({ estimateCost: vi.fn().mockRejectedValue(new Error('hors test')) }))
vi.mock('../../../api/config', () => ({ listLLMModels: vi.fn().mockResolvedValue({ models: [] }) }))
vi.mock('../../../api/collections', () => ({ listCollections: vi.fn().mockResolvedValue([]) }))
vi.mock('../../../api/editJournal', () => ({
  getEditJournal: vi.fn().mockResolvedValue({ journal: { entries: {} }, revision: 1 }),
  putEditJournal: vi.fn().mockResolvedValue({ revision: 2 }),
  putEditJournalKeepalive: vi.fn().mockResolvedValue(null),
}))
vi.mock('../../../api/sceneLots', () => ({
  previewSceneLot: vi.fn().mockReturnValue(new Promise(() => {})),
  getSceneLotForDialogue: vi.fn().mockResolvedValue(null),
}))
vi.mock('../../../api/sceneVersions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/sceneVersions')>()),
  listSceneVersions: vi.fn().mockReturnValue(new Promise(() => {})),
}))
vi.mock('../../../api/llmUsage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/llmUsage')>()),
  getDialogueCosts: vi.fn().mockResolvedValue({
    dialogue_id: 'forgeron',
    total_cost_eur: 0.01,
    node_count: 1,
    avg_cost_per_node_eur: 0.01,
    breakdown: [
      { node_id: 'START', timestamp: '', model_name: 'gpt-6.2-sol', prompt_tokens: 1, completion_tokens: 1, cost_eur: 0.01, success: true, deleted: false },
    ],
  }),
}))
vi.mock('../../../api/aiConversations', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/aiConversations')>()),
  listAIConversations: vi.fn().mockResolvedValue([]),
  previewAIConversation: vi.fn().mockReturnValue(new Promise(() => {})),
}))
vi.mock('../../graph/GraphEditor', () => ({ GraphEditor: () => <p>graphe</p> }))
vi.mock('../SceneSheetBar', () => ({ SceneSheetBar: () => <section aria-label="Fiche de scène" /> }))
// La palette, réduite à ses commandes : elle s'ouvre par-dessus un tiroir, c'est par elle qu'on en change.
vi.mock('../palette/ScenePalette', async () => {
  const { useCommandPaletteStore: store } = await import('../../../store/commandPaletteStore')
  type Command = { id: string; label: string; run: () => void }
  const ScenePalette = (props: { commands?: Command[]; trailingCommands?: Command[] }) =>
    store((s) => s.isOpen) ? (
      <ul aria-label="Commandes de la palette">
        {[...(props.commands ?? []), ...(props.trailingCommands ?? [])].map((c) => (
          <li
            key={c.id}
            data-command={c.id}
            onClick={() => {
              store.getState().close()
              c.run()
            }}
          >
            {c.label}
          </li>
        ))}
      </ul>
    ) : null
  return { ScenePalette }
})

/** Commande de la palette, si elle est offerte. */
function runCommand(id: string) {
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
  const command = within(screen.getByRole('list', { name: 'Commandes de la palette' }))
    .queryAllByRole('listitem')
    .find((item) => item.dataset.command === id)
  if (command) fireEvent.click(command)
  act(() => useCommandPaletteStore.getState().close())
}

const DRAWERS = {
  Contexte: { testId: 'scene-context-drawer', open: () => runCommand('scene.context') },
  Lot: {
    testId: 'scene-lot-drawer',
    open: () => fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true, shiftKey: true }),
  },
  Discussion: { testId: 'scene-discussion-drawer', open: () => runCommand('scene.why') },
  Demander: {
    testId: 'scene-ask-drawer',
    open: () => act(() => useAskStore.getState().open({ mode: 'gdd', text: 'Qui forge ?', screen: 'scene.script' })),
  },
  'Versions d’une réplique': { testId: 'scene-versions-drawer', open: () => runCommand('scene.versions') },
  'Versions de la scène': {
    testId: 'scene-history-drawer',
    open: () => act(() => void useDrawerStore.getState().openDrawer({ kind: 'versions', nodeId: null })),
  },
}
type DrawerName = keyof typeof DRAWERS
const NAMES = Object.keys(DRAWERS) as DrawerName[]

/** Tiroirs et fenêtres affichés, par `data-testid`. */
const dialogs = () => Array.from(document.querySelectorAll('[role="dialog"]')).map((el) => el.getAttribute('data-testid'))
/** Sous 1024 px, le classeur est un tiroir de plus. */
const BINDER = 'scene-binder-drawer'
const envelope = () => screen.getByTestId('scene-envelope')

function expectOnly(name: DrawerName, gesture: string) {
  expect(dialogs(), gesture).toEqual([DRAWERS[name].testId])
  expect(envelope().hasAttribute('inert'), `page inerte, ${gesture}`).toBe(true)
}

function expectNone(gesture: string) {
  expect(dialogs(), gesture).toEqual([])
  expect(envelope().hasAttribute('inert'), `page active, ${gesture}`).toBe(false)
}

let goTo: (href: string) => void
function Navigator() {
  goTo = useNavigate()
  return null
}

async function renderScene() {
  const view = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/scene?scene=forgeron&vue=script']}>
        <Navigator />
        <Routes>
          <Route path="/scene" element={<SceneShell />} />
          <Route path="/fiches" element={<p>Écran Fiches</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  await screen.findByTestId('scene-view-bar')
  return view
}

/** « Pourquoi ? » d'un écrivain attend que la génération de la réplique soit connue. */
const generationKnown = () => waitFor(() => expect(useDiscussionStore.getState().generated?.has('START')).toBe(true))

let viewport: ViewportMock

beforeAll(async () => {
  await Promise.all([preloadScene(), preloadSceneExtras()])
}, 120_000)

beforeEach(() => {
  viewport = mockViewportWidth(1440)
  const scene = (filename: string, title: string) => ({
    filename,
    file_path: '',
    size_bytes: 0,
    modified_time: '2026-12-02T09:00:00',
    title,
    reply_count: 1,
  })
  vi.mocked(unityDialoguesAPI.listUnityDialogues).mockResolvedValue({
    dialogues: [scene('forgeron.json', 'Le forgeron'), scene('korga.json', 'Korga')],
    total: 2, sample: SAMPLE_LISTING,
  })
  useAuthStore.setState({ user: { id: 'w', username: 'marc', role: 'writer', is_active: true }, isAuthenticated: true })
  useCommandPaletteStore.getState().close()
  useDiscussionStore.getState().reset()
  useSceneLotStore.getState().reset()
  useSceneStatusPopoverStore.getState().close()
  useGraphStore.getState().resetGraph()
  useGraphStore.setState({
    documentId: 'forgeron.json',
    document: { title: 'Forgeron', nodes: [{ id: 'START', title: 'Ouverture', speaker: 'Grish', line: 'Bonjour.', choices: [] }] },
  })
})
afterEach(() => viewport.restore())

describe('un seul tiroir à la fois', () => {
  it.each(NAMES)('%s, puis chacun des autres à sa place', async (from) => {
    await renderScene()
    await generationKnown()
    for (const to of NAMES.filter((name) => name !== from)) {
      DRAWERS[from].open()
      expectOnly(from, `${from} ouvert`)
      DRAWERS[to].open()
      expectOnly(to, `${from} puis ${to}`)
    }
    fireEvent.keyDown(document, { key: 'Escape' })
    expectNone('après ÉCHAP')
  })
})

describe('classeur en tiroir, sous 1024 px', () => {
  const openBinder = () => fireEvent.click(screen.getByTestId('scene-header-binder'))

  function expectBinderOnly(gesture: string) {
    expect(dialogs(), gesture).toEqual([BINDER])
    expect(envelope().hasAttribute('inert'), `page inerte, ${gesture}`).toBe(true)
  }

  beforeEach(() => viewport.setWidth(900))

  it.each(NAMES)('%s remplace le classeur, et le classeur le remplace', async (name) => {
    await renderScene()
    await generationKnown()
    openBinder()
    expectBinderOnly('classeur ouvert')
    DRAWERS[name].open()
    expectOnly(name, `classeur puis ${name}`)
    act(() => void useDrawerStore.getState().openDrawer({ kind: 'binder' }))
    expectBinderOnly(`${name} puis classeur`)
    fireEvent.keyDown(document, { key: 'Escape' })
    expectNone('après ÉCHAP')
  })

  it('CTRL+MAJ+↵ deux fois : le lot s’ouvre puis se ferme, le classeur ne revient pas', async () => {
    await renderScene()
    openBinder()
    DRAWERS.Lot.open()
    expectOnly('Lot', 'première fois')
    DRAWERS.Lot.open()
    expectNone('seconde fois')
  })

  it('« ? » le ferme et montre les raccourcis', async () => {
    await renderScene()
    openBinder()
    act(() => (document.activeElement as HTMLElement | null)?.blur())
    fireEvent.keyDown(window, { key: '?', shiftKey: true })
    expect(screen.queryByTestId(BINDER)).toBeNull()
    expect(useSceneStatusPopoverStore.getState().open).toBe('shortcuts')
    expect(envelope().hasAttribute('inert')).toBe(false)
  })

  it.each([
    ['en rail', 1100],
    ['ouvert', 1440],
  ])('fenêtre élargie, classeur %s : le tiroir se ferme pour de bon', async (_mode, width) => {
    await renderScene()
    openBinder()
    act(() => viewport.setWidth(width))
    expectNone('fenêtre élargie')
    expect(useDrawerStore.getState().open).toBeNull()
    expect(useDrawerStore.getState().openDrawer({ kind: 'binder' })).toBe(false)
    act(() => viewport.setWidth(900))
    expectNone('fenêtre rétrécie')
  })

  it('au téléphone, où aucun autre tiroir ne s’ouvre, il reste', async () => {
    viewport.setWidth(390)
    await renderScene()
    openBinder()
    expectBinderOnly('au téléphone')
    DRAWERS.Lot.open()
    expectBinderOnly('CTRL+MAJ+↵ refusé')
  })
})

describe('barre d’état et aide', () => {
  it.each(NAMES)('%s : « ? » le ferme et montre les raccourcis', async (name) => {
    await renderScene()
    await generationKnown()
    DRAWERS[name].open()
    // Dans le tiroir, « ? » reste au tiroir : le raccourci ne vaut que hors d'une fenêtre.
    act(() => (document.activeElement as HTMLElement | null)?.blur())
    fireEvent.keyDown(window, { key: '?', shiftKey: true })
    expect(useDrawerStore.getState().open).toBeNull()
    expect(useSceneStatusPopoverStore.getState().open).toBe('shortcuts')
    expect(screen.queryByTestId(DRAWERS[name].testId)).toBeNull()
    expect(envelope().hasAttribute('inert')).toBe(false)
  })

  it('ouvrir le Contexte ou le Lot depuis la barre ferme son popover ; un popover ferme le tiroir', async () => {
    useGraphStore.setState({
      document: {
        title: 'Forgeron',
        nodes: [{ id: 'START', title: 'Ouverture', speaker: 'Grish', line: 'Bonjour.', choices: [{ text: 'Et ensuite ?' }] }],
      },
    })
    await renderScene()
    const bar = within(screen.getByTestId('scene-status-bar'))
    const shortcuts = () => bar.getByRole('button', { name: /RACCOURCIS/ })
    for (const [name, button] of [['Contexte', 'scene-context-count'], ['Lot', 'scene-lot-entry']] as const) {
      fireEvent.click(shortcuts())
      expect(useSceneStatusPopoverStore.getState().open).toBe('shortcuts')
      fireEvent.click(bar.getByTestId(button))
      expect(useSceneStatusPopoverStore.getState().open).toBeNull()
      expectOnly(name, `${name} depuis la barre`)
      fireEvent.click(shortcuts())
      expect(screen.queryByTestId(DRAWERS[name].testId)).toBeNull()
      expect(useSceneStatusPopoverStore.getState().open).toBe('shortcuts')
      act(() => useSceneStatusPopoverStore.getState().close())
    }
  })
})

describe('ce qui ferme le tiroir', () => {
  it.each(NAMES)('%s : ÉCHAP le ferme et rend la page', async (name) => {
    await renderScene()
    await generationKnown()
    DRAWERS[name].open()
    expectOnly(name, 'ouvert')
    fireEvent.keyDown(document, { key: 'Escape' })
    expectNone('après ÉCHAP')
  })

  it.each(NAMES)('%s : changer de scène ferme les tiroirs de la scène, jamais Demander', async (name) => {
    await renderScene()
    await generationKnown()
    DRAWERS[name].open()
    act(() => goTo('/scene?scene=korga&vue=script'))
    if (name === 'Demander') expectOnly('Demander', 'autre scène')
    else expectNone('autre scène')
    act(() => goTo('/scene?scene=forgeron&vue=script'))
    if (name !== 'Demander') expectNone('de retour : le tiroir ne revient pas seul')
  })

  it.each(NAMES)('%s : quitter l’écran le ferme pour de bon', async (name) => {
    await renderScene()
    await generationKnown()
    DRAWERS[name].open()
    act(() => goTo('/fiches'))
    expect(dialogs()).toEqual([])
    act(() => goTo('/scene?scene=forgeron&vue=script'))
    await screen.findByTestId('scene-view-bar')
    expectNone('de retour')
  })

  it.each(NAMES)('%s : la fenêtre passée au téléphone le ferme pour de bon', async (name) => {
    await renderScene()
    await generationKnown()
    DRAWERS[name].open()
    act(() => viewport.setWidth(390))
    expectNone('au téléphone')
    act(() => viewport.setWidth(1440))
    expectNone('de retour au bureau')
  })
})

describe('qui ouvre quoi', () => {
  const READING: DrawerName[] = ['Discussion', 'Versions d’une réplique', 'Versions de la scène']

  async function expectOpenable(expected: DrawerName[]) {
    for (const name of NAMES) {
      DRAWERS[name].open()
      if (expected.includes(name)) expectOnly(name, `${name} permis`)
      else expectNone(`${name} refusé`)
      fireEvent.keyDown(document, { key: 'Escape' })
      expectNone(`${name} refermé`)
    }
  }

  it('invité : aucun tiroir', async () => {
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true } })
    await renderScene()
    await expectOpenable([])
  })

  it('lecteur d’une scène partagée : Discussion et Versions se lisent, ni Contexte ni Lot', async () => {
    useGraphStore.setState({ canEditDocument: false })
    await renderScene()
    await expectOpenable([...READING, 'Demander'])
  })

  it('téléphone : aucun', async () => {
    viewport.setWidth(390)
    await renderScene()
    await expectOpenable([])
  })

  it('scène pas encore chargée : Demander seul', async () => {
    useGraphStore.setState({ documentId: 'korga.json' })
    await renderScene()
    await expectOpenable(['Demander'])
  })
})
