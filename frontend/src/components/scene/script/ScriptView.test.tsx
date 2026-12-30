/**
 * Vue Script (story 20.6, lot A) : suivre, issue, Écrire (un CTRL+Z), invité, renvoi, noms
 * accessibles, fil replié, chargement, chemin gardé. Store du graphe réel.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useState } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import { useSceneFocusStore } from '../shell/useSceneFocus'
import { useAuthStore } from '../../../store/authStore'
import { useReplyComparisonStore } from '../../../store/replyComparisonStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { readScriptPath, scriptPathStorageKey, useScriptPathStore } from '../../../store/scriptPathStore'
import { useCommandPaletteStore } from '../../../store/commandPaletteStore'
import { useWriteSlotStore } from '../../../store/writeSlotStore'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import { flushSceneDiagnostics } from '../../../store/sceneDiagnosticsStore'
import { cancelGenerateNodeJob, createGenerateNodeJob } from '../../../api/graphGenerationJobs'
import { estimateCost } from '../../../api/graph'
import { postOptionKept } from '../../../api/llmUsage'
import { ScriptView, type ScriptViewProps } from './ScriptView'
import { toastManager } from '../../../store/toastStore'
import { SceneToastRegion } from '../shell/SceneToastRegion'
import type { SceneTier } from '../../../hooks/useSceneBinderLayout'
import { mockViewportWidth, type ViewportMock } from '../../../test/mockViewportWidth'
import { useAppearanceStore } from '../../../store/appearanceStore'
import { DEFAULT_APPEARANCE } from '../../../utils/appearance'
import { useGddImageStore } from '../../../store/gddImageStore'
import { redesignDim } from '../../../theme/redesignTokens'
import { loadScene } from '../../../testFixtures/loadScene'

const gddImageApi = vi.hoisted(() => ({
  getGddImageIndex: vi.fn(),
  getGddImageBlob: vi.fn(),
}))

vi.mock('../../../api/gddImages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/gddImages')>()),
  ...gddImageApi,
}))

vi.mock('../../../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn(),
  putDocument: vi.fn(),
  putLayout: vi.fn(),
  putDocumentKeepalive: vi.fn(),
  putLayoutKeepalive: vi.fn(),
}))

vi.mock('../../../utils/graphJournal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/graphJournal')>()),
  writeJournalEntry: vi.fn().mockResolvedValue(undefined),
  acknowledgeJournal: vi.fn().mockResolvedValue(undefined),
  readJournalEntry: vi.fn().mockResolvedValue(null),
  discardJournal: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../../../api/skillCheckCatalog', () => ({
  getSkillCheckCatalog: vi.fn().mockResolvedValue({ attributes: [], skills: [] }),
}))

vi.mock('../../../api/costs', () => ({
  getBudget: vi.fn().mockResolvedValue({ quota: 20, amount: 1, percentage: 5, remaining: 19 }),
}))

vi.mock('../../../api/graph', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/graph')>()),
  estimateCost: vi.fn().mockResolvedValue({
    prompt_tokens: 12000,
    completion_tokens: 500,
    estimated_cost_usd: 0.05,
    estimated_cost_eur: 0.05,
    provider: 'openai',
    model_id: 'gpt-6.2-sol',
  }),
}))

vi.mock('../../../api/graphGenerationJobs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/graphGenerationJobs')>()),
  createGenerateNodeJob: vi.fn().mockResolvedValue({ job_id: 'job-1', stream_url: '/jobs/job-1/stream', status: 'running' }),
  cancelGenerateNodeJob: vi.fn(),
}))

vi.mock('../../../api/llmUsage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/llmUsage')>()),
  postOptionKept: vi.fn().mockResolvedValue({ call_id: 'call-2', option_rank: 2, option_count: 2 }),
}))

/** Champ monté dans un bloc : la consigne de l'emplacement à écrire n'en est pas un. */
const blockTextbox = () =>
  screen.queryAllByRole('textbox').find((element) => !element.closest('[data-testid="script-slot"]')) ?? null

const SCENE = 'e2e-forge'

const DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      speaker: 'Grish',
      line: 'Bonjour. *Il incline sa masse.* Vous voilà.',
      choices: [
        {
          choiceId: 'c-test',
          text: 'Réparez.',
          test: 'Raison+Artisanat:12',
          testSuccessNode: 'node-a',
          testFailureNode: 'node-f',
          respectDelta: -1,
        },
        { choiceId: 'c-b', text: 'Vers B.', targetNode: 'node-b' },
        { choiceId: 'c-vide', text: '' },
      ],
    },
    {
      id: 'node-a',
      title: 'Réussite',
      speaker: 'Grish',
      line: 'Bien.',
      status: 'accepted',
      choices: [
        { choiceId: 'c-a1', text: 'Encore.' },
        { choiceId: 'c-a2', text: 'Retour.', targetNode: 'START' },
      ],
    },
    { id: 'node-f', title: 'Échec', speaker: 'Grish', line: 'Raté.', status: 'pending', choices: [{ choiceId: 'c-f1', text: 'Tant pis.' }] },
    { id: 'node-b', title: 'Branche B', speaker: 'Korga', line: 'B.', choices: [{ choiceId: 'c-b1', text: 'Fin.' }] },
  ],
}

const loadDoc = (doc: object = DOC) => loadScene(doc, SCENE)

const openInGraph = vi.fn()

function Harness({
  tier,
  loaded = true,
  replyCount = 4,
  focusActive = false,
}: {
  tier: SceneTier
  loaded?: boolean
  replyCount?: number
  focusActive?: boolean
}) {
  const [crumb, setCrumb] = useState<HTMLDivElement | null>(null)
  const [tools, setTools] = useState<HTMLDivElement | null>(null)
  const props: ScriptViewProps = {
    sceneId: SCENE,
    loaded,
    replyCount,
    tier,
    crumbSlot: crumb,
    threadSlot: tools,
    onOpenInGraph: openInGraph,
    focusActive,
  }
  return (
    <>
      <div data-testid="crumb-slot" ref={setCrumb} />
      <div data-testid="tools-slot" ref={setTools} />
      <ScriptView {...props} />
    </>
  )
}

function renderScript(
  tier: SceneTier = 'wide',
  extra: { loaded?: boolean; replyCount?: number; focusActive?: boolean } = {},
) {
  return render(
    <MemoryRouter>
      <Harness tier={tier} {...extra} />
    </MemoryRouter>,
  )
}

const block = (name: RegExp | string) => screen.getByRole('article', { name })
const blockIds = () => screen.queryAllByRole('article').map((a) => a.getAttribute('data-block'))
const docNodes = () => (useGraphStore.getState().document as { nodes: Array<Record<string, unknown>> }).nodes

function setWriter() {
  useAuthStore.setState({
    user: { id: 'w', username: 'marc', role: 'writer', is_active: true },
    isAuthenticated: true,
  })
}

describe('ScriptView (story 20.6, lot A)', () => {
  beforeEach(() => {
    window.localStorage.removeItem(scriptPathStorageKey(SCENE))
    useScriptPathStore.getState().reset()
    useGraphStore.getState().resetGraph()
    setWriter()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('déroule le chemin par défaut : réponse 01, issue RÉUSSITE ; noms accessibles, état, fil d’Ariane', async () => {
    await loadDoc()
    renderScript()
    expect(blockIds()).toEqual(['START', 'node-a'])
    expect(block('Réplique Ouverture de Grish')).toBeInTheDocument()
    const success = block('Réplique Réussite de Grish')
    expect(within(success).getByText('RÉPONSE 01 · RÉUSSITE')).toBeInTheDocument()
    expect(within(success).getByText('VALIDÉ')).toBeInTheDocument()
    expect(screen.getByTestId('script-crumb')).toHaveTextContent('START › 01 › RÉUSSITE › 01')

    const opening = block('Réplique Ouverture de Grish')
    expect(within(opening).getByText('PJ — 3 RÉPONSES')).toBeInTheDocument()
    expect(within(opening).getByText('RESPECT −1')).toBeInTheDocument()
    expect(within(opening).getByText('Réponse vide')).toBeInTheDocument()
    expect(within(opening).getByRole('button', { name: 'Suivre la réponse 03 · ▲ RÉPONSE VIDE' })).toBeInTheDocument()
    // Réponse testée suivie : l'état dit l'issue, le sélecteur est là.
    expect(within(opening).getByRole('button', { name: 'Suivre la réponse 01 · RÉUSSITE' })).toBeInTheDocument()
    const selector = within(opening).getByRole('group', { name: 'Issue du test à suivre' })
    expect(within(selector).getByRole('button', { name: 'RÉUSSITE' })).toHaveAttribute('aria-pressed', 'true')

    const slot = screen.getByRole('region', { name: 'Suite à écrire' })
    expect(within(slot).getByText('SUITE DE LA RÉPONSE 01 — À ÉCRIRE')).toBeInTheDocument()
    expect(within(slot).getByRole('button', { name: /Écrire la réplique de Grish…/ })).toBeInTheDocument()
  })

  it('suivre une autre réponse tronque le chemin et le garde (vue changée, rechargement)', async () => {
    await loadDoc()
    const view = renderScript()
    fireEvent.click(within(block('Réplique Ouverture de Grish')).getByRole('button', { name: 'Suivre la réponse 02' }))
    expect(blockIds()).toEqual(['START', 'node-b'])
    expect(within(block('Réplique Branche B de Korga')).getByText('RÉPONSE 02')).toBeInTheDocument()
    expect(JSON.parse(window.localStorage.getItem(scriptPathStorageKey(SCENE))!)).toEqual([{ choiceIndex: 1 }])

    // Changer de vue puis revenir : même chemin.
    view.unmount()
    const again = renderScript()
    expect(blockIds()).toEqual(['START', 'node-b'])
    again.unmount()

    // Recharger : relu dans le stockage.
    useScriptPathStore.getState().reset()
    renderScript()
    expect(blockIds()).toEqual(['START', 'node-b'])
  })

  it('le texte d’une réponse ne suit pas ; la marge, si', async () => {
    await loadDoc()
    renderScript()
    const opening = block('Réplique Ouverture de Grish')
    fireEvent.click(within(opening).getAllByTestId('script-response-text')[1])
    expect(blockIds()).toEqual(['START', 'node-a'])
    fireEvent.click(within(opening).getAllByTestId('script-response')[1].firstElementChild!)
    expect(blockIds()).toEqual(['START', 'node-b'])
  })

  it('issue ÉCHEC : le bloc suivant est la cible de testFailureNode, document inchangé', async () => {
    await loadDoc()
    renderScript()
    const before = JSON.stringify(useGraphStore.getState().document)
    const selector = within(block('Réplique Ouverture de Grish')).getByRole('group', { name: 'Issue du test à suivre' })
    fireEvent.click(within(selector).getByRole('button', { name: 'ÉCHEC' }))
    expect(blockIds()).toEqual(['START', 'node-f'])
    expect(within(block('Réplique Échec de Grish')).getByText('À VALIDER')).toBeInTheDocument()
    expect(JSON.stringify(useGraphStore.getState().document)).toBe(before)
    expect(useGraphStore.getState().hasUnsavedChanges).toBe(false)
  })

  it('Écrire : réplique vide reliée à la réponse, affichée dans le chemin ; un CTRL+Z la retire', async () => {
    await loadDoc()
    renderScript()
    const undoDepth = useGraphStore.getState().undoStack.length
    fireEvent.click(screen.getByRole('button', { name: /Écrire la réplique de Grish…/ }))

    const parent = docNodes().find((n) => n.id === 'node-a') as { choices: Array<{ targetNode?: string }> }
    const newId = parent.choices[0].targetNode!
    expect(newId).toMatch(/^manual-/)
    expect(docNodes().find((n) => n.id === newId)).toMatchObject({ speaker: 'Grish', line: '' })
    expect(useGraphStore.getState().undoStack.length).toBe(undoDepth + 1)
    expect(blockIds()).toEqual(['START', 'node-a', newId])
    // Story 18.5b : la réplique créée s'écrit dans son bloc, curseur posé, sans panneau.
    const created = screen.getAllByRole('article').find((a) => a.getAttribute('data-block') === newId)!
    const field = within(created).getByRole('textbox', { name: 'Réplique de Grish' })
    expect(field).toHaveFocus()
    expect(within(created).getByText('EN ÉCRITURE')).toBeInTheDocument()
    expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()

    act(() => useGraphStore.getState().undo())
    expect(docNodes().some((n) => n.id === newId)).toBe(false)
    expect(blockIds()).toEqual(['START', 'node-a'])
  })

  it('Écrire sous une issue : relie depuis la barre de test (testCriticalSuccessNode)', async () => {
    await loadDoc()
    renderScript()
    const selector = within(block('Réplique Ouverture de Grish')).getByRole('group', { name: 'Issue du test à suivre' })
    fireEvent.click(within(selector).getByRole('button', { name: 'R. CRIT' }))
    expect(screen.getByText('SUITE DE LA RÉPONSE 01 · R. CRIT — À ÉCRIRE')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Écrire la réplique de Grish…/ }))
    const start = docNodes().find((n) => n.id === 'START') as { choices: Array<Record<string, string>> }
    const newId = start.choices[0].testCriticalSuccessNode
    expect(newId).toMatch(/^manual-/)
    expect(start.choices[0].testSuccessNode).toBe('node-a')
    expect(blockIds()).toEqual(['START', newId])
  })

  it('Écrire sous une issue sans barre de test : rien n’est créé', async () => {
    await loadDoc()
    renderScript()
    const selector = within(block('Réplique Ouverture de Grish')).getByRole('group', { name: 'Issue du test à suivre' })
    fireEvent.click(within(selector).getByRole('button', { name: 'R. CRIT' }))
    act(() => useGraphStore.setState({ nodes: useGraphStore.getState().nodes.filter((n) => n.type !== 'testNode') }))
    const before = JSON.stringify(useGraphStore.getState().document)
    fireEvent.click(screen.getByRole('button', { name: /Écrire la réplique de Grish…/ }))
    expect(JSON.stringify(useGraphStore.getState().document)).toBe(before)
    expect(blockIds()).toEqual(['START'])
  })

  it('Écrire la suite directe d’une réplique sans réponses : nextNode du parent posé', async () => {
    await loadDoc({ schemaVersion: '1.1.0', nodes: [{ id: 'START', speaker: 'Grish', line: 'Seul.', nextNode: 'node-ghost' }] })
    renderScript()
    expect(screen.getByText('SUITE DE LA RÉPLIQUE — À ÉCRIRE')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Écrire la réplique de Grish…/ }))
    const newId = docNodes().find((n) => n.id === 'START')!.nextNode as string
    expect(newId).toMatch(/^manual-/)
    expect(blockIds()).toEqual(['START', newId])
  })

  it('suivre la réponse déjà suivie ne tronque pas le chemin en dessous', async () => {
    await loadDoc()
    renderScript()
    fireEvent.click(within(block('Réplique Réussite de Grish')).getByRole('button', { name: 'Suivre la réponse 02' }))
    expect(screen.getByTestId('script-return')).toBeInTheDocument()
    const opening = block('Réplique Ouverture de Grish')
    fireEvent.click(within(opening).getByRole('button', { name: 'Suivre la réponse 01 · RÉUSSITE' }))
    const selector = within(opening).getByRole('group', { name: 'Issue du test à suivre' })
    fireEvent.click(within(selector).getByRole('button', { name: 'RÉUSSITE' }))
    expect(screen.getByTestId('script-return')).toHaveTextContent('→ Ouverture')
    expect(JSON.parse(window.localStorage.getItem(scriptPathStorageKey(SCENE))!)).toEqual([
      { choiceIndex: 0, outcome: 2 },
      { choiceIndex: 1 },
    ])
  })

  it('partie jouée au-delà d’un renvoi : la réplique relue tient en une ligne, la suite s’affiche', async () => {
    await loadDoc()
    act(() =>
      useScriptPathStore
        .getState()
        .setPath(SCENE, [{ choiceIndex: 0, outcome: 2 }, { choiceIndex: 1 }, { choiceIndex: 1, revisits: 'START' }]),
    )
    renderScript()
    expect(blockIds()).toEqual(['START', 'node-a', 'node-b'])
    expect(screen.queryByTestId('script-return')).toBeNull()
    const revisit = screen.getByTestId('script-revisit')
    expect(revisit).toHaveTextContent('→ Ouverture · RÉPONSE 02')
    const scrolled = vi.fn()
    block('Réplique Ouverture de Grish').scrollIntoView = scrolled
    fireEvent.click(revisit)
    expect(scrolled).toHaveBeenCalledTimes(1)
    const thread = within(screen.getByRole('complementary', { name: 'Fil de la lecture' })).getAllByRole('listitem')
    expect(thread.map((entry) => entry.textContent)).toEqual([
      expect.stringContaining('Ouverture'),
      expect.stringContaining('Réussite'),
      expect.stringContaining('OuvertureRÉPONSE 02'),
      expect.stringContaining('Branche B'),
      expect.stringContaining('À écrire'),
    ])
  })

  it('renvoi vers une réplique déjà affichée : « → titre », sans redérouler', async () => {
    await loadDoc()
    renderScript()
    fireEvent.click(within(block('Réplique Réussite de Grish')).getByRole('button', { name: 'Suivre la réponse 02' }))
    expect(screen.getByTestId('script-return')).toHaveTextContent('→ Ouverture')
    expect(blockIds()).toEqual(['START', 'node-a'])
    expect(screen.queryByRole('region', { name: 'Suite à écrire' })).toBeNull()
  })

  it('invité : « Connexion requise », aucun bouton Écrire ; le bandeau est celui de l’enveloppe (20.10)', async () => {
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true }, isAuthenticated: true })
    await loadDoc()
    renderScript()
    // Le bandeau « LECTURE SEULE · MODE INVITÉ » est monté une fois par `SceneShell`, au-dessus des deux vues.
    expect(screen.queryByRole('note')).toBeNull()
    expect(screen.getByText('Connexion requise pour écrire la suite.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Écrire la réplique/ })).toBeNull()
  })

  it('fil : compteurs ; à 1280 px une aside, en dessous « FIL ▾ » ouvre un popover (ÉCHAP ferme, rend le focus)', async () => {
    await loadDoc()
    const view = renderScript('wide')
    const aside = screen.getByRole('complementary', { name: 'Fil de la lecture' })
    expect(within(aside).getByText('FIL — CHEMIN SUIVI')).toBeInTheDocument()
    expect(within(aside).getByText('RÉPONSE 01 SUR 3')).toBeInTheDocument()
    expect(within(aside).getByText('À écrire')).toBeInTheDocument()
    expect(within(aside).getByText('SUITE DE LA RÉPONSE 01')).toBeInTheDocument()
    const counters = within(aside).getAllByRole('definition')
    expect(counters.map((c) => c.textContent)).toEqual(['4', '18', '≈ 1 MIN', '6', '1'])
    expect(screen.queryByRole('button', { name: 'FIL ▾' })).toBeNull()
    view.unmount()

    renderScript('medium')
    expect(screen.queryByRole('complementary', { name: 'Fil de la lecture' })).toBeNull()
    const button = within(screen.getByTestId('tools-slot')).getByRole('button', { name: 'FIL ▾' })
    fireEvent.click(button)
    const dialog = screen.getByRole('dialog', { name: 'Fil de la lecture' })
    expect(within(dialog).getByText('RÉPLIQUES')).toBeInTheDocument()
    expect(button).toHaveAttribute('aria-controls', dialog.id)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Fil de la lecture' })).toBeNull()
    expect(button).toHaveFocus()

    // Choisir une ligne du fil ferme aussi le popover et rend le focus.
    fireEvent.click(button)
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Fil de la lecture' })).getByText('Réussite'))
    expect(screen.queryByRole('dialog', { name: 'Fil de la lecture' })).toBeNull()
    expect(button).toHaveFocus()
  })

  it('deux PNJ : une suite dite par l’autre locuteur s’annonce « → NOM » au lieu de « SUITE ÉCRITE » (20.10)', async () => {
    await loadDoc()
    useGraphStore.setState({
      scene: {
        npcs: [
          { name: 'Grish', entryId: null },
          { name: 'Korga', entryId: null },
        ],
        pc: null,
        place: null,
        brief: '',
        linkedEntries: [],
      } as never,
    })
    renderScript()
    const opening = block('Réplique Ouverture de Grish')
    expect(within(opening).getByText('→ KORGA')).toBeInTheDocument()
    // Même locuteur (« Retour. » vers l'ouverture de Grish) : rien ne change.
    expect(within(block('Réplique Réussite de Grish')).getByText('SUITE ÉCRITE')).toBeInTheDocument()
  })

  it('un seul PNJ : « SUITE ÉCRITE » reste', async () => {
    await loadDoc()
    useGraphStore.setState({
      scene: { npcs: [{ name: 'Grish', entryId: null }], pc: null, place: null, brief: '', linkedEntries: [] } as never,
    })
    renderScript()
    const opening = block('Réplique Ouverture de Grish')
    expect(within(opening).queryByText('→ KORGA')).toBeNull()
    expect(within(opening).getByText('SUITE ÉCRITE')).toBeInTheDocument()
  })

  it('chargement : « CHARGEMENT · n RÉPLIQUES »', () => {
    renderScript('wide', { loaded: false, replyCount: 19 })
    expect(screen.getByRole('status')).toHaveTextContent('CHARGEMENT · 19 RÉPLIQUES')
  })

  it('scène sans réplique : emplacement de la première réplique, qui crée l’ouverture', async () => {
    await loadDoc({ schemaVersion: '1.1.0', nodes: [] })
    renderScript()
    const slot = screen.getByRole('region', { name: 'Première réplique à écrire' })
    fireEvent.click(within(slot).getByRole('button', { name: /Écrire la première réplique/ }))
    expect(docNodes().map((n) => n.id)).toEqual(['START'])
    expect(blockIds()).toEqual(['START'])
    const start = screen.getAllByRole('article').find((a) => a.getAttribute('data-block') === 'START')!
    expect(within(start).getByRole('textbox', { name: /^Réplique/ })).toHaveFocus()
    expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()

    act(() => useGraphStore.getState().undo())
    expect(docNodes()).toEqual([])
    expect(screen.getByRole('region', { name: 'Première réplique à écrire' })).toBeInTheDocument()
  })

  it('scène sans réplique, fil replié : pas de « FIL ▾ »', async () => {
    await loadDoc({ schemaVersion: '1.1.0', nodes: [] })
    renderScript('medium')
    expect(screen.queryByRole('button', { name: 'FIL ▾' })).toBeNull()
  })
})

describe('ScriptView au clavier et vers le graphe (story 20.6, lot B)', () => {
  // Suites atteignables de DOC, en largeur (issues dans l'ordre É. CRIT → R. CRIT, d'où node-f
  // avant node-a) : START·01·É.CRIT, START·01·R.CRIT, START·03, node-f·01, node-a·01 (fin du
  // chemin par défaut), node-b·01.
  beforeEach(() => {
    window.localStorage.removeItem(scriptPathStorageKey(SCENE))
    useScriptPathStore.getState().reset()
    useCommandPaletteStore.setState({ isOpen: false })
    useGraphStore.getState().resetGraph()
    setWriter()
    ;(document.activeElement as HTMLElement | null)?.blur?.()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  const pressTab = (shiftKey = false) => {
    const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true })
    act(() => {
      document.dispatchEvent(event)
    })
    return event
  }
  const banner = () => screen.queryByTestId('script-tab-banner')

  it('TAB sans focus : chemin le plus court vers la suite vide suivante, bandeau k / N, halo, focus', async () => {
    await loadDoc()
    renderScript()
    expect(blockIds()).toEqual(['START', 'node-a'])
    const event = pressTab()
    expect(event.defaultPrevented).toBe(true)
    expect(blockIds()).toEqual(['START', 'node-b'])
    expect(banner()).toHaveTextContent('6 / 6')
    const slot = screen.getByTestId('script-slot')
    expect(slot).toHaveAttribute('data-tab-target', 'true')
    expect(slot).toHaveAccessibleName('Suite à écrire · 6 sur 6')
    expect(document.activeElement).toBe(slot)
    expect(screen.getByTestId('script-crumb')).toHaveTextContent('START › 02 › 01')
    expect(docNodes()).toHaveLength(4)
  })

  it('TAB enchaîne depuis l’emplacement, boucle au début ; MAJ+TAB revient', async () => {
    await loadDoc()
    renderScript()
    pressTab()
    pressTab()
    expect(blockIds()).toEqual(['START'])
    expect(banner()).toHaveTextContent('1 / 6')
    expect(screen.getByTestId('script-slot')).toHaveTextContent('RÉPONSE 01 · É. CRIT')
    pressTab()
    expect(banner()).toHaveTextContent('2 / 6')
    expect(screen.getByTestId('script-slot')).toHaveTextContent('RÉPONSE 01 · R. CRIT')
    pressTab(true)
    pressTab(true)
    expect(banner()).toHaveTextContent('6 / 6')
    pressTab(true)
    expect(blockIds()).toEqual(['START', 'node-a'])
    expect(banner()).toHaveTextContent('5 / 6')
  })

  it('TAB garde son sens natif sur un contrôle, et rien quand la palette est ouverte', async () => {
    await loadDoc()
    renderScript()
    const button = within(block('Réplique Ouverture de Grish')).getByRole('button', { name: 'Suivre la réponse 02' })
    button.focus()
    expect(pressTab().defaultPrevented).toBe(false)
    button.blur()
    useCommandPaletteStore.setState({ isOpen: true })
    expect(pressTab().defaultPrevented).toBe(false)
    expect(blockIds()).toEqual(['START', 'node-a'])
    expect(banner()).toBeNull()
  })

  it('TAB ignoré sous un popover, une fenêtre modale ou avec CTRL ; une fenêtre masquée ne compte pas', async () => {
    await loadDoc()
    renderScript('medium')
    const threadButton = within(screen.getByTestId('tools-slot')).getByRole('button', { name: 'FIL ▾' })
    fireEvent.click(threadButton)
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    expect(pressTab().defaultPrevented).toBe(false)
    fireEvent.click(threadButton)
    threadButton.blur()
    expect(screen.queryByRole('dialog')).toBeNull()
    const popover = document.createElement('div')
    popover.setAttribute('role', 'dialog')
    document.body.appendChild(popover)
    expect(pressTab().defaultPrevented).toBe(false)
    popover.style.display = 'none'
    const ctrlTab = new KeyboardEvent('keydown', { key: 'Tab', ctrlKey: true, bubbles: true, cancelable: true })
    act(() => {
      document.dispatchEvent(ctrlTab)
    })
    expect(ctrlTab.defaultPrevented).toBe(false)
    expect(banner()).toBeNull()
    expect(pressTab().defaultPrevented).toBe(true)
    expect(banner()).toHaveTextContent('6 / 6')
    popover.remove()
  })

  it('invité : TAB et CTRL+CLIC fonctionnent, ↵ n’écrit rien', async () => {
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true }, isAuthenticated: true })
    await loadDoc()
    renderScript()
    pressTab()
    expect(banner()).toHaveTextContent('6 / 6')
    fireEvent.keyDown(screen.getByTestId('script-slot'), { key: 'Enter' })
    expect(docNodes()).toHaveLength(4)
    fireEvent.click(within(block('Réplique Ouverture de Grish')).getByText('Vers B.'), { ctrlKey: true })
    expect(openInGraph).toHaveBeenCalledWith('START')
  })

  it('↵ sur l’emplacement atteint par TAB écrit la réplique', async () => {
    await loadDoc()
    renderScript()
    pressTab()
    fireEvent.keyDown(screen.getByTestId('script-slot'), { key: 'Enter' })
    expect(docNodes()).toHaveLength(5)
    expect(banner()).toBeNull()
  })

  it('suivre une autre réponse retire le bandeau', async () => {
    await loadDoc()
    renderScript()
    pressTab()
    fireEvent.click(within(block('Réplique Ouverture de Grish')).getByRole('button', { name: 'Suivre la réponse 02' }))
    expect(blockIds()).toEqual(['START', 'node-b'])
    expect(banner()).toBeNull()
  })

  it('palette « Suite vide suivante » : même saut', async () => {
    await loadDoc()
    renderScript()
    act(() => useScriptPathStore.getState().requestNextSlot())
    expect(banner()).toHaveTextContent('6 / 6')
  })

  it('flèches : réponses d’un bloc à l’autre, issues de la réponse suivie, retour aux réponses', async () => {
    await loadDoc()
    renderScript()
    const opening = block('Réplique Ouverture de Grish')
    const first = within(opening).getByRole('button', { name: 'Suivre la réponse 01' })
    first.focus()
    fireEvent.keyDown(first, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(within(opening).getByRole('button', { name: 'Suivre la réponse 02' }))
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowDown' })
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(
      within(block('Réplique Réussite de Grish')).getByRole('button', { name: 'Suivre la réponse 01' }),
    )
    first.focus()
    fireEvent.keyDown(first, { key: 'ArrowRight' })
    const group = within(opening).getByRole('group', { name: 'Issue du test à suivre' })
    expect(document.activeElement).toBe(within(group).getByRole('button', { name: 'RÉUSSITE' }))
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(within(group).getByRole('button', { name: 'ÉCHEC' }))
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(first)
    const second = within(opening).getByRole('button', { name: 'Suivre la réponse 02' })
    fireEvent.keyDown(second, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(first)
    fireEvent.keyDown(first, { key: 'ArrowRight' })
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(second)
    // Sans réponse après la dernière, la touche reste au défilement.
    const last = within(block('Réplique Réussite de Grish')).getByRole('button', { name: 'Suivre la réponse 02' })
    last.focus()
    expect(fireEvent.keyDown(last, { key: 'ArrowDown' })).toBe(true)
    expect(document.activeElement).toBe(last)
    // Les flèches déplacent le focus seulement : le chemin ne bouge pas.
    expect(blockIds()).toEqual(['START', 'node-a'])
  })

  it('CTRL+CLIC sur un bloc ouvre la réplique dans le graphe sans suivre ; pied du fil', async () => {
    await loadDoc()
    renderScript()
    const success = block('Réplique Réussite de Grish')
    fireEvent.click(within(success).getByText('Bien.'), { ctrlKey: true })
    expect(openInGraph).toHaveBeenCalledWith('node-a')
    const opening = block('Réplique Ouverture de Grish')
    const row = within(opening).getAllByTestId('script-response')[1]
    fireEvent.click(within(row).getByTestId('script-response-text').parentElement as Element, { ctrlKey: true })
    expect(openInGraph).toHaveBeenLastCalledWith('START')
    expect(blockIds()).toEqual(['START', 'node-a'])
    fireEvent.click(within(success).getByText('Bien.'))
    expect(openInGraph).toHaveBeenCalledTimes(2)
    // Sur un bouton, CTRL+CLIC garde le geste du bouton : suivre.
    fireEvent.click(within(opening).getByRole('button', { name: 'Suivre la réponse 02' }), { ctrlKey: true })
    expect(openInGraph).toHaveBeenCalledTimes(2)
    expect(blockIds()).toEqual(['START', 'node-b'])
    expect(screen.getByTestId('script-thread-keys')).toHaveTextContent(
      'TAB · SUITE VIDE SUIVANTECTRL+CLIC · OUVRIR DANS LE GRAPHE',
    )
  })

  it('lot avec des répliques À VALIDER (20.12 lot C) : TAB va à la suivante dans l’ordre du lot, MAJ+TAB revient', async () => {
    const doc = {
      ...DOC,
      nodes: DOC.nodes.map((n) => (n.id === 'node-b' ? { ...n, status: 'pending' } : n)),
    }
    await loadDoc(doc)
    const okResult = (key: string, id: string) => ({ key, status: 'ok' as const, response: { node: { id }, suggested_connections: [], parent_node_id: 'START' } })
    useSceneLotStore.setState({
      dialogueId: useGraphStore.getState().documentId,
      job: {
        job_id: 'lot-1',
        dialogue_id: SCENE,
        status: 'completed',
        current: 2,
        total: 2,
        detail: '',
        cancelled: false,
        created_at: '',
        slots: [
          { key: 'START|1|-', parent_node_id: 'START', choice_index: 1 },
          { key: 'START|0|1', parent_node_id: 'START', choice_index: 0, outcome: 'failure', outcome_rank: 1 },
        ],
        results: { 'START|1|-': okResult('START|1|-', 'node-b'), 'START|0|1': okResult('START|0|1', 'node-f') },
        prompt_tokens: 0,
        completion_tokens: 0,
        estimated_cost_eur: 0,
        spent_tokens: 0,
        spent_cost_eur: 0,
      },
    })
    renderScript()
    expect(screen.getByTestId('script-thread-keys')).toHaveTextContent('TAB · À VALIDER SUIVANTE')
    pressTab()
    expect(blockIds()).toEqual(['START', 'node-b'])
    pressTab()
    expect(blockIds()).toEqual(['START', 'node-f'])
    pressTab()
    expect(blockIds()).toEqual(['START', 'node-b'])
    pressTab(true)
    expect(blockIds()).toEqual(['START', 'node-f'])
    expect(banner()).toBeNull()

    // Plus rien à valider : TAB reprend « suite vide suivante ».
    act(() => useSceneLotStore.getState().reset())
    expect(screen.getByTestId('script-thread-keys')).toHaveTextContent('TAB · SUITE VIDE SUIVANTE')
    pressTab()
    expect(banner()).not.toBeNull()
  })

  afterEach(() => {
    useSceneLotStore.getState().reset()
  })

  function setLot(entries: Array<[key: string, nodeId: string]>) {
    useSceneLotStore.setState({
      dialogueId: useGraphStore.getState().documentId,
      job: {
        job_id: 'lot-1',
        dialogue_id: SCENE,
        status: 'completed',
        current: entries.length,
        total: entries.length,
        detail: '',
        cancelled: false,
        created_at: '',
        slots: entries.map(([key]) => ({ key, parent_node_id: key.split('|')[0], choice_index: Number(key.split('|')[1]) })),
        results: Object.fromEntries(
          entries.map(([key, id]) => [
            key,
            { key, status: 'ok' as const, response: { node: { id }, suggested_connections: [], parent_node_id: 'START' } },
          ]),
        ),
        prompt_tokens: 0,
        completion_tokens: 0,
        estimated_cost_eur: 0,
        spent_tokens: 0,
        spent_cost_eur: 0,
      },
    })
  }

  it('lot dont les répliques À VALIDER sont hors de portée du Script : TAB reste « suite vide suivante »', async () => {
    await loadDoc({
      ...DOC,
      nodes: [
        ...DOC.nodes.map((n) => (n.id === 'node-f' ? { ...n, status: 'accepted' } : n)),
        { id: 'node-x', speaker: 'Grish', line: 'Perdue.', status: 'pending', choices: [] },
      ],
    })
    setLot([['START|2|-', 'node-x']])
    renderScript()
    expect(screen.getByTestId('script-thread-keys')).toHaveTextContent('TAB · SUITE VIDE SUIVANTE')
    pressTab()
    expect(banner()).not.toBeNull()
  })

  it('TAB après une réplique gardée : la suivante dans l’ordre du lot, pas la première', async () => {
    await loadDoc({
      ...DOC,
      nodes: DOC.nodes.map((n) => (['node-a', 'node-b', 'node-f'].includes(n.id) ? { ...n, status: 'pending' } : n)),
    })
    setLot([
      ['START|0|0', 'node-a'],
      ['START|1|-', 'node-b'],
      ['START|0|1', 'node-f'],
    ])
    renderScript()
    pressTab()
    expect(blockIds()).toEqual(['START', 'node-a'])
    pressTab()
    expect(blockIds()).toEqual(['START', 'node-b'])
    act(() => {
      useGraphStore.setState({
        nodes: useGraphStore.getState().nodes.map((n) =>
          n.id === 'node-b' ? { ...n, data: { ...n.data, status: 'accepted' } } : n,
        ),
      })
    })
    pressTab()
    expect(blockIds()).toEqual(['START', 'node-f'])
  })

  it('aucune suite vide atteignable : TAB ne bouge rien', async () => {
    await loadDoc({
      schemaVersion: '1.1.0',
      nodes: [
        { id: 'START', speaker: 'Grish', line: 'Bonjour.', choices: [{ choiceId: 'c', text: 'Oui.', targetNode: 'n2' }] },
        { id: 'n2', speaker: 'Grish', line: 'Fin.', choices: [] },
      ],
    })
    renderScript()
    pressTab()
    expect(blockIds()).toEqual(['START', 'n2'])
    expect(banner()).toBeNull()
  })
})

describe('ScriptView — écrire dans le bloc (story 18.5b)', () => {
  beforeEach(() => {
    window.localStorage.removeItem(scriptPathStorageKey(SCENE))
    useScriptPathStore.getState().reset()
    useGraphStore.getState().resetGraph()
    useGraphViewStore.getState().clearNodeEditRequest()
    setWriter()
  })

  const readOf = (name: string) => within(block(name)).getByTestId('dialogue-line-read')

  it('un clic dans la réplique monte le champ, « EN ÉCRITURE » ; chaque frappe va au document', async () => {
    await loadDoc()
    renderScript()
    const success = block('Réplique Réussite de Grish')
    expect(within(success).getByText('VALIDÉ')).toBeInTheDocument()
    fireEvent.click(readOf('Réplique Réussite de Grish'))

    const field = within(success).getByRole('textbox', { name: 'Réplique de Grish' })
    expect(field).toHaveFocus()
    // Taille et interligne de l'apparence (story 20.16), 19 px et 1,6 par défaut.
    expect(field.style.fontSize).toBe('var(--dg-reading-size, 19px)')
    expect(field.style.lineHeight).toBe('var(--dg-reading-line, 1.6)')
    expect(within(success).getByText('EN ÉCRITURE')).toBeInTheDocument()
    expect(within(success).queryByText('VALIDÉ')).toBeNull()

    fireEvent.change(field, { target: { value: 'Bien joué.' } })
    expect(docNodes().find((n) => n.id === 'node-a')).toMatchObject({ line: 'Bien joué.' })

    fireEvent.keyDown(field, { key: 'Escape' })
    expect(within(success).queryByRole('textbox')).toBeNull()
    expect(within(success).getByText('Bien joué.')).toBeInTheDocument()
    expect(within(success).getByText('VALIDÉ')).toBeInTheDocument()
  })

  it('lecture : didascalie en sans-serif 15 px, comme avant le champ', async () => {
    await loadDoc()
    renderScript()
    const narration = within(block('Réplique Ouverture de Grish')).getByText('Il incline sa masse.')
    expect(narration.style.fontSize).toBe('var(--dg-reading-direction-size, 15px)')
  })

  it('CTRL+CLIC garde « ouvrir dans le graphe » et ne monte aucun champ', async () => {
    await loadDoc()
    renderScript()
    fireEvent.click(within(block('Réplique Réussite de Grish')).getByText('Bien.'), { ctrlKey: true })
    expect(openInGraph).toHaveBeenLastCalledWith('node-a')
    expect(blockTextbox()).toBeNull()
  })

  it('invité : la réplique se lit, aucun champ, aucun curseur texte', async () => {
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true }, isAuthenticated: true })
    await loadDoc()
    renderScript()
    const read = readOf('Réplique Réussite de Grish')
    expect(read.style.cursor).toBe('default')
    fireEvent.click(read)
    expect(blockTextbox()).toBeNull()
  })

  it('une demande d’édition (« Nouveau nœud », « Éditer ») ouvre le champ du bloc, curseur en fin', async () => {
    await loadDoc()
    renderScript()
    act(() => useGraphViewStore.getState().requestNodeEdit('node-a'))
    const field = within(block('Réplique Réussite de Grish')).getByRole('textbox')
    expect(field).toHaveFocus()
    expect((field as HTMLTextAreaElement).selectionStart).toBe('Bien.'.length)
    expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()
  })
})

describe('ScriptView — écrire une réponse dans le bloc (story 18.6)', () => {
  beforeEach(() => {
    window.localStorage.removeItem(scriptPathStorageKey(SCENE))
    useScriptPathStore.getState().reset()
    useGraphStore.getState().resetGraph()
    useGraphViewStore.getState().clearNodeEditRequest()
    setWriter()
  })

  const opening = () => block('Réplique Ouverture de Grish')
  const responseReads = () => within(opening()).getAllByTestId('dialogue-choice-read')
  const docChoices = () => docNodes().find((n) => n.id === 'START')!.choices as Array<Record<string, unknown>>

  it('un clic dans le texte de la réponse 02 monte son champ sans suivre ; chaque frappe va au document', async () => {
    await loadDoc()
    renderScript()
    fireEvent.click(responseReads()[1])
    expect(blockIds()).toEqual(['START', 'node-a'])

    const field = within(opening()).getByRole('textbox', { name: 'Réponse 2' }) as HTMLTextAreaElement
    expect(field).toHaveFocus()
    expect(field.value).toBe('Vers B.')
    expect(field.style.fontSize).toBe('15px')
    expect(within(opening()).getByText('EN ÉCRITURE')).toBeInTheDocument()

    fireEvent.change(field, { target: { value: 'Vers la branche B.' } })
    expect(docChoices()[1]).toEqual({ choiceId: 'c-b', text: 'Vers la branche B.', targetNode: 'node-b' })
    expect(docChoices()[0]).toMatchObject({ choiceId: 'c-test', testSuccessNode: 'node-a', testFailureNode: 'node-f' })

    fireEvent.keyDown(field, { key: 'Escape' })
    expect(within(opening()).queryByRole('textbox')).toBeNull()
    expect(within(opening()).getByText('Vers la branche B.')).toBeInTheDocument()
    expect(within(opening()).queryByText('EN ÉCRITURE')).toBeNull()
    expect(blockIds()).toEqual(['START', 'node-a'])
  })

  it('réponse testée : frappe continue, barre de test et issues intactes, chemin suivi gardé', async () => {
    await loadDoc()
    renderScript()
    const barEdges = () =>
      useGraphStore
        .getState()
        .edges.filter((e) => e.source === 'test-node-START-choice-0')
        .map((e) => e.id)
        .sort()
    const before = barEdges()
    fireEvent.click(responseReads()[0])
    const field = within(opening()).getByRole('textbox', { name: 'Réponse 1' })
    for (const value of ['R', 'Ré', 'Réparez-le.']) {
      fireEvent.change(field, { target: { value } })
      expect(barEdges()).toEqual(before)
    }
    expect(docChoices()[0]).toMatchObject({ choiceId: 'c-test', text: 'Réparez-le.', testSuccessNode: 'node-a' })
    expect(blockIds()).toEqual(['START', 'node-a'])
  })

  it('réponse vide : « ▲ RÉPONSE VIDE » relié au champ et à la lecture', async () => {
    await loadDoc()
    renderScript()
    const read = responseReads()[2]
    const describedBy = read.getAttribute('aria-describedby')!
    const description = document.getElementById(describedBy)!
    expect(description.tagName).not.toBe('BUTTON')
    expect(description.textContent).toBe('▲ RÉPONSE VIDE')
    fireEvent.click(read)
    const field = within(opening()).getByRole('textbox', { name: 'Réponse 3' })
    expect(field.getAttribute('aria-describedby')?.split(' ')).toContain(describedBy)
  })

  it('le champ ouvert d’une réponse retirée (undo, suppression) lâche « EN ÉCRITURE »', async () => {
    await loadDoc()
    renderScript()
    fireEvent.click(responseReads()[2])
    expect(within(opening()).getByText('EN ÉCRITURE')).toBeInTheDocument()

    const start = useGraphStore.getState().nodes.find((n) => n.id === 'START')!
    const choices = start.data.choices as unknown[]
    act(() => useGraphStore.getState().updateNode('START', { data: { ...start.data, choices: choices.slice(0, 2) } }))

    expect(within(opening()).queryByRole('textbox')).toBeNull()
    expect(within(opening()).queryByText('EN ÉCRITURE')).toBeNull()
  })

  it('CTRL+CLIC dans le texte d’une réponse ouvre la réplique dans le graphe, aucun champ', async () => {
    await loadDoc()
    renderScript()
    fireEvent.click(within(opening()).getByText('Vers B.'), { ctrlKey: true })
    expect(openInGraph).toHaveBeenLastCalledWith('START')
    expect(blockTextbox()).toBeNull()
  })

  it('invité : les réponses se lisent, aucun champ', async () => {
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true }, isAuthenticated: true })
    await loadDoc()
    renderScript()
    responseReads().forEach((read) => {
      expect(read).not.toHaveAttribute('role')
      fireEvent.click(read)
    })
    expect(blockTextbox()).toBeNull()
  })
})

describe('ScriptView — ajouter et supprimer une réponse dans le bloc (story 18.6, lot B)', () => {
  beforeEach(() => {
    window.localStorage.removeItem(scriptPathStorageKey(SCENE))
    useScriptPathStore.getState().reset()
    useGraphStore.getState().resetGraph()
    useGraphViewStore.getState().clearChoiceEditRequest()
    toastManager.clear()
    setWriter()
  })

  const opening = () => block('Réplique Ouverture de Grish')
  const docChoices = (id = 'START') => docNodes().find((n) => n.id === id)!.choices as Array<Record<string, unknown>> | undefined

  it('« + Réponse » sous les réponses : réponse 04 vide vers END, champ ouvert, chemin suivi gardé', async () => {
    await loadDoc()
    renderScript()
    fireEvent.click(within(opening()).getByRole('button', { name: '+ Réponse' }))
    expect(docChoices()).toHaveLength(4)
    expect(docChoices()![3]).toEqual({ choiceId: expect.stringMatching(/^choice_START_[0-9a-f]{8}$/), text: '', targetNode: 'END' })
    const field = within(opening()).getByRole('textbox', { name: 'Réponse 4' })
    expect(field).toHaveFocus()
    expect(blockIds()).toEqual(['START', 'node-a'])
  })

  it('suppression : bouton « Supprimer la réponse 02 », toast dans la région de la scène, « Annuler » rattache la suite', async () => {
    await loadDoc()
    render(<SceneToastRegion />)
    renderScript()
    const button = within(opening()).getByRole('button', { name: 'Supprimer la réponse 02' })
    expect(button.style.opacity).toBe('0')
    fireEvent.mouseEnter(button.closest('li')!)
    expect(button.style.opacity).toBe('1')
    fireEvent.click(button)

    expect(docChoices()!.map((c) => c.choiceId)).toEqual(['c-test', 'c-vide'])
    expect(docNodes().some((n) => n.id === 'node-b')).toBe(true)
    expect(blockIds()).toEqual(['START', 'node-a'])
    const toast = toastManager.getToasts().at(-1)!
    expect(toast.message).toBe('Réponse supprimée')
    // Story 20.10 : en bas de la surface d'écriture, pas dans le conteneur global.
    expect(within(screen.getByTestId('scene-toast-region')).getByText('Réponse supprimée')).toBeInTheDocument()

    act(() => toast.actions![0].action())
    expect(docChoices()![1]).toEqual({ choiceId: 'c-b', text: 'Vers B.', targetNode: 'node-b' })
  })

  it('supprimer la réponse suivie : le chemin gardé s’arrête au bloc', async () => {
    await loadDoc()
    useScriptPathStore.getState().setPath(SCENE, [{ choiceIndex: 0, outcome: 1 }, { choiceIndex: 0 }])
    renderScript()
    expect(blockIds()).toEqual(['START', 'node-f'])
    fireEvent.click(within(opening()).getByRole('button', { name: 'Supprimer la réponse 01' }))
    expect(docChoices()!.map((c) => c.choiceId)).toEqual(['c-b', 'c-vide'])
    expect(readScriptPath(SCENE)).toEqual([])
    expect(blockIds()).toEqual(['START', 'node-b'])
  })

  it('suppression au clavier : le focus passe à « + Réponse » du bloc, même sans réponse restante', async () => {
    await loadDoc({ ...DOC, nodes: [{ id: 'START', speaker: 'Grish', line: 'Seul.', choices: [{ choiceId: 'c-x', text: 'Unique.' }] }] })
    renderScript()
    const button = within(opening()).getByRole('button', { name: 'Supprimer la réponse 01' })
    button.focus()
    fireEvent.click(button)
    expect(within(opening()).getByText('AUCUNE RÉPONSE')).toBeInTheDocument()
    expect(within(opening()).getByRole('button', { name: '+ Réponse' })).toHaveFocus()
  })

  it('supprimer une réponse au-dessus de la réponse suivie : le chemin passe toujours par elle', async () => {
    await loadDoc()
    useScriptPathStore.getState().setPath(SCENE, [{ choiceIndex: 1 }, { choiceIndex: 0 }])
    renderScript()
    expect(blockIds()).toEqual(['START', 'node-b'])
    fireEvent.click(within(opening()).getByRole('button', { name: 'Supprimer la réponse 01' }))
    expect(readScriptPath(SCENE)).toEqual([{ choiceIndex: 0 }, { choiceIndex: 0 }])
    expect(blockIds()).toEqual(['START', 'node-b'])
  })

  it('supprimer une réponse sous la réponse suivie : le chemin ne bouge pas', async () => {
    await loadDoc()
    useScriptPathStore.getState().setPath(SCENE, [{ choiceIndex: 1 }])
    renderScript()
    fireEvent.click(within(opening()).getByRole('button', { name: 'Supprimer la réponse 03' }))
    expect(readScriptPath(SCENE)).toEqual([{ choiceIndex: 1 }])
    expect(blockIds()).toEqual(['START', 'node-b'])
  })

  it('« AUCUNE RÉPONSE » : « + Réponse » crée la première, qui prend la suite écrite (2a)', async () => {
    await loadDoc({
      ...DOC,
      nodes: [{ id: 'START', speaker: 'Grish', line: 'Seul.', nextNode: 'node-b' }, DOC.nodes[3]],
    })
    renderScript()
    fireEvent.click(within(opening()).getByRole('button', { name: '+ Réponse' }))
    expect(docChoices()).toEqual([{ choiceId: expect.stringMatching(/^choice_START_[0-9a-f]{8}$/), text: '', targetNode: 'node-b' }])
    expect(docNodes().find((n) => n.id === 'START')!.nextNode).toBeUndefined()
  })

  it('« AUCUNE RÉPONSE » : « SUITE → » relie la suite, qui se lit aussitôt ; délier rend l’emplacement', async () => {
    await loadDoc({ ...DOC, nodes: [{ id: 'START', speaker: 'Grish', line: 'Seul.' }, DOC.nodes[3]] })
    renderScript()
    const next = within(opening()).getByRole('button', { name: 'Suite : à écrire' })
    expect(next).toHaveTextContent('SUITE → À ÉCRIRE')
    fireEvent.click(next)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'node-b' } })
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' })
    expect(docNodes().find((n) => n.id === 'START')!.nextNode).toBe('node-b')
    expect(blockIds()).toEqual(['START', 'node-b'])
    fireEvent.click(screen.getByRole('button', { name: 'Délier la suite' }))
    expect(docNodes().find((n) => n.id === 'START')!).not.toHaveProperty('nextNode')
    expect(blockIds()).toEqual(['START'])
    expect(within(opening()).getByRole('button', { name: 'Suite : à écrire' })).toBeInTheDocument()
  })

  it('lecture seule : « AUCUNE RÉPONSE » sans bouton de suite', async () => {
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true }, isAuthenticated: true })
    await loadDoc({ ...DOC, nodes: [{ id: 'START', speaker: 'Grish', line: 'Seul.' }] })
    renderScript()
    expect(within(opening()).getByText('AUCUNE RÉPONSE')).toBeInTheDocument()
    expect(screen.queryByTestId('next-link')).toBeNull()
  })

  it('invité : ni « + Réponse » ni suppression', async () => {
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true }, isAuthenticated: true })
    await loadDoc()
    renderScript()
    expect(screen.queryByRole('button', { name: '+ Réponse' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Supprimer la réponse/ })).toBeNull()
  })
})

describe('ScriptView — locuteur et titre dans l’en-tête du bloc (story 18.7)', () => {
  beforeEach(() => {
    window.localStorage.removeItem(scriptPathStorageKey(SCENE))
    useScriptPathStore.getState().reset()
    useGraphStore.getState().resetGraph()
    openInGraph.mockClear()
    setWriter()
  })

  const opening = () => document.querySelector('[data-block="START"]') as HTMLElement
  const read = (prefix: string, host = opening()) => within(host).getByTestId(`${prefix}-read`)
  const input = () => opening().querySelector('input') as HTMLInputElement

  it('locuteur : la frappe va au document, « EN ÉCRITURE », le nom du bloc suit', async () => {
    await loadDoc()
    renderScript()
    const before = docNodes().find((n) => n.id === 'START')
    fireEvent.click(read('dialogue-speaker'))
    expect(input()).toHaveFocus()
    expect(within(opening()).getByText('EN ÉCRITURE')).toBeInTheDocument()
    fireEvent.change(input(), { target: { value: 'Uresaïr' } })
    expect(docNodes().find((n) => n.id === 'START')).toEqual({ ...before, speaker: 'Uresaïr' })
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(opening()).toHaveAccessibleName('Réplique Ouverture de Uresaïr')
    expect(within(opening()).queryByText('EN ÉCRITURE')).toBeNull()
  })

  it('titre : « Ouverture » n’est qu’un repli, le champ s’ouvre vide et n’écrit rien', async () => {
    await loadDoc()
    renderScript()
    expect(read('dialogue-title')).toHaveTextContent('Ouverture')
    const before = docNodes().find((n) => n.id === 'START')
    fireEvent.click(read('dialogue-title'))
    expect(input().value).toBe('')
    expect(docNodes().find((n) => n.id === 'START')).toEqual(before)
    fireEvent.change(input(), { target: { value: 'La forge' } })
    expect(docNodes().find((n) => n.id === 'START')).toEqual({ ...before, title: 'La forge' })
    fireEvent.keyDown(input(), { key: 'Escape' })
    expect(opening()).toHaveAccessibleName('Réplique La forge de Grish')
  })

  it('titre : sans `title`, le `displayName` s’affiche et préremplit le champ, sans rien écrire', async () => {
    await loadDoc({
      ...DOC,
      nodes: DOC.nodes.map((n) => (n.id === 'node-a' ? { ...n, title: undefined, displayName: 'Échec critique' } : n)),
    })
    renderScript()
    const before = useGraphStore.getState().document
    const host = document.querySelector('[data-block="node-a"]') as HTMLElement
    expect(read('dialogue-title', host)).toHaveTextContent('Échec critique')
    fireEvent.click(read('dialogue-title', host))
    expect(within(host).getByRole('textbox', { name: 'Titre' })).toHaveValue('Échec critique')
    expect(useGraphStore.getState().document).toBe(before)
    expect(docNodes().find((n) => n.id === 'node-a')).not.toHaveProperty('title')
  })

  it.each(['dialogue-speaker', 'dialogue-title'])('CTRL+CLIC sur %s ouvre le graphe, aucun champ', async (prefix) => {
    await loadDoc()
    renderScript()
    fireEvent.click(read(prefix), { ctrlKey: true })
    expect(openInGraph).toHaveBeenLastCalledWith('START')
    expect(blockTextbox()).toBeNull()
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('invité : nom et titre se lisent, replis compris, aucun champ', async () => {
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true }, isAuthenticated: true })
    await loadDoc()
    renderScript()
    expect(read('dialogue-title')).toHaveTextContent('Ouverture')
    for (const prefix of ['dialogue-speaker', 'dialogue-title']) {
      expect(read(prefix)).not.toHaveAttribute('role')
      fireEvent.click(read(prefix))
    }
    expect(input()).toBeNull()
  })
})

describe('ScriptView — fin voulue (story 20.8 lot B)', () => {
  beforeEach(() => {
    window.localStorage.removeItem(scriptPathStorageKey(SCENE))
    useScriptPathStore.getState().reset()
    useGraphStore.getState().resetGraph()
    toastManager.clear()
    setWriter()
  })

  const reached = () => block('Réplique Réussite de Grish')
  const docChoice = (id: string, index: number) =>
    (docNodes().find((n) => n.id === id)!.choices as Array<Record<string, unknown>>)[index]

  it('« ■ Fin » pose la fin : puce « ■ FIN » au lieu de « SUITE À ÉCRIRE », un CTRL+Z la retire', async () => {
    await loadDoc()
    renderScript()
    expect(within(reached()).queryByRole('button', { name: 'Fin : terminer la scène sur la réponse 02' })).toBeNull()
    fireEvent.click(within(reached()).getByRole('button', { name: 'Fin : terminer la scène sur la réponse 01' }))
    expect(docChoice('node-a', 0)).toMatchObject({ intendedEnd: true, targetNode: 'END' })
    expect(within(reached()).getByTestId('intended-end-chip')).toHaveTextContent('■ FIN')
    expect(within(reached()).queryByRole('button', { name: /Suivre la réponse 01 · / })).toBeNull()
    act(() => useGraphStore.getState().undo())
    expect(docChoice('node-a', 0).intendedEnd).toBeUndefined()
    expect(within(reached()).getByRole('button', { name: /Suivre la réponse 01 · SUITE À ÉCRIRE/ })).toBeInTheDocument()
  })

  it('un clic sur « ■ FIN » retire la fin', async () => {
    await loadDoc()
    renderScript()
    fireEvent.click(within(reached()).getByRole('button', { name: 'Fin : terminer la scène sur la réponse 01' }))
    fireEvent.click(within(reached()).getByRole('button', { name: 'Retirer la fin de la réponse 01' }))
    expect(docChoice('node-a', 0).intendedEnd).toBeUndefined()
    expect(docChoice('node-a', 0).targetNode).toBe('END')
  })

  it('invité : la puce se lit, aucun bouton de fin', async () => {
    const doc = structuredClone(DOC)
    ;(doc.nodes[1].choices![0] as Record<string, unknown>).intendedEnd = true
    ;(doc.nodes[1].choices![0] as Record<string, unknown>).targetNode = 'END'
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true }, isAuthenticated: true })
    await loadDoc(doc)
    renderScript()
    expect(within(reached()).getByTestId('intended-end-chip').tagName).toBe('SPAN')
    expect(screen.queryByRole('button', { name: /terminer la scène|Retirer la fin/ })).toBeNull()
  })
})

describe('ScriptView — chaîne de champs du bloc (story 18.9)', () => {
  beforeEach(() => {
    window.localStorage.removeItem(scriptPathStorageKey(SCENE))
    useScriptPathStore.getState().reset()
    useCommandPaletteStore.setState({ isOpen: false })
    useGraphStore.getState().resetGraph()
    setWriter()
  })

  const opening = () => document.querySelector('[data-block="START"]') as HTMLElement
  const focused = () => document.activeElement as HTMLElement
  const tab = (shiftKey = false) => fireEvent.keyDown(focused(), { key: 'Tab', shiftKey })

  it('TAB dans un champ ouvert : même ordre que la carte, jusqu’à « + Réponse »', async () => {
    await loadDoc()
    renderScript()
    fireEvent.click(within(opening()).getByTestId('dialogue-speaker-read'))
    expect(focused()).toHaveAccessibleName('Locuteur')
    const names: string[] = []
    for (let step = 0; step < 13; step += 1) {
      expect(tab()).toBe(false)
      names.push(focused().getAttribute('aria-label') ?? focused().textContent ?? '')
    }
    expect(names).toEqual([
      'Titre',
      'Réplique de Grish',
      'Réponse 1',
      'TEST ARTISANAT · DD 12',
      'RESPECT −1',
      'Ajouter une mécanique',
      'Supprimer la réponse 01',
      'Réponse 2',
      'Ajouter une mécanique',
      'Supprimer la réponse 02',
      'Réponse 3',
      'Fin : terminer la scène sur la réponse 03',
      'Supprimer la réponse 03',
    ])
    tab()
    expect(focused()).toHaveTextContent('+ Réponse')
    // Un champ atteint s'ouvre curseur en fin.
    tab(true)
    tab(true)
    tab(true)
    expect(focused()).toHaveAccessibleName('Réponse 3')
    expect(opening().querySelectorAll('input, textarea')).toHaveLength(1)
  })

  it('au-delà des bouts de la chaîne, TAB garde le sens du Script : suite vide suivante', async () => {
    await loadDoc()
    renderScript()
    within(opening()).getByTestId('script-add-choice').focus()
    expect(tab()).toBe(false)
    expect(screen.getByTestId('script-slot')).toHaveFocus()
    expect(screen.getByTestId('script-tab-banner')).toBeInTheDocument()
  })

  it('MAJ+TAB dans le locuteur ouvert : suite vide précédente', async () => {
    await loadDoc()
    renderScript()
    fireEvent.click(within(opening()).getByTestId('dialogue-speaker-read'))
    expect(tab(true)).toBe(false)
    expect(screen.getByTestId('script-slot')).toHaveFocus()
  })

  it('sur une lecture focalisée, TAB reste natif ; ESPACE ouvre le champ ; ÉCHAP rend le focus à la lecture', async () => {
    await loadDoc()
    renderScript()
    const read = within(opening()).getByTestId('dialogue-line-read')
    read.focus()
    expect(tab()).toBe(true)
    fireEvent.keyDown(read, { key: ' ' })
    const field = focused() as HTMLTextAreaElement
    expect(field).toHaveAccessibleName('Réplique de Grish')
    expect(field.selectionStart).toBe(field.value.length)
    fireEvent.keyDown(field, { key: 'Escape' })
    expect(within(opening()).getByTestId('dialogue-line-read')).toHaveFocus()
  })
})

describe('ScriptView — puces et popover de mécaniques (story 20.9 lot A)', () => {
  beforeEach(() => {
    window.localStorage.removeItem(scriptPathStorageKey(SCENE))
    useScriptPathStore.getState().reset()
    useGraphStore.getState().resetGraph()
    useGraphViewStore.setState({ mechanicsPopover: null })
    setWriter()
  })

  const opening = () => block('Réplique Ouverture de Grish')
  const popover = () => screen.queryByRole('dialog', { name: 'Mécaniques de la réponse' })
  const startChoice = (index: number) =>
    (docNodes().find((n) => n.id === 'START')!.choices as Array<Record<string, unknown>>)[index]

  it('puces de 24 px en boutons, « + » sur toute réponse non vide', async () => {
    await loadDoc()
    renderScript()
    const chips = within(opening()).getAllByTestId('mechanic-chip')
    expect(chips.map((c) => [c.tagName, c.textContent, c.style.height])).toEqual([
      ['BUTTON', 'TEST ARTISANAT · DD 12', '24px'],
      ['BUTTON', 'RESPECT −1', '24px'],
    ])
    expect(within(opening()).getAllByRole('button', { name: 'Ajouter une mécanique' })).toHaveLength(2)
  })

  it('« + » d’une autre réponse : popover ouvert sans suivre la réponse ; Respect +1 écrit, ÉCHAP rend le focus', async () => {
    await loadDoc()
    renderScript()
    const add = within(opening()).getAllByRole('button', { name: 'Ajouter une mécanique' })[1]
    fireEvent.click(add)
    expect(popover()).toHaveTextContent('Mécaniques — réponse 02, Ouverture')
    expect(blockIds()).toEqual(['START', 'node-a'])
    fireEvent.click(within(popover()!).getByRole('button', { name: 'Ajouter : Respect' }))
    fireEvent.change(within(popover()!).getByRole('spinbutton', { name: 'Respect' }), { target: { value: '1' } })
    expect(startChoice(1).respectDelta).toBe(1)
    expect(within(opening()).getByRole('button', { name: 'RESPECT +1' })).toBeInTheDocument()
    fireEvent.keyDown(within(popover()!).getByRole('spinbutton', { name: 'Respect' }), { key: 'Escape' })
    expect(popover()).toBeNull()
    expect(add).toHaveFocus()
  })

  it('la puce de test ouvre le popover, test en tête', async () => {
    await loadDoc()
    renderScript()
    fireEvent.click(within(opening()).getByRole('button', { name: 'TEST ARTISANAT · DD 12' }))
    expect(within(popover()!).getByTestId('choice-mechanics-test')).toBeInTheDocument()
    expect(popover()).toHaveTextContent('4 ISSUES · CHACUNE SA SUITE')
  })

  it('invité : puces en texte, ni « + » ni popover', async () => {
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true }, isAuthenticated: true })
    await loadDoc()
    renderScript()
    expect(within(opening()).getAllByTestId('mechanic-chip').map((c) => c.tagName)).toEqual(['SPAN', 'SPAN'])
    expect(screen.queryByRole('button', { name: 'Ajouter une mécanique' })).toBeNull()
  })
})

describe('ScriptView — emplacement à écrire et génération diffusée (story 20.11 lot B)', () => {
  class FakeEventSource {
    static readonly CLOSED = 2
    static last: FakeEventSource | null = null
    readyState = 1
    onopen: (() => void) | null = null
    onmessage: ((event: { data: string }) => void) | null = null
    onerror: (() => void) | null = null
    constructor(readonly url: string) {
      FakeEventSource.last = this
    }
    addEventListener() {}
    close() {
      this.readyState = 2
    }
    emit(data: Record<string, unknown>) {
      this.onmessage?.({ data: JSON.stringify(data) })
    }
  }

  const LEAF = {
    schemaVersion: '1.1.0',
    nodes: [{ id: 'START', speaker: 'Grish', line: 'Bonjour.', choices: [{ choiceId: 'c-a', text: 'Partez.', targetNode: 'END' }] }],
  }

  beforeEach(() => {
    window.localStorage.removeItem(scriptPathStorageKey(SCENE))
    useScriptPathStore.getState().reset()
    useWriteSlotStore.getState().reset()
    useGraphStore.getState().resetGraph()
    vi.stubGlobal('EventSource', FakeEventSource)
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => setTimeout(callback, 0))
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id))
    setWriter()
  })

  afterEach(() => {
    useWriteSlotStore.getState().reset()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('CTRL+↵ deux fois : un job, la réplique s’écrit en direct, puis arrive reliée, À VALIDER, teintée, coût réel', async () => {
    await loadDoc(LEAF)
    renderScript()
    const consigne = screen.getByTestId('write-slot-instructions')
    fireEvent.change(consigne, { target: { value: 'Il refuse.' } })
    await act(async () => {
      fireEvent.keyDown(consigne, { key: 'Enter', ctrlKey: true })
      fireEvent.keyDown(consigne, { key: 'Enter', ctrlKey: true })
    })
    await vi.waitFor(() => expect(FakeEventSource.last).not.toBeNull())
    expect(createGenerateNodeJob).toHaveBeenCalledTimes(1)
    expect(vi.mocked(createGenerateNodeJob).mock.calls[0][0].user_instructions).toContain('Il refuse.')

    await act(async () => {
      FakeEventSource.last?.emit({ type: 'draft', draft: { title: '', line: 'Je reste', choices: [] }, cost_engaged_usd: 0.004, received_tokens: 30 })
      await new Promise((resolve) => setTimeout(resolve, 5))
    })
    expect(screen.getByTestId('write-slot-draft')).toHaveTextContent('Je reste')
    expect(screen.getByTestId('script-slot')).toHaveTextContent('EN ÉCRITURE')

    await act(async () => {
      FakeEventSource.last?.emit({
        type: 'complete',
        cost_usd: 0.02,
        received_tokens: 120,
        result: {
          node: { id: 'node-gen', speaker: 'Grish', line: 'Je reste ici.', choices: [{ choiceId: 'g0', text: 'Bien.' }] },
          suggested_connections: [{ from: 'START', to: 'node-gen', via_choice_index: 0, connection_type: 'choice' }],
          parent_node_id: 'START',
        },
      })
    })
    await vi.waitFor(() => expect(blockIds()).toEqual(['START', 'node-gen']))
    const created = screen.getAllByRole('article')[1]
    // Lot C : la réplique reçue est une proposition à une option.
    expect(within(created).getByText('PROPOSITION')).toBeInTheDocument()
    expect(within(created).queryByTestId('reply-options-nav')).toBeNull()
    expect(created.querySelector('[data-generated]')).not.toBeNull()
    expect(within(created).getByTestId('script-generated-cost').textContent).toMatch(/GÉNÉRÉ EN \d+ S · 0,02\s\$/)
    expect(within(created).getByText('Bien.').closest('[data-generated]')).not.toBeNull()
    act(() => useGraphStore.getState().updateChoiceText('node-gen', 'g0', 'Bien, alors.'))
    expect(within(screen.getAllByRole('article')[1]).getByText('Bien, alors.').closest('[data-generated]')).toBeNull()
    expect(within(screen.getAllByRole('article')[1]).getByTestId('script-generated-cost')).toBeInTheDocument()
    expect(JSON.stringify(useGraphStore.getState().document)).not.toContain('Il refuse.')
  })
})

describe('ScriptView — options sur place (story 20.11 lot C)', () => {
  class FakeEventSource {
    static readonly CLOSED = 2
    static last: FakeEventSource | null = null
    readyState = 1
    onopen: (() => void) | null = null
    onmessage: ((event: { data: string }) => void) | null = null
    onerror: (() => void) | null = null
    constructor(readonly url: string) {
      FakeEventSource.last = this
    }
    addEventListener() {}
    close() {
      this.readyState = 2
    }
    emit(data: Record<string, unknown>) {
      this.onmessage?.({ data: JSON.stringify(data) })
    }
  }

  const LEAF = {
    schemaVersion: '1.1.0',
    nodes: [{ id: 'START', speaker: 'Grish', line: 'Bonjour.', choices: [{ choiceId: 'c-a', text: 'Partez.', targetNode: 'END' }] }],
  }

  const complete = async (line: string, callId: string) => {
    await act(async () => {
      FakeEventSource.last?.emit({
        type: 'complete',
        cost_usd: 0.02,
        call_id: callId,
        result: {
          node: { id: 'node-gen', speaker: 'Grish', line, choices: [{ choiceId: 'g0', text: 'Bien.' }] },
          suggested_connections: [{ from: 'START', to: 'node-gen', via_choice_index: 0, connection_type: 'choice' }],
          parent_node_id: 'START',
        },
      })
      await new Promise((resolve) => setTimeout(resolve, 5))
    })
  }

  const generated = () => screen.getAllByRole('article').find((a) => a.getAttribute('data-block') === 'node-gen')!
  const lineOf = () => useGraphStore.getState().nodes.find((n) => n.id === 'node-gen')?.data?.line

  /** Réplique reçue par l'emplacement, puis une variante : deux options. */
  async function twoOptions() {
    await loadDoc(LEAF)
    renderScript()
    await act(async () => {
      fireEvent.keyDown(screen.getByTestId('write-slot-instructions'), { key: 'Enter', ctrlKey: true })
    })
    await vi.waitFor(() => expect(FakeEventSource.last).not.toBeNull())
    await complete('Je reste ici.', 'call-1')
    await vi.waitFor(() => expect(blockIds()).toEqual(['START', 'node-gen']))
    await act(async () => {
      fireEvent.click(within(generated()).getByTestId('reply-option-variant'))
    })
    await vi.waitFor(() => expect(createGenerateNodeJob).toHaveBeenCalledTimes(2))
    expect(within(generated()).getByTestId('reply-variant-job')).toHaveTextContent('VARIANTE EN ÉCRITURE')
    await complete('Je pars.', 'call-2')
    await vi.waitFor(() => expect(within(generated()).getByTestId('reply-options-counter')).toHaveTextContent('OPTION 2 SUR 2'))
  }

  beforeEach(() => {
    FakeEventSource.last = null
    window.localStorage.removeItem(scriptPathStorageKey(SCENE))
    useScriptPathStore.getState().reset()
    useWriteSlotStore.getState().reset()
    useGraphStore.getState().resetGraph()
    vi.stubGlobal('EventSource', FakeEventSource)
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => setTimeout(callback, 0))
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id))
    setWriter()
  })

  afterEach(() => {
    useWriteSlotStore.getState().reset()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('état OPTIONS : PROPOSITION, compteur, légende, actions, pied d’estimation ; Variante → OPTION 2 SUR 2', async () => {
    await twoOptions()
    const article = generated()
    expect(within(article).getByText('PROPOSITION')).toBeInTheDocument()
    expect(within(article).getByText('TEXTE GÉNÉRÉ — S’ÉCLAIRCIT DÈS LA PREMIÈRE RETOUCHE')).toBeInTheDocument()
    expect(within(article).getByTestId('reply-option-keep')).toHaveTextContent('Garder')
    expect(within(article).getByTestId('reply-option-keep').style.height).toBe('32px')
    expect(within(article).getByTestId('reply-options-footer')).toHaveTextContent('ÉCHAP REPLIE SANS REJETER · CTRL+Z RETIRE TOUT')
    expect(within(article).getByRole('button', { name: 'Afficher l’option 2' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(article).getByTestId('reply-options-compare')).toHaveTextContent('comparer les 2 côte à côte ›')
    expect(lineOf()).toBe('Je pars.')

    fireEvent.click(within(article).getByRole('button', { name: 'Option précédente' }))
    expect(within(generated()).getByTestId('reply-options-counter')).toHaveTextContent('OPTION 1 SUR 2')
    expect(lineOf()).toBe('Je reste ici.')
  })

  it('côte à côte : dit quelles fiches de la scène chaque option cite, sans compter le locuteur', async () => {
    await twoOptions()
    const { speaker } = useGraphStore.getState().nodes.find((node) => node.id === 'node-gen')?.data ?? {}
    act(() =>
      useGraphStore.setState({
        scene: {
          npcs: [{ name: speaker as string, entryId: null }],
          pc: null,
          place: { name: 'La Forge', entryId: null },
          linkedEntries: [],
          brief: '',
        },
      }),
    )
    act(() => useGraphStore.getState().updateNode('node-gen', { data: { line: 'Je pars de la forge.' } }))
    fireEvent.click(within(generated()).getByTestId('reply-options-compare'))
    const dialog = screen.getByTestId('reply-options-compare-dialog')
    expect(within(dialog).getAllByText('La Forge')).toHaveLength(1)
    expect(within(dialog).getAllByText('1 ENVOYÉE SANS USAGE')).toHaveLength(1)
  })

  it('la réplique reçue prend le focus resté libre ; ← → passent d’une option à l’autre, hors d’un champ', async () => {
    await loadDoc(LEAF)
    renderScript()
    await act(async () => {
      screen.getByTestId('write-slot-instructions').focus()
      fireEvent.keyDown(document.activeElement!, { key: 'Enter', ctrlKey: true })
    })
    await vi.waitFor(() => expect(FakeEventSource.last).not.toBeNull())
    expect(screen.getByTestId('script-slot')).toHaveFocus()
    await complete('Je reste ici.', 'call-1')
    await vi.waitFor(() => expect(generated()).toHaveFocus())

    await act(async () => void useWriteSlotStore.getState().variant('node-gen'))
    await complete('Je pars.', 'call-2')
    await vi.waitFor(() => expect(lineOf()).toBe('Je pars.'))
    fireEvent.keyDown(generated(), { key: 'ArrowLeft' })
    expect(lineOf()).toBe('Je reste ici.')
    fireEvent.keyDown(within(generated()).getByTestId('reply-option-retry'), { key: 'ArrowRight' })
    expect(lineOf()).toBe('Je pars.')
    fireEvent.keyDown(within(generated()).getAllByTestId('script-response')[0], { key: 'ArrowLeft' })
    fireEvent.click(within(generated()).getByRole('button', { name: 'Consigne' }))
    fireEvent.keyDown(screen.getByTestId('redo-instructions'), { key: 'ArrowLeft' })
    expect(lineOf()).toBe('Je pars.')
  })

  it('réplique reçue pendant une frappe ailleurs : le focus ne bouge pas', async () => {
    await loadDoc(LEAF)
    renderScript()
    await act(async () => {
      fireEvent.keyDown(screen.getByTestId('write-slot-instructions'), { key: 'Enter', ctrlKey: true })
    })
    await vi.waitFor(() => expect(FakeEventSource.last).not.toBeNull())
    const field = document.body.appendChild(document.createElement('textarea'))
    field.focus()
    await complete('Je reste ici.', 'call-1')
    await vi.waitFor(() => expect(generated()).toBeDefined())
    expect(field).toHaveFocus()
    field.remove()
  })

  it('ÉCHAP hors champ replie sans rejeter ; ↵ rouvre ; ↵ garde l’option affichée', async () => {
    await twoOptions()
    fireEvent.keyDown(generated(), { key: 'Escape' })
    expect(within(generated()).getByTestId('reply-options-folded')).toHaveTextContent('2 OPTIONS REPLIÉES · GARDÉES')
    expect(within(generated()).queryByTestId('reply-options-counter')).toBeNull()
    expect(lineOf()).toBe('Je pars.')

    fireEvent.keyDown(generated(), { key: 'Enter' })
    expect(within(generated()).getByTestId('reply-options-counter')).toHaveTextContent('OPTION 2 SUR 2')

    const acceptNode = vi.fn().mockResolvedValue(undefined)
    const realAccept = useGraphStore.getState().acceptNode
    useGraphStore.setState({ acceptNode })
    try {
      await act(async () => {
        fireEvent.keyDown(generated(), { key: 'Enter' })
      })
      expect(acceptNode).toHaveBeenCalledWith('node-gen')
      expect(postOptionKept).toHaveBeenCalledWith('call-2', {
        dialogue_id: SCENE,
        node_id: 'node-gen',
        option_rank: 2,
        option_count: 2,
      })
      expect(within(generated()).queryByTestId('reply-options-counter')).toBeNull()
    } finally {
      useGraphStore.setState({ acceptNode: realAccept })
    }
  })

  it('comparer côte à côte : la vue 2b en dialogue ; Retenir affiche l’option', async () => {
    await twoOptions()
    fireEvent.click(within(generated()).getByTestId('reply-options-compare'))
    const dialog = screen.getByRole('dialog', { name: 'Comparer les 2 options' })
    expect(within(dialog).getByTestId('options-columns')).toBeInTheDocument()
    fireEvent.click(within(dialog).getByTestId('option-retain-0'))
    expect(lineOf()).toBe('Je reste ici.')
    expect(within(generated()).getByTestId('reply-options-counter')).toHaveTextContent('OPTION 1 SUR 2')
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Comparer les 2 options' })).toBeNull()
  })

  it('invité : aucune action d’option', async () => {
    await twoOptions()
    act(() => useAuthStore.setState({ user: { id: 'g', username: 'invité', role: 'guest' } as never }))
    expect(within(generated()).queryByTestId('reply-options-counter')).toBeNull()
    expect(within(generated()).queryByTestId('reply-option-keep')).toBeNull()
    expect(within(generated()).queryByText('PROPOSITION')).toBeNull()
    expect(within(generated()).queryByTestId('script-generated-cost')).toBeNull()
  })

  it('CTRL+Z après les options : la réplique et ses options disparaissent', async () => {
    await twoOptions()
    act(() => useGraphStore.getState().undo())
    expect(blockIds()).toEqual(['START'])
    expect(screen.queryByTestId('reply-options-counter')).toBeNull()
  })

  it('ÉCHAP pendant « VARIANTE EN ÉCRITURE » : interrompt la variante, ne replie pas', async () => {
    await twoOptions()
    vi.mocked(cancelGenerateNodeJob).mockResolvedValue({ success: true } as never)
    await act(async () => {
      fireEvent.click(within(generated()).getByTestId('reply-option-variant'))
    })
    await vi.waitFor(() => expect(within(generated()).getByTestId('reply-variant-job')).toHaveTextContent('VARIANTE EN ÉCRITURE'))
    await act(async () => {
      fireEvent.keyDown(generated(), { key: 'Escape' })
    })
    expect(cancelGenerateNodeJob).toHaveBeenCalledWith('job-1')
    expect(within(generated()).queryByTestId('reply-options-folded')).toBeNull()
    expect(within(generated()).getByTestId('reply-options-counter')).toBeInTheDocument()
  })

  it('estimation de la variante : la réponse visée est rouverte, la réplique hors des nœuds envoyés', async () => {
    await twoOptions()
    await vi.waitFor(() => {
      // L'emplacement de la réponse vide de la réplique reçue estime aussi (parent `node-gen`).
      const last = vi
        .mocked(estimateCost)
        .mock.calls.map(([request]) => request as unknown as {
          parent_node_id: string
          parent_node_content: { choices: Array<{ targetNode?: string }> }
          dialogue_nodes?: Array<{ id?: string }>
        })
        .filter((request) => request.parent_node_id === 'START')
        .at(-1)
      expect(last).toBeDefined()
      if (!last) return
      expect(last.parent_node_content.choices[0].targetNode).toBe('END')
      expect((last.dialogue_nodes ?? []).some((n) => n.id === 'node-gen')).toBe(false)
    })
  })

  it('comparer : Retenir puis Garder l’option 1 alors que la 2 était affichée inscrit le rang 1 et pose son texte', async () => {
    await twoOptions()
    const acceptNode = vi.fn().mockResolvedValue(undefined)
    const realAccept = useGraphStore.getState().acceptNode
    useGraphStore.setState({ acceptNode })
    try {
      fireEvent.click(within(generated()).getByTestId('reply-options-compare'))
      const dialog = screen.getByRole('dialog', { name: 'Comparer les 2 options' })
      expect(within(dialog).queryByTestId('option-keep-0')).toBeNull()
      fireEvent.click(within(dialog).getByTestId('option-retain-0'))
      await act(async () => {
        fireEvent.click(within(dialog).getByTestId('option-keep-0'))
      })
      await vi.waitFor(() => expect(postOptionKept).toHaveBeenCalled())
      expect(postOptionKept).toHaveBeenCalledWith('call-1', {
        dialogue_id: SCENE,
        node_id: 'node-gen',
        option_rank: 1,
        option_count: 2,
      })
      expect(lineOf()).toBe('Je reste ici.')
    } finally {
      useGraphStore.setState({ acceptNode: realAccept })
    }
  })

  it('touches du dialogue de comparaison : ni repli ni Garder sur le bloc', async () => {
    await twoOptions()
    const acceptNode = vi.fn().mockResolvedValue(undefined)
    const realAccept = useGraphStore.getState().acceptNode
    useGraphStore.setState({ acceptNode })
    try {
      fireEvent.click(within(generated()).getByTestId('reply-options-compare'))
      const dialog = screen.getByRole('dialog', { name: 'Comparer les 2 options' })
      await act(async () => {
        fireEvent.keyDown(dialog, { key: 'Enter' })
      })
      expect(acceptNode).not.toHaveBeenCalled()
      fireEvent.keyDown(dialog, { key: 'Escape' })
      expect(screen.queryByRole('dialog', { name: 'Comparer les 2 options' })).toBeNull()
      expect(within(generated()).queryByTestId('reply-options-folded')).toBeNull()
    } finally {
      useGraphStore.setState({ acceptNode: realAccept })
    }
  })

  it('options masquées pendant la comparaison (passage en lecture seule) : elle ne se rouvre pas à leur retour', async () => {
    await twoOptions()
    fireEvent.click(within(generated()).getByTestId('reply-options-compare'))
    expect(screen.getByRole('dialog', { name: 'Comparer les 2 options' })).toBeInTheDocument()
    act(() => useAuthStore.setState({ user: { id: 'g', username: 'invité', role: 'guest' } as never }))
    expect(screen.queryByRole('dialog', { name: 'Comparer les 2 options' })).toBeNull()
    act(() => setWriter())
    expect(within(generated()).getByTestId('reply-options-counter')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Comparer les 2 options' })).toBeNull()
  })
})

describe('ScriptView — marques des diagnostics (story 20.14)', () => {
  const MARKED = {
    schemaVersion: '1.1.0',
    nodes: [
      {
        id: 'START',
        title: 'Ouverture',
        speaker: 'Grish',
        line: 'Ah. Une présence.',
        choices: [
          { choiceId: 'c-reliee', text: '', targetNode: 'node-b' },
          { choiceId: 'c-perdue', text: 'Partir.', targetNode: 'node-absente' },
        ],
      },
      { id: 'node-b', title: 'Réussite', speaker: 'Grish', line: 'Bien.' },
    ],
  }

  beforeEach(() => {
    window.localStorage.removeItem(scriptPathStorageKey(SCENE))
    useScriptPathStore.getState().reset()
    useGraphStore.getState().resetGraph()
    setWriter()
  })

  it('réponse vide reliée et suite introuvable : point, état, sous-ligne, Écrire la réponse / Délier', async () => {
    await loadDoc(MARKED)
    act(() => flushSceneDiagnostics())
    renderScript()
    const rows = screen.getAllByTestId('script-response')
    expect(within(rows[0]).getByTestId('diagnostic-meta')).toHaveTextContent('VIDE MAIS RELIÉE')
    expect(within(rows[0]).getByTestId('diagnostic-sub')).toHaveTextContent('→ MÈNE À « Réussite »')
    expect(within(rows[1]).getByTestId('diagnostic-meta')).toHaveTextContent('SUITE INTROUVABLE')
    expect(within(rows[1]).getByTestId('diagnostic-sub')).toHaveTextContent('→ node-absente · ABSENTE DE LA SCÈNE')
    expect(within(rows[1]).queryByRole('button', { name: 'Écrire la réponse 02' })).toBeNull()

    fireEvent.click(within(rows[0]).getByRole('button', { name: 'Écrire la réponse 01' }))
    // La demande est servie aussitôt par le champ de la réponse, qui s'ouvre.
    expect(document.activeElement?.tagName).toBe('TEXTAREA')
    expect(within(screen.getAllByTestId('script-response')[0]).getByRole('textbox')).toHaveFocus()
    act(() => (document.activeElement as HTMLElement).blur())

    fireEvent.click(within(rows[1]).getByRole('button', { name: 'Délier la réponse 02' }))
    const docChoice = (useGraphStore.getState().document as { nodes: { choices?: { targetNode?: string }[] }[] }).nodes[0]
      .choices?.[1]
    expect(docChoice?.targetNode).toBe('END')
    expect(within(screen.getAllByTestId('script-response')[1]).queryByTestId('diagnostic-meta')).toBeNull()
  })

  it('invité : la marque se lit, sans correction', async () => {
    await loadDoc(MARKED)
    act(() => flushSceneDiagnostics())
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true }, isAuthenticated: true })
    renderScript()
    const rows = screen.getAllByTestId('script-response')
    expect(within(rows[0]).getByTestId('diagnostic-meta')).toBeInTheDocument()
    expect(within(rows[0]).queryByRole('button', { name: /Écrire la réponse|Délier/ })).toBeNull()
  })

  it('erreurs de la réplique : suite introuvable marquée sous la réplique, « Délier la suite » ; lecture seule sans correction', async () => {
    await loadDoc({
      schemaVersion: '1.1.0',
      nodes: [{ id: 'START', title: 'Ouverture', speaker: 'Grish', line: 'Ah.', nextNode: 'node-absente' }],
    })
    act(() => flushSceneDiagnostics())
    renderScript()
    const marks = screen.getByTestId('node-diagnostics')
    expect(within(marks).getByTestId('diagnostic-meta')).toHaveTextContent('SUITE INTROUVABLE')
    expect(within(marks).getByTestId('diagnostic-sub')).toHaveTextContent('→ node-absente · ABSENTE DE LA SCÈNE')
    fireEvent.click(within(marks).getByRole('button', { name: 'Délier la suite' }))
    expect((useGraphStore.getState().document as { nodes: { nextNode?: string }[] }).nodes[0].nextNode).toBeUndefined()
    expect(screen.queryByTestId('node-diagnostics')).toBeNull()
  })

  it('réplique vide : marque « RÉPLIQUE VIDE » ; invité : marque sans bouton', async () => {
    await loadDoc({
      schemaVersion: '1.1.0',
      nodes: [{ id: 'START', title: 'Ouverture', speaker: 'Grish', line: '', nextNode: 'node-absente' }],
    })
    act(() => flushSceneDiagnostics())
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true }, isAuthenticated: true })
    renderScript()
    const metas = within(screen.getByTestId('node-diagnostics')).getAllByTestId('diagnostic-meta')
    expect(metas.map((m) => m.textContent)).toEqual(['RÉPLIQUE VIDE', 'SUITE INTROUVABLE'])
    expect(screen.queryByRole('button', { name: 'Délier la suite' })).toBeNull()
  })
})

describe('ScriptView — « Pourquoi ? » dans l’en-tête du bloc (story 20.21)', () => {
  beforeEach(() => {
    window.localStorage.removeItem(scriptPathStorageKey(SCENE))
    useScriptPathStore.getState().reset()
    useGraphStore.getState().resetGraph()
    setWriter()
  })

  it('actif sur la réplique générée, grisé sur les autres ; ouvre le tiroir sur la sienne', async () => {
    await loadDoc()
    const { useDiscussionStore } = await import('../../../store/discussionStore')
    const { useDrawerStore } = await import('../../../store/drawerStore')
    useDiscussionStore.getState().reset(SCENE)
    useDiscussionStore.setState({ generated: new Set(['node-a']) })
    useDrawerStore.getState().setAllowed('discussion', true)
    renderScript()
    const generated = within(block('Réplique Réussite de Grish')).getByTestId('why-button')
    expect(generated).toHaveAttribute('data-why', 'on')
    const manual = within(block('Réplique Ouverture de Grish')).getByTestId('why-button')
    expect(manual).toHaveAttribute('aria-disabled', 'true')
    useDiscussionStore.setState({ open: vi.fn() as never })
    fireEvent.click(generated)
    expect(useDiscussionStore.getState().open).toHaveBeenCalledWith('node-a', 'writer')
  })

  it('sans tiroir possible (téléphone) : absent', async () => {
    await loadDoc()
    const { useDrawerStore } = await import('../../../store/drawerStore')
    useDrawerStore.getState().setAllowed('discussion', false)
    renderScript()
    expect(screen.queryByTestId('why-button')).toBeNull()
  })
})

describe('ScriptView : « Comparer avec… » dans l’en-tête du bloc (story 12.2)', () => {
  beforeEach(() => {
    window.localStorage.removeItem(scriptPathStorageKey(SCENE))
    useScriptPathStore.getState().reset()
    useGraphStore.getState().resetGraph()
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true }, isAuthenticated: true })
  })
  afterEach(() => useReplyComparisonStore.getState().setAllowed(false))

  it('invité compris : ouvre la liste sur la réplique du bloc', async () => {
    await loadDoc()
    useReplyComparisonStore.getState().setAllowed(true)
    renderScript()
    fireEvent.click(within(block('Réplique Réussite de Grish')).getByRole('button', { name: 'Comparer avec…' }))
    expect(useReplyComparisonStore.getState()).toMatchObject({ firstId: 'node-a', secondId: null })
  })

  it('téléphone : absent', async () => {
    await loadDoc()
    renderScript()
    expect(screen.queryByTestId('compare-with-button')).toBeNull()
  })
})

describe('ScriptView en mode Focus (story 20.16)', () => {
  beforeEach(() => {
    window.localStorage.removeItem(scriptPathStorageKey(SCENE))
    useScriptPathStore.getState().reset()
    useGraphStore.getState().resetGraph()
    useSceneFocusStore.setState({ active: true, block: null })
    setWriter()
  })

  afterEach(() => {
    useSceneFocusStore.setState({ active: false, block: null })
    vi.clearAllMocks()
  })

  const slotWrapper = () => screen.getByRole('region', { name: 'Suite à écrire' }).parentElement as HTMLElement

  it('fil masqué ; la suite vide en cours à 1, les blocs hors focus atténués', async () => {
    await loadDoc()
    renderScript('wide', { focusActive: true })
    expect(screen.queryByRole('complementary', { name: 'Fil de la lecture' })).toBeNull()
    expect(block('Réplique Ouverture de Grish').style.opacity).toBe(redesignDim.focusBlock)
    expect(block('Réplique Réussite de Grish').style.opacity).toBe(redesignDim.focusBlock)
    expect(slotWrapper()).toHaveStyle({ opacity: '1' })
  })

  it('clic dans un bloc atténué : ce bloc revient à 1, les autres restent atténués', async () => {
    await loadDoc()
    renderScript('wide', { focusActive: true })
    fireEvent.pointerDown(within(block('Réplique Ouverture de Grish')).getByText('PJ — 3 RÉPONSES'))
    expect(block('Réplique Ouverture de Grish')).toHaveStyle({ opacity: '1' })
    expect(block('Réplique Réussite de Grish').style.opacity).toBe(redesignDim.focusBlock)
    expect(slotWrapper().style.opacity).toBe(redesignDim.focusBlock)
  })

  it('focus clavier dans un bloc : ce bloc devient le bloc en focus', async () => {
    await loadDoc()
    renderScript('wide', { focusActive: true })
    const success = block('Réplique Réussite de Grish')
    act(() => within(success).getAllByRole('button')[0].focus())
    expect(success).toHaveStyle({ opacity: '1' })
    expect(block('Réplique Ouverture de Grish').style.opacity).toBe(redesignDim.focusBlock)
  })

  it('fil laissé ouvert en entrant : TAB mène quand même à la suite vide suivante', async () => {
    await loadDoc()
    const { rerender } = renderScript('narrow')
    fireEvent.click(within(screen.getByTestId('tools-slot')).getByRole('button', { name: 'FIL ▾' }))
    rerender(
      <MemoryRouter>
        <Harness tier="narrow" focusActive />
      </MemoryRouter>,
    )
    expect(screen.queryByRole('dialog', { name: 'Fil de la lecture' })).toBeNull()
    fireEvent.keyDown(document.body, { key: 'Tab' })
    expect(screen.getByTestId('script-slot')).toHaveAttribute('data-tab-target', 'true')
  })

  it('hors Focus : aucun bloc atténué, le fil revient', async () => {
    await loadDoc()
    renderScript('wide')
    expect(screen.getByRole('complementary', { name: 'Fil de la lecture' })).toBeInTheDocument()
    expect(block('Réplique Ouverture de Grish')).toHaveStyle({ opacity: '1' })
    expect(screen.queryAllByRole('article').some((a) => a.hasAttribute('data-focus-dimmed'))).toBe(false)
  })
})

/** Hauteur de cible déclarée (jsdom ne mesure rien) : `height`, sinon `minHeight`. */
function touchHeight(element: HTMLElement): number {
  return Number.parseFloat(element.style.height || element.style.minHeight || '0')
}

describe('ScriptView au téléphone (story 20.18 lot A, board `Mobile`)', () => {
  let viewport: ViewportMock
  beforeEach(() => {
    viewport = mockViewportWidth(375)
    window.localStorage.removeItem(scriptPathStorageKey(SCENE))
    useScriptPathStore.getState().reset()
    useGraphStore.getState().resetGraph()
    setWriter()
  })

  afterEach(() => {
    viewport.restore()
    vi.clearAllMocks()
  })

  it('réponses, issues, puces, « + Réponse », × et l’emplacement : toutes les cibles font 44 px', async () => {
    await loadDoc()
    renderScript('narrow')
    const opening = block('Réplique Ouverture de Grish')
    const targets: HTMLElement[] = [
      ...within(opening).getAllByRole('button', { name: /^Suivre la réponse \d\d/ }),
      ...within(within(opening).getByRole('group', { name: 'Issue du test à suivre' })).getAllByRole('button'),
      ...within(opening).getAllByTestId('mechanic-chip').filter((chip) => chip.tagName === 'BUTTON'),
      ...within(opening).getAllByTestId('mechanic-add'),
      ...within(opening).getAllByTestId('script-remove-choice'),
      within(opening).getByTestId('script-add-choice'),
    ]
    const slot = screen.getByRole('region', { name: 'Suite à écrire' })
    targets.push(
      within(slot).getByTestId('write-slot-type'),
      within(slot).getByTestId('write-slot-instructions'),
      within(slot).getByTestId('write-slot-generate'),
    )
    expect(targets.length).toBeGreaterThan(12)
    for (const target of targets) expect([target.textContent, touchHeight(target)]).toEqual([target.textContent, 44])
    expect(within(slot).getByTestId('write-slot-generate')).toHaveStyle({ width: '100%' })
    // Sans survol au doigt : × et « ■ Fin » visibles et touchables, sans attendre un survol.
    const revealed = [
      ...within(opening).getAllByTestId('script-remove-choice'),
      ...within(opening).getAllByTestId('script-intended-end'),
    ]
    expect(within(opening).getAllByTestId('script-intended-end').length).toBeGreaterThan(0)
    for (const button of revealed) {
      expect(button.style.pointerEvents).not.toBe('none')
      expect(button).toHaveStyle({ opacity: '1', height: '44px' })
    }
    // Locuteur et titre s'ouvrent au doigt : zone de 44 px.
    expect(within(opening).getByTestId('dialogue-speaker-read')).toHaveStyle({ minHeight: '44px' })
    expect(within(opening).getByTestId('dialogue-title-read')).toHaveStyle({ minHeight: '44px' })
    // Aucune indication de touche au téléphone : ni bandeau TAB, ni pied du fil.
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    })
    expect(screen.getByTestId('script-slot')).toHaveAttribute('data-tab-target', 'true')
    expect(screen.queryByTestId('script-tab-banner')).toBeNull()
    fireEvent.click(within(screen.getByTestId('tools-slot')).getByRole('button', { name: 'FIL ▾' }))
    const thread = screen.getByRole('dialog', { name: 'Fil de la lecture' })
    expect(within(thread).getByText('RÉPLIQUES')).toBeInTheDocument()
    expect(within(thread).queryByTestId('script-thread-keys')).toBeNull()
    fireEvent.keyDown(window, { key: 'Escape' })
    // L'état de la réponse passe sous son texte, avec les puces (board `Mobile`).
    const state = within(opening).getByRole('button', { name: 'Suivre la réponse 02 · → KORGA' })
    expect(state.closest('[data-testid="mechanic-chips"]')).not.toBeNull()
  })

  it('repassé à 1300 px : cibles de 24 px, état en bout de ligne, rendu de bureau', async () => {
    await loadDoc()
    renderScript('narrow')
    act(() => viewport.setWidth(1300))
    const opening = block('Réplique Ouverture de Grish')
    expect(within(opening).getAllByTestId('script-remove-choice')[0]).toHaveStyle({ width: '24px', height: '24px' })
    // À la souris, × se montre au survol seulement (comportement d'avant).
    expect(within(opening).getAllByTestId('script-remove-choice')[0]).toHaveStyle({ opacity: '0', pointerEvents: 'none' })
    expect(within(opening).getByTestId('script-add-choice')).toHaveStyle({ height: '30px' })
    const state = within(opening).getByRole('button', { name: 'Suivre la réponse 02 · → KORGA' })
    expect(state.closest('[data-testid="mechanic-chips"]')).toBeNull()
    expect(screen.getByTestId('write-slot-generate')).toHaveTextContent('CTRL+↵')
  })

  it('bureau : l’état touche toujours le ×, « ■ Fin » avant lui, dans l’ordre de TAB', async () => {
    await loadDoc()
    renderScript('narrow')
    act(() => viewport.setWidth(1300))
    const removes = screen.getAllByTestId('script-remove-choice')
    expect(removes.length).toBeGreaterThan(1)
    for (const remove of removes) expect(remove.previousElementSibling).toHaveAttribute('data-script-response-state')
    const end = screen.getAllByTestId('script-intended-end')[0]!
    expect([...end.closest('li')!.querySelectorAll('button')].slice(-3).map((button) => button.textContent)).toEqual([
      '■ Fin',
      '▲ RÉPONSE VIDE',
      '×',
    ])
  })
})

describe('ScriptView au doigt sur tablette (story 20.18 lot B, densité tactile)', () => {
  let viewport: ViewportMock
  beforeEach(() => {
    viewport = mockViewportWidth(900, { coarsePointer: true })
    window.localStorage.removeItem(scriptPathStorageKey(SCENE))
    useScriptPathStore.getState().reset()
    useGraphStore.getState().resetGraph()
    setWriter()
  })

  afterEach(() => {
    viewport.restore()
    vi.clearAllMocks()
  })

  it('× et « ■ Fin » visibles sans survol, puces et « + » de 44 px, 8 px entre elles', async () => {
    await loadDoc()
    renderScript('narrow')
    const opening = block('Réplique Ouverture de Grish')
    const revealed = [
      ...within(opening).getAllByTestId('script-remove-choice'),
      ...within(opening).getAllByTestId('script-intended-end'),
    ]
    expect(within(opening).getAllByTestId('script-intended-end').length).toBeGreaterThan(0)
    for (const button of revealed) {
      expect(button.style.pointerEvents).not.toBe('none')
      expect(button).toHaveStyle({ opacity: '1', height: '44px' })
    }
    const targets = [
      ...within(opening).getAllByTestId('mechanic-chip').filter((chip) => chip.tagName === 'BUTTON'),
      ...within(opening).getAllByTestId('mechanic-add'),
      within(opening).getByTestId('script-add-choice'),
    ]
    for (const target of targets) expect([target.textContent, touchHeight(target)]).toEqual([target.textContent, 44])
    for (const row of within(opening).getAllByTestId('mechanic-chips')) expect(row.style.gap).toBe('8px')
  })
})

describe('ScriptView — marge d’ambiance (story 20.20 lot A, board `Ambiance`)', () => {
  beforeEach(() => {
    window.localStorage.removeItem(scriptPathStorageKey(SCENE))
    useScriptPathStore.getState().reset()
    useGraphStore.getState().resetGraph()
    setWriter()
  })

  afterEach(() => {
    useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE } })
    vi.clearAllMocks()
  })

  it('Pleine : pastille de 44 px aux initiales du locuteur dans une colonne de 44 px à 20 px du texte, anneau à la teinte du lieu', async () => {
    useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE, ambiance: 'pleine' }, systemDark: true })
    await loadDoc({ ...DOC, scene: { npcs: [{ name: 'Grish', entryId: null }], pc: null, place: { name: 'La Forge', entryId: null, tint: 'ardoise' }, brief: '', linkedEntries: [] } })
    renderScript()

    const opening = block('Réplique Ouverture de Grish')
    expect(opening).toHaveStyle({ display: 'grid', gridTemplateColumns: '44px minmax(0, 1fr)', columnGap: '20px' })
    const pastille = within(opening).getByTestId('script-margin-pastille')
    expect(pastille).toHaveTextContent('GR')
    expect(pastille).toHaveAttribute('aria-hidden', 'true')
    expect(pastille).toHaveStyle({ width: '44px', height: '44px' })
    expect(pastille.style.background).toBe('var(--dg-speaker-first)')
    expect(pastille.style.boxShadow).toContain('rgba(var(--dg-ambiance-ardoise-wash), 0.6)')
  })

  it('Pleine, locuteur dont la fiche a une image (lot B) : portrait de 44 px, anneau du board, sinon la pastille', async () => {
    const GRISH = '1c36e4d21b4580f28124e9ddf8d9359e'
    useGddImageStore.getState().reset()
    gddImageApi.getGddImageIndex.mockResolvedValue({ [GRISH]: { version: 'v1', source: 'manual' } })
    gddImageApi.getGddImageBlob.mockResolvedValue(new Blob(['webp']))
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:grish')
    try {
      useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE, ambiance: 'pleine' }, systemDark: true })
      await loadDoc({ ...DOC, scene: { npcs: [{ name: 'Grish', entryId: GRISH }], pc: null, place: { name: 'La Forge', entryId: null, tint: 'ardoise' }, brief: '', linkedEntries: [] } })
      renderScript()

      const opening = block('Réplique Ouverture de Grish')
      const portrait = await within(opening).findByTestId('script-margin-portrait')
      expect(portrait).toHaveAttribute('src', 'blob:grish')
      // Le locuteur est déjà écrit dans l'en-tête du bloc : portrait muet, comme la pastille.
      expect(portrait).toHaveAttribute('alt', '')
      expect(portrait).toHaveAttribute('aria-hidden', 'true')
      expect(portrait).toHaveStyle({ width: '44px', height: '44px' })
      expect(portrait.style.boxShadow).toContain('rgba(var(--dg-ambiance-ardoise-wash), 0.6)')
      expect(within(opening).queryByTestId('script-margin-pastille')).toBeNull()
      expect(gddImageApi.getGddImageBlob).toHaveBeenCalledWith(GRISH, 'portrait', 'v1')
    } finally {
      createObjectURL.mockRestore()
      useGddImageStore.getState().reset()
    }
  })

  it('sans lieu : la pastille reste, anneau neutre', async () => {
    useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE, ambiance: 'reduite' }, systemDark: true })
    await loadDoc()
    renderScript()
    const pastille = within(block('Réplique Ouverture de Grish')).getByTestId('script-margin-pastille')
    expect(pastille.style.boxShadow).toContain('var(--dg-hairline-chip)')
  })

  it('Aucune : aucune marge, le bloc du board `Main`', async () => {
    useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE, ambiance: 'aucune' }, systemDark: true })
    await loadDoc()
    renderScript()
    expect(screen.queryAllByTestId('script-margin-pastille')).toHaveLength(0)
    expect(block('Réplique Ouverture de Grish').style.display).toBe('')
  })

  it('téléphone : aucune marge', async () => {
    const viewport = mockViewportWidth(375)
    try {
      useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE, ambiance: 'pleine' }, systemDark: true })
      await loadDoc()
      renderScript('narrow')
      expect(screen.queryAllByTestId('script-margin-pastille')).toHaveLength(0)
    } finally {
      viewport.restore()
    }
  })
})
