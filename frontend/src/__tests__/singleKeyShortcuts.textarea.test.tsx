/**
 * Inventaire (story 20.14) : chaque touche seule de la table des raccourcis (`GENERAL_SHORTCUTS`),
 * tapée dans un `<textarea>`, ne fait rien à l'écran qui l'écoute ; la même touche hors champ y a
 * un effet (contrôle positif, sinon le test ne prouverait rien). Une touche seule ajoutée à la
 * table sans son cas ici fait échouer le premier test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, cleanup, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Node } from 'reactflow'
import { GENERAL_SHORTCUTS, isSingleCharacterShortcut } from '../components/shared/generalShortcuts'
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts'
import { PlayView } from '../components/scene/play/PlayView'
import { SceneLotReview } from '../components/scene/lot/SceneLotReview'
import { ContextList } from '../components/context/ContextList'
import { SceneShell } from '../components/scene/shell/SceneShell'
import { listUnityDialogues } from '../api/unityDialogues'
import { useAuthStore } from '../store/authStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { mockViewportWidth, type ViewportMock } from '../test/mockViewportWidth'
import { useGraphStore } from '../store/graphStore'
import { usePlayStore } from '../store/playStore'
import { useScriptPathStore } from '../store/scriptPathStore'
import { useCommandPaletteStore } from '../store/commandPaletteStore'
import { useSceneLotStore } from '../store/sceneLotStore'
import { useWriteSlotStore } from '../store/writeSlotStore'
import { getSceneLotForDialogue, type SceneLotJob } from '../api/sceneLots'
import { acceptNode as acceptNodeApi, rejectNode as rejectNodeApi } from '../api/graph'

vi.mock('../hooks/useMediaQuery', () => ({ useMediaQuery: () => false }))
// Enveloppe de la scène (« ? », L) : même préparation que `SceneShell.test.tsx`, graphe remplacé par un témoin.
vi.mock('../components/graph/GraphEditor', () => ({ GraphEditor: () => <div data-testid="graph-editor-stub" /> }))
vi.mock('../components/scene/SceneSheetBar', () => ({ SceneSheetBar: () => <section aria-label="Fiche de scène" /> }))
vi.mock('../components/scene/palette/ScenePalette', () => ({ ScenePalette: () => null }))
vi.mock('../api/unityDialogues', () => ({ listUnityDialogues: vi.fn(), deleteUnityDialogue: vi.fn() }))
vi.mock('../api/config', () => ({ listLLMModels: vi.fn().mockResolvedValue({ models: [] }) }))
vi.mock('../api/collections', () => ({ listCollections: vi.fn().mockResolvedValue([]) }))
vi.mock('../api/dialogueSearch', () => ({
  searchUnityDialogues: vi.fn().mockResolvedValue({ query: '', elapsed_ms: 0, document_ids: [], total: 0 }),
}))
vi.mock('../api/batchValidation', () => ({
  BATCH_VALIDATE_JOB_MIN: 20,
  batchValidateSync: vi.fn(),
  startBatchValidateJob: vi.fn(),
  getBatchValidateJob: vi.fn(),
  cancelBatchValidateJob: vi.fn(),
}))
vi.mock('../api/flags', () => ({ listFlags: vi.fn(async () => ({ flags: [], total: 0 })) }))
vi.mock('../api/gddFiches', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/gddFiches')>()),
  getTraitAxes: vi.fn(async (entryId: string) => ({ entryId, axes: [] })),
}))
vi.mock('../api/sceneLots', () => ({
  previewSceneLot: vi.fn(),
  startSceneLot: vi.fn(),
  getSceneLot: vi.fn(),
  getSceneLotForDialogue: vi.fn(),
  cancelSceneLot: vi.fn(),
  abandonSceneLot: vi.fn(),
  acknowledgeSceneLotResults: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('../api/graph', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/graph')>()),
  acceptNode: vi.fn().mockResolvedValue({}),
  rejectNode: vi.fn().mockResolvedValue({}),
  validateGraph: vi.fn().mockResolvedValue({ valid: true, errors: [], warnings: [] }),
  estimateCost: vi.fn().mockRejectedValue(new Error('hors test')),
}))
vi.mock('../api/llmUsage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/llmUsage')>()),
  postOptionKept: vi.fn().mockResolvedValue(undefined),
  markNodeDeleted: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn().mockRejectedValue(new Error('pas de layout')),
  putDocument: vi.fn().mockResolvedValue({ revision: 2 }),
  putLayout: vi.fn().mockResolvedValue({ revision: 2 }),
  putDocumentKeepalive: vi.fn(),
  putLayoutKeepalive: vi.fn(),
}))
vi.mock('../utils/graphJournal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/graphJournal')>()),
  writeJournalEntry: vi.fn().mockResolvedValue(undefined),
  acknowledgeJournal: vi.fn().mockResolvedValue(undefined),
  readJournalEntry: vi.fn().mockResolvedValue(null),
  discardJournal: vi.fn().mockResolvedValue(undefined),
}))

// ---------------------------------------------------------------------------------------------
// Frappe

function keyInit(key: string): KeyboardEventInit {
  if (/^[1-9]$/.test(key)) return { key, code: `Digit${key}` }
  if (/^[a-z]$/.test(key)) return { key, code: `Key${key.toUpperCase()}` }
  if (key === '?') return { key, code: 'Comma', shiftKey: true }
  if (key === '/') return { key, code: 'Slash' }
  return { key }
}

const flush = () =>
  act(async () => {
    for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setTimeout(resolve, 0))
  })

/** Frappe depuis un `<textarea>` focalisé, comme un auteur qui écrit. */
async function typeInTextarea(key: string) {
  const textarea = document.createElement('textarea')
  textarea.setAttribute('data-testid', 'inventory-textarea')
  document.body.append(textarea)
  textarea.focus()
  act(() => {
    fireEvent.keyDown(textarea, keyInit(key))
  })
  await flush()
  textarea.remove()
}

/** Frappe hors champ (focus sur la page). */
async function typeOutside(key: string) {
  const focused = document.activeElement as HTMLElement | null
  focused?.blur?.()
  act(() => {
    fireEvent.keyDown(document.body, keyInit(key))
  })
  await flush()
}

// ---------------------------------------------------------------------------------------------
// Écrans

interface Screen {
  /** Monte l'écran ; `observe` relit ce qu'une touche changerait (DOM et stores). */
  mount: () => Promise<{ observe: () => string }>
  /** Préparation hors champ pour que la touche ait un effet observable (ex. revenir en arrière). */
  prepare?: string[]
}

// Vue Jouer (`PlayView`, écouteur sur le document).
function dialogue(id: string, data: Record<string, unknown>): Node {
  return { id, type: 'dialogueNode', position: { x: 0, y: 0 }, data: { id, speaker: 'Grish', line: `Ligne ${id}`, ...data } }
}
const PLAY_NODES: Node[] = [
  dialogue('START', {
    choices: [
      { text: 'Répare la caravane.', targetNode: 'n-caravane' },
      { text: 'Partir.', targetNode: 'n-suite' },
    ],
  }),
  dialogue('n-caravane', { title: 'Caravane', choices: [{ text: 'Merci.', targetNode: 'n-suite' }] }),
  dialogue('n-suite', { title: 'Suite', choices: [{ text: 'Adieu.', targetNode: 'END' }] }),
]
const onOpenInGraph = vi.fn()

const playScreen: Screen = {
  mount: async () => {
    usePlayStore.getState().reset()
    useScriptPathStore.getState().reset()
    useCommandPaletteStore.getState().close()
    useGraphStore.setState({
      documentId: 'forgeron.json',
      document: { title: 'Forgeron', nodes: [] },
      nodes: PLAY_NODES,
      edges: [],
      dialogueFlagBindings: [],
      isLoading: false,
      scene: {
        npcs: [{ name: 'Grish', entryId: 'grish' }],
        pc: { name: 'L’Éthérée', entryId: 'etheree' },
        place: null,
        linkedEntries: [],
        brief: '',
        tones: [],
        authorProfileId: null,
      } as never,
    })
    const crumb = document.createElement('div')
    const tools = document.createElement('div')
    document.body.append(crumb, tools)
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const { container } = render(
      <QueryClientProvider client={client}>
        <PlayView
          sceneId="forgeron.json"
          loaded
          replyCount={3}
          crumbSlot={crumb}
          toolsSlot={tools}
          onOpenInScript={vi.fn()}
          onOpenInGraph={onOpenInGraph}
        />
      </QueryClientProvider>,
    )
    await flush()
    return {
      observe: () =>
        JSON.stringify([
          container.innerHTML,
          usePlayStore.getState(),
          useCommandPaletteStore.getState().isOpen,
          onOpenInGraph.mock.calls.length,
        ]),
    }
  },
}

// Revue en série (`SceneLotReview`, écouteur sur `window`).
const SLOTS = ['c-a', 'c-b', 'c-c'].map((choiceKey, i) => ({
  key: `START|${i}|-`,
  parent_node_id: 'START',
  choice_index: i,
  outcome: null,
  outcome_rank: null,
  level: 0,
  choice_key: choiceKey,
}))
const JOB: SceneLotJob = {
  job_id: 'lot-1',
  dialogue_id: 'forge',
  status: 'completed',
  current: 3,
  total: 3,
  detail: '',
  cancelled: false,
  created_at: '',
  slots: SLOTS,
  results: Object.fromEntries(
    SLOTS.map((slot, i) => [
      slot.key,
      {
        key: slot.key,
        status: 'ok' as const,
        response: {
          node: { id: `lot-${i}`, speaker: 'Grish', line: `Réplique ${i}.`, choices: [{ choiceId: `g${i}`, text: `Et ${i} ?` }] },
          suggested_connections: [{ from: 'START', to: `lot-${i}`, via_choice_index: i, connection_type: 'choice' }],
          parent_node_id: 'START',
        },
        call_id: `call-${i}`,
        cost_usd: 0.01,
        finished_at: new Date(2026, 11, 16, 11, 24).toISOString(),
      },
    ]),
  ),
  prompt_tokens: 0,
  completion_tokens: 0,
  estimated_cost_eur: 0,
  spent_cost_eur: 0,
}
const REVIEW_DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      title: 'Ouverture',
      speaker: 'Grish',
      line: 'Vous voilà enfin.',
      choices: [
        { choiceId: 'c-a', text: 'Réparez.', targetNode: 'END' },
        { choiceId: 'c-b', text: 'Partez.', targetNode: 'END' },
        { choiceId: 'c-c', text: 'Expliquez.', targetNode: 'END' },
      ],
    },
  ],
}

const reviewScreen: Screen = {
  mount: async () => {
    useSceneLotStore.getState().reset()
    useWriteSlotStore.getState().reset()
    await act(async () => {
      await useGraphStore.getState().loadDialogueFromRawJson(JSON.stringify(REVIEW_DOC), 'forge')
    })
    vi.mocked(getSceneLotForDialogue).mockResolvedValue(JOB)
    await act(async () => {
      await useSceneLotStore.getState().resumeForDialogue('forge')
    })
    await flush()
    act(() => useSceneLotStore.getState().openReview())
    const { container } = render(<SceneLotReview onClose={vi.fn()} />)
    await flush()
    return {
      observe: () =>
        JSON.stringify([
          container.innerHTML,
          useSceneLotStore.getState().reviewCurrent,
          vi.mocked(acceptNodeApi).mock.calls.length,
          vi.mocked(rejectNodeApi).mock.calls.length,
        ]),
    }
  },
}

// Enveloppe de la scène (`SceneShell`), vue Graphe : « ? » ouvre l'aide, L bascule la lentille.
let viewport: ViewportMock | null = null
const sceneShellScreen: Screen = {
  mount: async () => {
    viewport = mockViewportWidth(1440)
    vi.mocked(listUnityDialogues).mockResolvedValue({
      dialogues: [
        { filename: 'forgeron.json', file_path: '', size_bytes: 0, modified_time: '2026-12-02T09:00:00', title: 'Forgeron', reply_count: 3 },
      ],
      total: 1,
    } as never)
    useAuthStore.setState({ user: { id: 'w', username: 'marc', role: 'writer', is_active: true }, isAuthenticated: true })
    useGraphStore.getState().resetGraph()
    useGraphViewStore.getState().setSceneLens('texte')
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/scene?scene=forgeron&vue=graphe']}>
          <Routes>
            <Route path="/scene" element={<SceneShell />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    await screen.findByTestId('graph-editor-stub')
    // Le graphe (remplacé par le témoin) aurait chargé la scène : c'est ce qui ouvre ses raccourcis.
    act(() => useGraphStore.setState({ documentId: 'forgeron.json' }))
    await flush()
    return {
      observe: () =>
        JSON.stringify([
          screen.queryByRole('dialog', { name: 'Raccourcis' }) !== null,
          useGraphViewStore.getState().sceneLens,
        ]),
    }
  },
}

// P et W / A / S / D n'ont pas d'écouteur à eux : ce sont des entrées du registre
// (`useKeyboardShortcuts`, P de `GraphEditor`, W / A / S / D du canvas), dont la garde « champ de
// texte » est celle que ce témoin exerce. « ? » de `/` (Dashboard) passe par le même registre.
function registryScreen(key: string): Screen {
  return {
    mount: async () => {
      const handler = vi.fn()
      function Listener() {
        useKeyboardShortcuts([{ key, handler, description: 'inventaire', preventDefault: true }], [])
        return null
      }
      render(<Listener />)
      return { observe: () => String(handler.mock.calls.length) }
    },
  }
}

// Filtre du panneau de gauche (« / », `ContextList`).
const contextListScreen: Screen = {
  mount: async () => {
    render(
      <ContextList
        items={[]}
        selectedItems={[]}
        onItemClick={vi.fn()}
        onItemToggle={vi.fn()}
        selectedDetail={null}
        onSelectDetail={vi.fn()}
      />,
    )
    return { observe: () => (document.activeElement as HTMLElement | null)?.outerHTML ?? '' }
  },
}

/** Un cas par contexte et touche seule de la table. */
const CASES: Record<string, Screen> = {
  'Partout|?': sceneShellScreen,
  'Partout|/': contextListScreen,
  'Scène|p': registryScreen('p'),
  'Graphe|l': sceneShellScreen,
  'Graphe|w': registryScreen('w'),
  'Graphe|a': registryScreen('a'),
  'Graphe|s': registryScreen('s'),
  'Graphe|d': registryScreen('d'),
  'Jouer|1': playScreen,
  'Jouer|r': { ...playScreen, prepare: ['1'] },
  'Jouer|d': playScreen,
  'Jouer|j': playScreen,
  'Jouer|g': playScreen,
  'Revue en série|j': reviewScreen,
  'Revue en série|k': { ...reviewScreen, prepare: ['j'] },
  'Revue en série|g': reviewScreen,
  'Revue en série|r': reviewScreen,
}

const TABLE_CASES = GENERAL_SHORTCUTS.flatMap((entry) =>
  entry.keys.filter(isSingleCharacterShortcut).map((key) => `${entry.context}|${key}`),
)

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  viewport?.restore()
  viewport = null
  cleanup()
  document.body.innerHTML = ''
})

describe('touches seules depuis un champ de saisie (story 20.14)', () => {
  it('chaque touche seule de la table a son cas dans cet inventaire', () => {
    expect([...TABLE_CASES].sort()).toEqual(Object.keys(CASES).sort())
  })

  it.each(TABLE_CASES)('%s : sans effet depuis un <textarea>, avec effet hors champ', async (id) => {
    const key = id.split('|')[1]
    const screen = CASES[id]
    const { observe } = await screen.mount()
    for (const step of screen.prepare ?? []) await typeOutside(step)

    const before = observe()
    await typeInTextarea(key)
    expect(observe(), `${id} depuis un champ`).toBe(before)

    await typeOutside(key)
    expect(observe(), `${id} hors champ (contrôle)`).not.toBe(before)
  })
})
