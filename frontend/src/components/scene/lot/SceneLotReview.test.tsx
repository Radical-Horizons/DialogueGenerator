/**
 * Revue en série (story 20.12 lot C) : file du lot, contexte de la réplique courante, J / K, G, R,
 * TAB, ÉCHAP, correction au clic, échecs, revue terminée. Stores réels, client API espionné :
 * aucun appel LLM.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { SceneLotReview } from './SceneLotReview'
import { LOT_LABELS } from '../../../utils/sceneLotModel'
import { useGraphStore } from '../../../store/graphStore'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import { useWriteSlotStore } from '../../../store/writeSlotStore'
import { getSceneLotForDialogue, type SceneLotJob } from '../../../api/sceneLots'
import { putDocument } from '../../../api/documents'
import { postOptionKept } from '../../../api/llmUsage'
import { useRewriteStore } from '../../../store/rewriteStore'
import { rewriteSpan } from '../../../api/graphRewrite'
import { REWRITE_LABELS } from '../rewrite/rewriteLabels'

const media = vi.hoisted(() => ({ tablet: false }))
vi.mock('../../../hooks/useMediaQuery', () => ({ useMediaQuery: () => media.tablet }))
vi.mock('../../../api/graphRewrite', () => ({
  rewriteSpan: vi.fn(),
  estimateRewriteSpan: vi.fn().mockResolvedValue({
    prompt_tokens: 10,
    completion_tokens: 10,
    estimated_cost_usd: 0,
    estimated_cost_eur: 0,
    model_id: 'm',
  }),
}))

vi.mock('../../../api/sceneLots', () => ({
  previewSceneLot: vi.fn(),
  startSceneLot: vi.fn(),
  getSceneLot: vi.fn(),
  getSceneLotForDialogue: vi.fn(),
  cancelSceneLot: vi.fn(),
  abandonSceneLot: vi.fn(),
  acknowledgeSceneLotResults: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('../../../api/graph', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/graph')>()),
  validateGraph: vi.fn().mockResolvedValue({ valid: true, errors: [], warnings: [] }),
}))
vi.mock('../../../api/llmUsage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/llmUsage')>()),
  postOptionKept: vi.fn().mockResolvedValue(undefined),
  markNodeDeleted: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('../../../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn().mockRejectedValue(new Error('pas de layout')),
  putDocument: vi.fn().mockResolvedValue({ revision: 2 }),
  putLayout: vi.fn().mockResolvedValue({ revision: 2 }),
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

const SCENE = 'forge'
const DOC = {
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

const SLOTS = ['c-a', 'c-b', 'c-c'].map((choiceKey, i) => ({
  key: `START|${i}|-`,
  parent_node_id: 'START',
  choice_index: i,
  outcome: null,
  outcome_rank: null,
  level: 0,
  choice_key: choiceKey,
}))

const ARRIVAL = new Date(2026, 11, 16, 11, 24).toISOString()

const result = (i: number) => ({
  key: SLOTS[i].key,
  status: 'ok' as const,
  response: {
    node: {
      id: `lot-${i}`,
      speaker: 'Grish',
      line: `Réplique ${i}.`,
      choices: [{ choiceId: `g${i}`, text: `Et ensuite ${i} ?` }],
    },
    suggested_connections: [{ from: 'START', to: `lot-${i}`, via_choice_index: i, connection_type: 'choice' }],
    parent_node_id: 'START',
  },
  call_id: `call-${i}`,
  cost_usd: 0.01,
  finished_at: ARRIVAL,
})

const JOB: SceneLotJob = {
  job_id: 'lot-1',
  dialogue_id: SCENE,
  status: 'completed',
  current: 3,
  total: 3,
  detail: '',
  cancelled: false,
  created_at: '',
  slots: SLOTS,
  results: Object.fromEntries(SLOTS.map((slot, i) => [slot.key, result(i)])),
  prompt_tokens: 0,
  completion_tokens: 0,
  estimated_cost_eur: 0,
  spent_tokens: 0,
  spent_cost_eur: 0,
}

const node = (id: string) => useGraphStore.getState().nodes.find((n) => n.id === id)
const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })

function key(k: string, init: KeyboardEventInit = {}) {
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }))
  })
}

/** G et R attendent l'enregistrement : quelques tours de boucle avant de relire. */
async function press(k: string) {
  key(k)
  for (let i = 0; i < 5; i += 1) await flush()
}

async function renderReview() {
  const onClose = vi.fn()
  render(<SceneLotReview onClose={onClose} />)
  await flush()
  return onClose
}

beforeEach(async () => {
  vi.clearAllMocks()
  useSceneLotStore.getState().reset()
  useWriteSlotStore.getState().reset()
  await act(async () => {
    await useGraphStore.getState().loadDialogueFromRawJson(JSON.stringify(DOC), SCENE)
  })
  vi.mocked(getSceneLotForDialogue).mockResolvedValue(JOB)
  await act(async () => {
    await useSceneLotStore.getState().resumeForDialogue(SCENE)
  })
  await flush()
  act(() => useSceneLotStore.getState().openReview())
})

afterEach(() => {
  media.tablet = false
  act(() => useRewriteStore.getState().close())
  useSceneLotStore.getState().reset()
})

describe('SceneLotReview', () => {
  it('file, position, chemin, contexte de la réponse suivie et heure d’arrivée', async () => {
    await renderReview()
    expect(screen.getByTestId('lot-review-queue-title')).toHaveTextContent('RÉPLIQUES DU LOT — 3')
    expect(screen.getAllByTestId('lot-review-row')).toHaveLength(3)
    expect(screen.getByTestId('lot-review-position')).toHaveTextContent('01 / 03')
    expect(screen.getByTestId('lot-review-path')).toHaveTextContent('OUVERTURE › RÉPONSE 01')
    expect(screen.getByTestId('lot-review-parent')).toHaveTextContent('Vous voilà enfin.')
    expect(screen.getByTestId('lot-review-followed')).toHaveTextContent('Réparez.')
    expect(screen.getByTestId('lot-review-arrival')).toHaveTextContent('GÉNÉRÉE PAR LE LOT À 11:24')
    expect(screen.getByTestId('lot-review-status')).toHaveTextContent(LOT_LABELS.statePending)
    expect(screen.getByText(LOT_LABELS.correctHint)).toBeInTheDocument()
    expect(screen.getByText('J / K · SUIVANTE / PRÉCÉDENTE', { exact: false })).toBeInTheDocument()
  })

  it('réponse suivie introuvable par sa clé : affichée absente, jamais lue par son index', async () => {
    act(() => {
      useGraphStore.setState({
        nodes: useGraphStore.getState().nodes.map((n) =>
          n.id === 'START'
            ? {
                ...n,
                data: {
                  ...n.data,
                  choices: [
                    { choiceId: 'c-z', text: 'Autre chose.', targetNode: 'END', testSuccessNode: 'END' },
                    ...((n.data as { choices: unknown[] }).choices.slice(1)),
                  ],
                },
              }
            : n,
        ),
      })
    })
    await renderReview()
    const followed = screen.getByTestId('lot-review-followed')
    expect(followed).toHaveAttribute('data-absent', 'true')
    expect(followed).toBeEmptyDOMElement()
  })

  it('J et K parcourent, bornés ; un clic sur une ligne la rend courante', async () => {
    await renderReview()
    key('k')
    expect(screen.getByTestId('lot-review-position')).toHaveTextContent('01 / 03')
    key('j')
    key('j')
    key('j')
    expect(screen.getByTestId('lot-review-position')).toHaveTextContent('03 / 03')
    key('K')
    expect(screen.getByTestId('lot-review-position')).toHaveTextContent('02 / 03')
    fireEvent.click(screen.getAllByTestId('lot-review-row')[0])
    expect(screen.getByTestId('lot-review-position')).toHaveTextContent('01 / 03')
  })

  it('G garde (validation et rang inscrit) et passe à la suivante À VALIDER', async () => {
    await renderReview()
    await press('g')
    expect(node('lot-0')?.data?.status).toBe('accepted')
    expect(postOptionKept).toHaveBeenCalledWith('call-0', expect.anything())
    expect(screen.getByTestId('lot-review-position')).toHaveTextContent('02 / 03')
    expect(screen.getAllByTestId('lot-review-row')[0]).toHaveAttribute('data-status', 'accepted')
  })

  it('R rejette : la réplique part, la ligne reste REJETÉE ; tout revu = REVUE TERMINÉE', async () => {
    await renderReview()
    await press('r')
    expect(node('lot-0')).toBeUndefined()
    const rows = screen.getAllByTestId('lot-review-row')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toHaveAttribute('data-status', 'rejected')
    // La ligne rejetée se relit, texte reçu, sans champ.
    fireEvent.click(rows[0])
    expect(screen.getByTestId('lot-review-status')).toHaveTextContent(LOT_LABELS.stateRejected)
    expect(screen.getByTestId('lot-review-item')).toHaveTextContent('Réplique 0.')
    expect(screen.queryByTestId('dialogue-line-read')).not.toBeInTheDocument()
    expect(screen.getByTestId('lot-review-keep')).toBeDisabled()

    // TAB : la suivante À VALIDER.
    key('Tab')
    expect(screen.getByTestId('lot-review-position')).toHaveTextContent('02 / 03')
    await press('g')
    await press('g')
    const done = screen.getByTestId('lot-review-done')
    expect(done).toHaveTextContent(LOT_LABELS.reviewDoneHeader)
    expect(done).toHaveTextContent(LOT_LABELS.doneText)
    expect(done).toHaveTextContent('2 GARDÉES · 1 REJETÉE')
  })

  it('MAJ+TAB : la précédente À VALIDER, en boucle', async () => {
    await renderReview()
    key('Tab', { shiftKey: true })
    expect(screen.getByTestId('lot-review-position')).toHaveTextContent('03 / 03')
  })

  it('G sans pouvoir enregistrer : reste À VALIDER, avec un message', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    await renderReview()
    vi.mocked(putDocument).mockRejectedValueOnce(new Error('500'))
    await press('g')
    expect(node('lot-0')?.data?.status).toBe('pending')
    expect(screen.getByTestId('lot-review-error')).toHaveTextContent(LOT_LABELS.keepFailed)
    expect(screen.getByTestId('lot-review-position')).toHaveTextContent('01 / 03')
    error.mockRestore()
  })

  it('R sans attendre le serveur : la ligne est REJETÉE pendant l’envoi, puis la suivante, même s’il échoue', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    await renderReview()
    let fail!: (reason: Error) => void
    vi.mocked(putDocument).mockReturnValueOnce(new Promise((_resolve, reject) => { fail = reject }))
    await press('r')
    expect(node('lot-0')).toBeUndefined()
    expect(screen.getAllByTestId('lot-review-row')[0]).toHaveAttribute('data-status', 'rejected')
    await act(async () => fail(new Error('500')))
    await flush()
    expect(screen.getByTestId('lot-review-position')).toHaveTextContent('02 / 03')
    expect(screen.queryByTestId('lot-review-error')).not.toBeInTheDocument()
    error.mockRestore()
  })

  it('correction au clic : la réplique et les réponses s’écrivent sur place ; les lettres y restent', async () => {
    await renderReview()
    fireEvent.click(screen.getByTestId('dialogue-line-read'))
    const field = screen.getByRole('textbox', { name: 'Réplique de Grish' })
    expect(field).toHaveFocus()
    fireEvent.keyDown(field, { key: 'j' })
    key('j')
    expect(screen.getByTestId('lot-review-position')).toHaveTextContent('01 / 03')
    fireEvent.change(field, { target: { value: 'Réplique corrigée.' } })
    expect(node('lot-0')?.data?.line).toBe('Réplique corrigée.')
    expect(within(screen.getByTestId('lot-review-item')).getAllByTestId('lot-review-choice')).toHaveLength(1)
    expect(screen.getByTestId('dialogue-choice-read')).toHaveTextContent('Et ensuite 0 ?')
  })

  it('ÉCHAP hors champ et « Revenir au script » ferment', async () => {
    const onClose = await renderReview()
    key('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByTestId('lot-review-close'))
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('touches avec CTRL ignorées', async () => {
    await renderReview()
    key('j', { ctrlKey: true })
    expect(screen.getByTestId('lot-review-position')).toHaveTextContent('01 / 03')
  })

  it('« Réécrire CTRL+K » sans sélection : toute la réplique courante ; G, R, J, K inertes pendant la réécriture', async () => {
    media.tablet = true
    await renderReview()
    const button = screen.getByTestId('lot-review-rewrite')
    expect(button).toHaveTextContent(`${REWRITE_LABELS.reviewButton}CTRL+K`)
    const nodeId = screen.getByTestId('lot-review-item').getAttribute('data-node-id')!
    fireEvent.click(button)
    expect(screen.getByRole('dialog', { name: REWRITE_LABELS.dialog })).toBeInTheDocument()
    const line = node(nodeId)!.data.line as string
    expect(useRewriteStore.getState().active).toMatchObject({ nodeId, field: 'line', start: 0, end: line.length })
    // La consigne a le focus : on la quitte pour tester les touches hors champ.
    act(() => (document.activeElement as HTMLElement | null)?.blur())
    key('j')
    expect(screen.getByTestId('lot-review-position')).toHaveTextContent('01 / 03')
    key('Escape')
    expect(useRewriteStore.getState().active).toBeNull()
  })

  it('CTRL+K dans la revue, sans sélection : la réplique courante, pas la palette', async () => {
    media.tablet = true
    await renderReview()
    key('k', { ctrlKey: true, code: 'KeyK' })
    expect(useRewriteStore.getState().active?.field).toBe('line')
  })

  it('ÉCHAP après une acceptation ferme le pied, pas la revue', async () => {
    media.tablet = true
    const onClose = await renderReview()
    vi.mocked(rewriteSpan).mockResolvedValueOnce({
      variants: ['Autre réplique.'],
      call_id: null,
      cost_usd: 0,
      cost_eur: 0,
      model_id: 'm',
    })
    fireEvent.click(screen.getByTestId('lot-review-rewrite'))
    await act(async () => {
      await useRewriteStore.getState().launch()
    })
    key('Tab')
    expect(useRewriteStore.getState().active?.status).toBe('accepted')
    act(() => (document.activeElement as HTMLElement | null)?.blur())
    key('Escape')
    expect(useRewriteStore.getState().active).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('au téléphone : pas de bouton Réécrire', async () => {
    await renderReview()
    expect(screen.queryByTestId('lot-review-rewrite')).toBeNull()
  })
})
