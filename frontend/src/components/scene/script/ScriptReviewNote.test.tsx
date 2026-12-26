/**
 * Relire la scène (story 20.14 lot B, board `Problemes`) : notes en marge du Script dès 1280 px,
 * passage souligné, « ignorer », groupe RELECTURE du popover Santé, bouton « Relire la scène ».
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import * as sceneReviewAPI from '../../../api/sceneReview'
import type { SceneReviewNote } from '../../../api/sceneReview'
import { useAuthStore } from '../../../store/authStore'
import { useGraphStore } from '../../../store/graphStore'
import { flushSceneDiagnostics } from '../../../store/sceneDiagnosticsStore'
import { useSceneReviewStore } from '../../../store/sceneReviewStore'
import { scriptPathStorageKey, useScriptPathStore } from '../../../store/scriptPathStore'
import { mockViewportWidth, type ViewportMock } from '../../../test/mockViewportWidth'
import { SceneHealthPopover } from '../shell/SceneHealthPopover'
import { ScriptView } from './ScriptView'
import { commitNodeText } from '../../../store/utils/nodeTextField'

vi.mock('../../../api/sceneReview', () => ({ estimateSceneReview: vi.fn(), reviewScene: vi.fn() }))
vi.mock('../../../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn().mockRejectedValue(new Error('pas de layout')),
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

const SCENE = 'e2e-relecture'
const LINE = 'Vous ne cédez pas la toile, Maîtresse.'

const DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      speaker: 'Grish',
      line: LINE,
      choices: [{ choiceId: 'c-1', text: 'Lie l’objet à ma tapeisserie.', targetNode: 'node-a' }],
    },
    { id: 'node-a', title: 'Réussite', speaker: 'Grish', line: 'Comme une toile.', choices: [] },
  ],
}

const QUALITY: SceneReviewNote = {
  id: 'note-q',
  node_id: 'START',
  field: 'line',
  choice_id: null,
  start: LINE.indexOf('pas la toile'),
  end: LINE.indexOf('pas la toile') + 'pas la toile'.length,
  excerpt: 'pas la toile',
  kind: 'quality',
  title: 'Image reprise',
  comment: 'La toile revient ailleurs.',
  related: [{ node_id: 'node-a', field: 'line', choice_id: null, start: 10, end: 15, excerpt: 'toile' }],
}

const LANGUAGE: SceneReviewNote = {
  id: 'note-l',
  node_id: 'START',
  field: 'choice',
  choice_id: 'c-1',
  start: 17,
  end: 28,
  excerpt: 'tapeisserie',
  kind: 'language',
  title: 'Faute probable « tapeisserie »',
  comment: 'Tapisserie.',
  related: [],
}

async function loadDoc() {
  await act(async () => {
    await useGraphStore.getState().loadDialogueFromRawJson(JSON.stringify(DOC), SCENE)
  })
  act(() => flushSceneDiagnostics())
}

function setUser(role: 'writer' | 'guest') {
  useAuthStore.setState({ user: { id: 'u', username: 'marc', role, is_active: true }, isAuthenticated: true })
}

function setNotes(notes: SceneReviewNote[]) {
  const dialogueId = useGraphStore.getState().documentId || useGraphStore.getState().dialogueMetadata.filename
  useSceneReviewStore.setState({
    dialogueId,
    notes,
    status: 'done',
    reviewedAt: '2026-12-17T10:20:00.000Z',
    ignored: new Set(),
  })
}

function renderScript() {
  return render(
    <MemoryRouter>
      <ScriptView sceneId={SCENE} loaded replyCount={2} tier="wide" crumbSlot={null} threadSlot={null} />
    </MemoryRouter>,
  )
}

function renderPopover(compact = false) {
  return render(
    <MemoryRouter>
      <SceneHealthPopover open onToggle={() => {}} onClose={() => {}} view="script" compact={compact} />
    </MemoryRouter>,
  )
}

describe('Relire la scène (story 20.14 lot B)', () => {
  let viewport: ViewportMock

  beforeEach(async () => {
    viewport = mockViewportWidth(1440)
    window.localStorage.removeItem(scriptPathStorageKey(SCENE))
    useScriptPathStore.getState().reset()
    useGraphStore.getState().resetGraph()
    useSceneReviewStore.getState().reset()
    setUser('writer')
    vi.mocked(sceneReviewAPI.estimateSceneReview).mockResolvedValue({
      prompt_tokens: 9000,
      completion_tokens: 2500,
      estimated_cost_usd: 0.05,
      estimated_cost_eur: 0.04,
      model_id: 'gpt-6.2-sol',
    })
    await loadDoc()
  })

  afterEach(() => {
    viewport.restore()
    vi.clearAllMocks()
  })

  it('dès 1280 px : note en marge du bloc, passage souligné ; ignorer retire les deux', () => {
    setNotes([QUALITY])
    renderScript()
    const note = screen.getByTestId('script-review-note')
    expect(note).toHaveTextContent('RELECTURE — IMAGE REPRISE')
    expect(note).toHaveTextContent('La toile revient ailleurs.')
    expect(note).toHaveTextContent('toile RÉUSSITE')
    expect(within(note).getByTestId('script-review-rewrite')).toHaveTextContent('réécrireCTRL+K')
    expect(within(note).getByTestId('script-review-others')).toBeInTheDocument()
    const start = document.querySelector('article[data-block="START"]') as HTMLElement
    const marks = start.querySelectorAll('[data-review-note="note-q"]')
    expect([...marks].map((m) => m.textContent)).toEqual(['pas la toile'])

    fireEvent.click(within(note).getByTestId('script-review-ignore'))
    expect(screen.queryByTestId('script-review-note')).toBeNull()
    expect(document.querySelector('[data-review-note]')).toBeNull()
  })

  it('sous 1280 px : passage souligné seul, aucune note en marge', () => {
    viewport.setWidth(1100)
    setNotes([QUALITY])
    renderScript()
    expect(screen.queryByTestId('script-review-note')).toBeNull()
    expect(document.querySelector('[data-review-note="note-q"]')).toHaveTextContent('pas la toile')
  })

  it('un passage retouché fait partir sa note', () => {
    setNotes([QUALITY])
    renderScript()
    expect(screen.getByTestId('script-review-note')).toBeInTheDocument()
    act(() => commitNodeText('START', 'line', 'Vous gardez la voile.'))
    expect((useGraphStore.getState().document as { nodes: Array<{ id: string; line: string }> }).nodes[0].line).toBe(
      'Vous gardez la voile.',
    )
    expect(screen.queryByTestId('script-review-note')).toBeNull()
  })

  it('une faute se corrige : « corriger » ouvre le champ de la réponse, passage sélectionné', async () => {
    setNotes([LANGUAGE])
    renderScript()
    const note = screen.getByTestId('script-review-note')
    fireEvent.click(within(note).getByTestId('script-review-correct'))
    const field = await screen.findByRole('textbox', { name: /Réponse/ })
    await waitFor(() => expect([(field as HTMLTextAreaElement).selectionStart, (field as HTMLTextAreaElement).selectionEnd]).toEqual([17, 28]))
  })

  it('popover : groupe RELECTURE daté, lieu et chemin, barre d’état inchangée par les notes', () => {
    setNotes([QUALITY, LANGUAGE])
    renderPopover()
    const group = screen.getByTestId('scene-health-review')
    const time = new Date('2026-12-17T10:20:00.000Z').toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    expect(group).toHaveTextContent(`RELECTURE · 2 — À LA DEMANDE · PASSE DE ${time}`)
    const rows = within(group).getAllByTestId('scene-health-problem')
    expect(rows[0]).toHaveTextContent('Image reprise')
    expect(rows[0]).toHaveTextContent('2 RÉPLIQUES')
    expect(within(rows[0]).getByRole('button', { name: /^réécrire/ })).toBeInTheDocument()
    expect(rows[1]).toHaveTextContent('RÉP. 01')
    expect(within(rows[1]).getByRole('button', { name: /^corriger/ })).toBeInTheDocument()
    // Les notes ne comptent jamais : la scène reste « AUCUN PROBLÈME ».
    expect(screen.getByTestId('scene-health-button')).toHaveTextContent('AUCUN PROBLÈME')
    expect(screen.getByTestId('scene-health-summary')).not.toHaveTextContent(/relecture|note/i)

    fireEvent.click(within(rows[1]).getByRole('button', { name: /^ignorer/ }))
    expect(within(screen.getByTestId('scene-health-review')).getAllByTestId('scene-health-problem')).toHaveLength(1)
  })

  it('« Relire la scène · ≈ x € » : estimation du serveur, un seul appel, puis le groupe', async () => {
    let resolve: (value: sceneReviewAPI.SceneReviewResponse) => void = () => {}
    vi.mocked(sceneReviewAPI.reviewScene).mockReturnValue(new Promise((r) => (resolve = r)))
    renderPopover()
    expect(screen.queryByTestId('scene-health-review')).toBeNull()
    await waitFor(() => expect(screen.getByTestId('scene-health-review-cost')).toHaveTextContent('≈ 0,04 €'))
    fireEvent.click(screen.getByTestId('scene-health-review-run'))
    expect(screen.getByTestId('scene-health-review-run')).toHaveTextContent('RELECTURE EN COURS…')
    expect(screen.getByTestId('scene-health-review-run')).toBeDisabled()
    await act(async () => {
      resolve({ notes: [QUALITY], reviewed_at: '2026-12-17T10:20:00.000Z', call_id: null, cost_usd: 0, cost_eur: 0, model_id: 'm' })
    })
    expect(sceneReviewAPI.reviewScene).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('scene-health-review')).toHaveTextContent('RELECTURE · 1')
  })

  it('budget atteint : message sous le bouton, aucun groupe', async () => {
    vi.mocked(sceneReviewAPI.reviewScene).mockRejectedValue({
      response: { status: 429, data: { error: { code: 'QUOTA_EXCEEDED', message: 'Quota' } } },
    })
    renderPopover()
    await act(async () => {
      fireEvent.click(screen.getByTestId('scene-health-review-run'))
    })
    expect(await screen.findByTestId('scene-health-review-error')).toHaveTextContent('Budget atteint')
    expect(screen.queryByTestId('scene-health-review')).toBeNull()
  })

  it.each([
    ['invité', () => setUser('guest'), false],
    ['téléphone', () => {}, true],
  ])('%s : ni « Relire la scène » ni correctif', (_label, arrange, compact) => {
    arrange()
    setNotes([QUALITY])
    renderPopover(compact)
    expect(screen.queryByTestId('scene-health-review-run')).toBeNull()
    expect(screen.queryByRole('button', { name: /^réécrire/ })).toBeNull()
    expect(sceneReviewAPI.estimateSceneReview).not.toHaveBeenCalled()
  })
})
