/**
 * Options sur place et première réplique (story 20.11 lot C) : matrice de la spec côté store —
 * Variante, parcours avec retouche, CTRL+Z, Rejeter, Garder (rang inscrit), cible changée,
 * ouverture d'une scène vide, budget. Client API espionné, flux SSE simulé : aucun appel LLM.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from '@testing-library/react'
import { useAnnouncerStore } from './announcerStore'
import { useDetachWarningStore } from './detachWarningStore'
import { graphUndoRedoShortcuts } from '../hooks/useGraphToolbar'
import { useGraphStore } from './graphStore'
import { useWriteSlotStore } from './writeSlotStore'
import {
  generatedKey,
  openingSlotKey,
  TARGET_CHANGED_MESSAGE,
  variantKey,
  writeSlotKey,
  type WriteSlotTarget,
} from './writeSlot/model'
import { MAX_REPLY_OPTIONS } from '../utils/editJournalModel'
import { cancelGenerateNodeJob, createGenerateNodeJob, createOpeningJob } from '../api/graphGenerationJobs'
import { postOptionKept } from '../api/llmUsage'
import { getBudget } from '../api/costs'
import { putDocument } from '../api/documents'
import { commitNodeText } from './utils/nodeTextField'
import { useEditJournalStore } from './editJournalStore'
import { useReceivedTextsStore } from './receivedTexts'
import { toastManager } from './toastStore'
import { useLLMStore } from './llmStore'
import { GRAPH_DEFAULT_REPLY_INSTRUCTION } from '../utils/sceneSheet'
import { FakeEventSource } from '../testFixtures/generationJobs'
import { loadScene } from '../testFixtures/loadScene'

vi.mock('../api/graphGenerationJobs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/graphGenerationJobs')>()),
  createGenerateNodeJob: vi.fn(),
  createOpeningJob: vi.fn(),
  cancelGenerateNodeJob: vi.fn(),
}))

vi.mock('../api/graph', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/graph')>()),
  validateGraph: vi.fn().mockResolvedValue({ valid: true, errors: [], warnings: [] }),
}))

vi.mock('../api/llmUsage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/llmUsage')>()),
  postOptionKept: vi.fn(),
}))

vi.mock('../api/costs', () => ({
  getBudget: vi.fn().mockResolvedValue({ quota: 20, amount: 1, percentage: 5, remaining: 19, own_quota: false, team_quota: 20 }),
}))

vi.mock('../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn(),
  putDocument: vi.fn().mockResolvedValue({ revision: 2 }),
  putLayout: vi.fn().mockResolvedValue({ revision: 2 }),
  putDocumentKeepalive: vi.fn(),
  putLayoutKeepalive: vi.fn(),
}))

vi.mock('../api/editJournal', () => ({
  getEditJournal: vi.fn().mockResolvedValue({ journal: { entries: {} }, revision: 1 }),
  putEditJournal: vi.fn().mockResolvedValue({ revision: 2 }),
  putEditJournalKeepalive: vi.fn().mockResolvedValue(null),
}))

vi.mock('../utils/graphJournal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/graphJournal')>()),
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
      speaker: 'Grish',
      line: 'Bonjour.',
      choices: [
        { choiceId: 'c-a', text: 'Réparez.', targetNode: 'END' },
        { choiceId: 'c-b', text: 'Partez.', targetNode: 'END' },
      ],
    },
  ],
}
const TARGET: WriteSlotTarget = { parentNodeId: 'START', choiceIndex: 1, outcome: null, speaker: 'Grish' }
const GK = generatedKey(SCENE, 'gen-1')
const VK = variantKey(SCENE, 'gen-1')

const result = (line: string, choice = 'Adieu.') => ({
  node: { id: 'gen-x', speaker: 'Grish', line, choices: [{ choiceId: 'g0', text: choice }] },
  suggested_connections: [{ from: 'START', to: 'gen-x', via_choice_index: 1, connection_type: 'choice' }],
  parent_node_id: 'START',
})

const load = (doc: object = DOC, id = SCENE) => loadScene(doc, id)

const source = () => FakeEventSource.instances[FakeEventSource.instances.length - 1]
const reply = (gk = GK) => useWriteSlotStore.getState().replies[gk]
const node = (id: string) => useGraphStore.getState().nodes.find((n) => n.id === id)
const lineOf = (id: string) => node(id)?.data?.line
const startChoices = () => node('START')?.data?.choices as Array<{ choiceId: string; targetNode?: string }>

const cancelLastToast = () => act(() => toastManager.getToasts().at(-1)!.actions![0].action())

let jobCount = 0
async function complete(line: string, callId: string, cost = 0.02, intention?: string) {
  await act(async () => {
    const payload = result(line)
    source().emit({
      type: 'complete',
      result: intention ? { ...payload, intentions: { [payload.node.id]: intention } } : payload,
      cost_usd: cost,
      call_id: callId,
    })
  })
}

/** Première réplique reçue (option 1) : `gen-1`, reliée à la réponse 02. */
async function firstReply(intention?: string) {
  vi.mocked(createGenerateNodeJob).mockResolvedValueOnce({ job_id: 'job-0', stream_url: '/jobs/job-0/stream', status: 'running' })
  vi.mocked(createGenerateNodeJob).mockImplementation(async () => {
    jobCount += 1
    return { job_id: `job-${jobCount}`, stream_url: `/jobs/job-${jobCount}/stream`, status: 'running' }
  })
  await act(async () => {
    await useWriteSlotStore.getState().generate(TARGET, { expectedTokens: 4000 })
  })
  await act(async () => {
    source().emit({
      type: 'complete',
      result: {
        ...result('Je pars donc.'),
        node: { id: 'gen-1', speaker: 'Grish', line: 'Je pars donc.', choices: [{ choiceId: 'g0', text: 'Adieu.' }] },
        suggested_connections: [{ from: 'START', to: 'gen-1', via_choice_index: 1, connection_type: 'choice' }],
        ...(intention ? { intentions: { 'gen-1': intention } } : {}),
      },
      cost_usd: 0.02,
      call_id: 'call-1',
    })
  })
  await vi.waitFor(() => expect(reply()).toBeDefined())
}

async function variant(line: string, callId: string, intention?: string) {
  await act(async () => {
    await useWriteSlotStore.getState().variant('gen-1')
  })
  await complete(line, callId, 0.02, intention)
  await vi.waitFor(() => expect(useWriteSlotStore.getState().generations[VK]).toBeUndefined())
}

describe('writeSlotStore — options sur place (story 20.11 lot C)', () => {
  beforeEach(async () => {
    localStorage.clear()
    useReceivedTextsStore.getState().reload()
    FakeEventSource.instances = []
    jobCount = 0
    vi.stubGlobal('EventSource', FakeEventSource)
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
      callback()
      return 1
    })
    vi.stubGlobal('cancelAnimationFrame', () => {})
    vi.mocked(createGenerateNodeJob).mockReset()
    vi.mocked(cancelGenerateNodeJob).mockReset()
    vi.mocked(createOpeningJob).mockReset()
    vi.mocked(postOptionKept).mockReset()
    vi.mocked(postOptionKept).mockResolvedValue({ call_id: 'x', option_rank: 1, option_count: 1 })
    useWriteSlotStore.getState().reset()
    useGraphStore.getState().resetGraph()
    await load()
  })

  afterEach(() => {
    useWriteSlotStore.getState().reset()
    vi.unstubAllGlobals()
  })

  it('réplique reçue : une option, affichée, call_id gardé ; aucun job avant le geste', async () => {
    expect(createGenerateNodeJob).not.toHaveBeenCalled()
    await firstReply()
    expect(reply()).toMatchObject({ nodeId: 'gen-1', shown: 0, folded: false })
    expect(reply().options).toHaveLength(1)
    expect(reply().options[0]).toMatchObject({ line: 'Je pars donc.', callId: 'call-1', costUsd: 0.02 })
    expect(reply().source).toMatchObject({ kind: 'continuation', parentNodeId: 'START', choiceKey: 'c-b' })
  })

  it('Variante : un job par clic, cible remise ouverte dans la requête, « OPTION 2 SUR 2 » affichée', async () => {
    await firstReply()
    await act(async () => {
      const first = useWriteSlotStore.getState().variant('gen-1')
      const second = useWriteSlotStore.getState().variant('gen-1')
      await Promise.all([first, second])
    })
    expect(createGenerateNodeJob).toHaveBeenCalledTimes(2)
    const request = vi.mocked(createGenerateNodeJob).mock.calls[1][0]
    expect(request.target_choice_index).toBe(1)
    const parentChoices = (request.parent_node_content as { choices: Array<{ targetNode?: string }> }).choices
    expect(parentChoices[1].targetNode).toBe('END')
    expect((request.dialogue_nodes ?? []).some((n) => (n as { id?: string }).id === 'gen-1')).toBe(false)

    await complete('Je reste, finalement.', 'call-2')
    await vi.waitFor(() => expect(reply().options).toHaveLength(2))
    expect(reply().shown).toBe(1)
    expect(lineOf('gen-1')).toBe('Je reste, finalement.')
    expect(startChoices()[1].targetNode).toBe('gen-1')
    expect(useWriteSlotStore.getState().generated[GK]).toMatchObject({ line: 'Je reste, finalement.' })
  })

  it('Parcourir après retouche de l’option 1 : revenir à 1 rend le texte retouché', async () => {
    await firstReply()
    act(() => commitNodeText('gen-1', 'line', 'Je pars, donc.'))
    await variant('Je reste.', 'call-2')
    expect(lineOf('gen-1')).toBe('Je reste.')
    act(() => useWriteSlotStore.getState().showOption('gen-1', 0))
    expect(reply().shown).toBe(0)
    expect(lineOf('gen-1')).toBe('Je pars, donc.')
    act(() => useWriteSlotStore.getState().showOption('gen-1', 1))
    expect(lineOf('gen-1')).toBe('Je reste.')
  })

  it('changer d’option n’ajoute aucune étape d’annulation', async () => {
    await firstReply()
    await variant('Je reste.', 'call-2')
    const before = useGraphStore.getState().undoStack.length
    act(() => useWriteSlotStore.getState().showOption('gen-1', 0))
    act(() => useWriteSlotStore.getState().showOption('gen-1', 1))
    expect(useGraphStore.getState().undoStack.length).toBe(before)
  })

  it('suite demandée sur l’option 2, option 3 affichée à l’arrivée : texte sans place, jamais sous une autre réponse', async () => {
    await firstReply()
    await variant('Je reste.', 'call-2')
    await variant('Je reviendrai.', 'call-3')
    act(() => useWriteSlotStore.getState().showOption('gen-1', 1))
    await act(async () => {
      await useWriteSlotStore
        .getState()
        .generate({ parentNodeId: 'gen-1', choiceIndex: 0, outcome: null, speaker: 'Grish' }, { expectedTokens: 4000 })
    })
    act(() => useWriteSlotStore.getState().showOption('gen-1', 2))
    await complete('Suite de l’option 2.', 'call-4')

    await vi.waitFor(() => expect(useReceivedTextsStore.getState().texts).toHaveLength(1))
    expect(useReceivedTextsStore.getState().texts[0]).toMatchObject({ line: 'Suite de l’option 2.', reason: 'target' })
    expect((node('gen-1')?.data?.choices as Array<{ targetNode?: string }>)[0].targetNode).toBe('END')
    expect(useGraphStore.getState().nodes).toHaveLength(2)
  })

  it('même parcours, retour à l’option 2 avant l’arrivée : la suite se pose sous sa réponse', async () => {
    await firstReply()
    await variant('Je reste.', 'call-2')
    await variant('Je reviendrai.', 'call-3')
    act(() => useWriteSlotStore.getState().showOption('gen-1', 1))
    await act(async () => {
      await useWriteSlotStore
        .getState()
        .generate({ parentNodeId: 'gen-1', choiceIndex: 0, outcome: null, speaker: 'Grish' }, { expectedTokens: 4000 })
    })
    act(() => useWriteSlotStore.getState().showOption('gen-1', 2))
    act(() => useWriteSlotStore.getState().showOption('gen-1', 1))
    await complete('Suite de l’option 2.', 'call-4')

    await vi.waitFor(() => expect(useGraphStore.getState().nodes).toHaveLength(3))
    expect(useReceivedTextsStore.getState().texts).toHaveLength(0)
  })

  it('réponse déjà reliée : aucun appel ne part, la raison est dite', async () => {
    await firstReply()
    const calls = vi.mocked(createGenerateNodeJob).mock.calls.length
    let started = true
    await act(async () => {
      started = await useWriteSlotStore.getState().generate(TARGET, { expectedTokens: 4000 })
    })
    expect(started).toBe(false)
    expect(createGenerateNodeJob).toHaveBeenCalledTimes(calls)
    expect(Object.values(useWriteSlotStore.getState().blocked)).toContain(TARGET_CHANGED_MESSAGE)
  })

  it('Tout retirer : 3 options puis CTRL+Z, la réplique et ses options disparaissent', async () => {
    await firstReply()
    await variant('Deux.', 'call-2')
    await variant('Trois.', 'call-3')
    expect(reply().options).toHaveLength(3)
    act(() => useGraphStore.getState().undo())
    expect(node('gen-1')).toBeUndefined()
    expect(startChoices()[1].targetNode).toBe('END')
  })

  it('Rejeter avec 2 options : 1 reste ; Rejeter encore : la réplique est retirée', async () => {
    const rejectNode = vi.fn().mockResolvedValue(undefined)
    const realReject = useGraphStore.getState().rejectNode
    useGraphStore.setState({ rejectNode })
    try {
      await firstReply()
      await variant('Deux.', 'call-2')
      await act(async () => {
        useAnnouncerStore.setState({ announcements: [] })
        await useWriteSlotStore.getState().rejectOption('gen-1')
      })
      expect(useAnnouncerStore.getState().announcements.map(({ message }) => message)).toContain('Option 1 sur 1')
      expect(reply().options).toHaveLength(1)
      expect(lineOf('gen-1')).toBe('Je pars donc.')
      expect(rejectNode).not.toHaveBeenCalled()
      await act(async () => {
        await useWriteSlotStore.getState().rejectOption('gen-1')
      })
      expect(rejectNode).toHaveBeenCalledWith('gen-1', expect.any(Function))
    } finally {
      useGraphStore.setState({ rejectNode: realReject })
    }
  })

  it('Rejeter une option puis « Annuler » : elle revient à son rang avec sa consigne, les autres intactes', async () => {
    await firstReply()
    await variant('Deux.', 'call-2')
    await variant('Trois.', 'call-3')
    act(() => useWriteSlotStore.getState().showOption('gen-1', 1))
    act(() => commitNodeText('gen-1', 'line', 'Deux, retouché.'))
    const before = reply().options
    await act(async () => useWriteSlotStore.getState().rejectOption('gen-1'))
    expect(reply().options.map((o) => o.line)).toEqual(['Je pars donc.', 'Trois.'])
    expect(toastManager.getToasts().at(-1)).toMatchObject({ message: 'Option rejetée' })
    expect(toastManager.getToasts().at(-1)!.actions![0].hint).toBe('CTRL+Z')
    cancelLastToast()
    expect(reply().options).toEqual(before.map((o, i) => (i === 1 ? { ...o, line: 'Deux, retouché.' } : o)))
    expect(reply().shown).toBe(1)
    expect(lineOf('gen-1')).toBe('Deux, retouché.')
  })

  describe('option rejetée, puis reprise', () => {
    const ctrlZ = () => {
      const [undo] = graphUndoRedoShortcuts(false)
      act(() => undo.handler(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true })))
    }
    const rejectSecond = async () => {
      await firstReply()
      await variant('Deux.', 'call-2')
      await act(async () => useWriteSlotStore.getState().rejectOption('gen-1'))
      expect(reply().options.map((o) => o.line)).toEqual(['Je pars donc.'])
    }
    const unplaced = () => useReceivedTextsStore.getState().texts.map(({ line, reason }) => [line, reason])

    beforeEach(() => useReceivedTextsStore.setState({ texts: [] }))

    it('CTRL+Z rend l’option tant que le toast est là, puis défait l’étape d’avant', async () => {
      await rejectSecond()
      ctrlZ()
      expect(reply().options.map((o) => o.line)).toEqual(['Je pars donc.', 'Deux.'])
      expect(toastManager.getToasts().some((toast) => toast.message === 'Option rejetée')).toBe(false)
      ctrlZ()
      expect(node('gen-1')).toBeUndefined()
    })

    it('une frappe après le rejet : CTRL+Z défait la frappe d’abord, puis rend l’option', async () => {
      await rejectSecond()
      act(() => commitNodeText('gen-1', 'line', 'Je pars, donc.'))
      ctrlZ()
      expect([lineOf('gen-1'), reply().options.length]).toEqual(['Je pars donc.', 1])
      ctrlZ()
      expect(reply().options).toHaveLength(2)
    })

    it('réplique gardée entre-temps : « Annuler » met le texte payé dans les sans place', async () => {
      await rejectSecond()
      const cancel = toastManager.getToasts().find((toast) => toast.message === 'Option rejetée')!.actions![0]
      await act(async () => useWriteSlotStore.getState().keepOption('gen-1'))
      act(() => cancel.action())
      expect(unplaced()).toEqual([['Deux.', 'closed']])
      expect(lineOf('gen-1')).toBe('Je pars donc.')
    })

    it('autre scène ouverte entre-temps : le texte va aux sans place de la sienne', async () => {
      await rejectSecond()
      const cancel = toastManager.getToasts().find((toast) => toast.message === 'Option rejetée')!.actions![0]
      const scene = useGraphStore.getState().documentId
      act(() => useGraphStore.setState({ documentId: 'autre-scene', dialogueMetadata: { title: 'Autre', node_count: 0, edge_count: 0, filename: 'autre-scene' } }))
      act(() => cancel.action())
      expect(unplaced()).toEqual([['Deux.', 'closed']])
      expect(useReceivedTextsStore.getState().texts[0].dialogueId).toBe(scene)
    })
  })

  it('Rejeter l’option que Réessayer remplace, puis « Annuler » : le texte reçu la remplace bien', async () => {
    await firstReply()
    await variant('Deux.', 'call-2')
    await act(async () => void (await useWriteSlotStore.getState().retryOption('gen-1')))
    await act(async () => useWriteSlotStore.getState().rejectOption('gen-1'))
    expect(useWriteSlotStore.getState().generations[VK]?.replaceIndex).toBeNull()
    cancelLastToast()
    await complete('Nouvelle.', 'call-3')
    await vi.waitFor(() => expect(useWriteSlotStore.getState().generations[VK]).toBeUndefined())
    expect(reply().options.map((o) => o.line)).toEqual(['Je pars donc.', 'Nouvelle.'])
  })

  it('Rejeter la réplique puis « Annuler » : elle revient reliée, avec ses options, sa teinte et son coût', async () => {
    await firstReply()
    await act(async () => useWriteSlotStore.getState().rejectOption('gen-1'))
    expect(node('gen-1')).toBeUndefined()
    expect(toastManager.getToasts().at(-1)?.message).toBe('Réplique rejetée')
    cancelLastToast()
    expect(startChoices()[1].targetNode).toBe('gen-1')
    expect(reply().options[0]).toMatchObject({ line: 'Je pars donc.', callId: 'call-1' })
    expect(useWriteSlotStore.getState().generated[GK]).toMatchObject({ line: 'Je pars donc.', costUsd: 0.02 })
  })

  it('Garder l’option 2 sur 3 : réplique validée, autres écartées, rang inscrit au suivi d’usage', async () => {
    await firstReply()
    await variant('Deux.', 'call-2')
    await variant('Trois.', 'call-3')
    act(() => useWriteSlotStore.getState().showOption('gen-1', 1))
    await act(async () => {
      await useWriteSlotStore.getState().keepOption('gen-1')
    })
    expect(node('gen-1')?.data?.status).toBe('accepted')
    expect(lineOf('gen-1')).toBe('Deux.')
    expect(reply()).toBeUndefined()
    expect(postOptionKept).toHaveBeenCalledWith('call-2', {
      dialogue_id: SCENE,
      node_id: 'gen-1',
      option_rank: 2,
      option_count: 3,
    })
  })

  it('Garder : un échec du suivi d’usage reste silencieux (journalisé), la réplique est validée', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.mocked(postOptionKept).mockRejectedValue(new Error('réseau'))
    await firstReply()
    await act(async () => {
      await useWriteSlotStore.getState().keepOption('gen-1')
    })
    expect(node('gen-1')?.data?.status).toBe('accepted')
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('au plus 4 options : Variante refusée, Réessayer remplace l’option affichée', async () => {
    await firstReply()
    for (let index = 2; index <= MAX_REPLY_OPTIONS; index += 1) await variant(`Option ${index}.`, `call-${index}`)
    expect(reply().options).toHaveLength(MAX_REPLY_OPTIONS)
    const calls = vi.mocked(createGenerateNodeJob).mock.calls.length
    let started = true
    await act(async () => {
      started = await useWriteSlotStore.getState().variant('gen-1')
    })
    expect(started).toBe(false)
    expect(createGenerateNodeJob).toHaveBeenCalledTimes(calls)

    act(() => useWriteSlotStore.getState().showOption('gen-1', 1))
    await act(async () => {
      await useWriteSlotStore.getState().retryOption('gen-1')
    })
    await complete('Remplacée.', 'call-9')
    await vi.waitFor(() => expect(reply().options[1].line).toBe('Remplacée.'))
    expect(reply().options).toHaveLength(MAX_REPLY_OPTIONS)
    expect(reply().shown).toBe(1)
    expect(lineOf('gen-1')).toBe('Remplacée.')
  })

  it('Cible changée pendant la variante : rien n’est posé, le texte est gardé sans place', async () => {
    await firstReply()
    await act(async () => {
      await useWriteSlotStore.getState().variant('gen-1')
    })
    act(() => useGraphStore.getState().removeChoice('START', 'c-b'))
    await complete('Trop tard.', 'call-2')
    await vi.waitFor(() => expect(useWriteSlotStore.getState().generations[VK]).toBeUndefined())
    expect(useReceivedTextsStore.getState().texts).toMatchObject([{ reason: 'target', line: 'Trop tard.' }])
    expect(reply().options).toHaveLength(1)
    expect(lineOf('gen-1')).toBe('Je pars donc.')
  })

  it('ÉCHAP replie sans rejeter ; Rouvrir rend les options', async () => {
    await firstReply()
    act(() => useWriteSlotStore.getState().fold('gen-1'))
    expect(reply()).toMatchObject({ folded: true })
    expect(node('gen-1')).toBeDefined()
    act(() => useWriteSlotStore.getState().unfold('gen-1'))
    expect(reply()).toMatchObject({ folded: false })
  })

  it('Régénérer une réplique existante : son texte devient l’option 1 et une variante s’écrit', async () => {
    await load({
      schemaVersion: '1.1.0',
      nodes: [
        { id: 'START', speaker: 'Grish', line: 'Bonjour.', choices: [{ choiceId: 'c-a', text: 'Réparez.', targetNode: 'gen-1' }] },
        { id: 'gen-1', speaker: 'Grish', line: 'Je répare.', choices: [] },
      ],
    })
    vi.mocked(createGenerateNodeJob).mockResolvedValue({ job_id: 'job-r', stream_url: '/jobs/job-r/stream', status: 'running' })
    await act(async () => {
      await useWriteSlotStore.getState().regenerate('gen-1')
    })
    expect(reply().options.map((o) => o.line)).toEqual(['Je répare.'])
    expect(createGenerateNodeJob).toHaveBeenCalledTimes(1)
    const request = vi.mocked(createGenerateNodeJob).mock.calls[0][0]
    expect(request.target_choice_index).toBe(0)
    expect((request.parent_node_content as { choices: Array<{ targetNode?: string }> }).choices[0].targetNode).toBe('END')
    await complete('Je ne répare rien.', 'call-r')
    await vi.waitFor(() => expect(reply().options).toHaveLength(2))
    expect(lineOf('gen-1')).toBe('Je ne répare rien.')
  })

  it('« GDD modifié » : le contexte noté suit l’option affichée, dans la carte et dans le document', async () => {
    const noted = (n: number) => ({
      context_gdd_content_fingerprint: `v2:${n}`,
      context_gdd_selections: { characters_full: [`Fiche ${n}`] },
    })
    const notes = () => {
      const saved = (useGraphStore.getState().document as { nodes: Record<string, unknown>[] }).nodes.find((n) => n.id === 'gen-1')
      return [node('gen-1')?.data, saved].map((data) => [
        data?.contextGddContentFingerprint,
        (data?.gddContextSelectionsSnapshot as { characters_full?: string[] } | undefined)?.characters_full?.[0],
      ])
    }
    const variant = async (line: string, extra: object) => {
      await act(async () => {
        await useWriteSlotStore.getState().variant('gen-1')
      })
      await act(async () => {
        source().emit({ type: 'complete', result: { ...result(line), ...extra }, cost_usd: 0.02, call_id: line })
      })
    }
    await firstReply()
    expect(notes()).toEqual([[undefined, undefined], [undefined, undefined]])

    await variant('Deux.', noted(2))
    await variant('Trois.', noted(3))
    expect(notes()).toEqual([['v2:3', 'Fiche 3'], ['v2:3', 'Fiche 3']])

    act(() => useWriteSlotStore.getState().showOption('gen-1', 1))
    expect(notes()).toEqual([['v2:2', 'Fiche 2'], ['v2:2', 'Fiche 2']])
    act(() => useWriteSlotStore.getState().showOption('gen-1', 0))
    expect(notes()).toEqual([[undefined, undefined], [undefined, undefined]])
  })

  it('Garder pendant une variante : le job est annulé, la variante retirée', async () => {
    vi.mocked(cancelGenerateNodeJob).mockResolvedValue({ success: true } as never)
    await firstReply()
    await act(async () => {
      await useWriteSlotStore.getState().variant('gen-1')
    })
    const jobId = useWriteSlotStore.getState().generations[VK]?.jobId
    expect(jobId).toBeTruthy()
    await act(async () => {
      await useWriteSlotStore.getState().keepOption('gen-1')
    })
    expect(cancelGenerateNodeJob).toHaveBeenCalledWith(jobId)
    expect(useWriteSlotStore.getState().generations[VK]).toBeUndefined()
  })

  it('Garder sans pouvoir enregistrer : À VALIDER, les options restent', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    await firstReply()
    await variant('Deux.', 'call-2')
    vi.mocked(putDocument).mockRejectedValueOnce(new Error('panne'))
    await act(async () => {
      await useWriteSlotStore.getState().keepOption('gen-1')
    })
    expect(node('gen-1')?.data?.status).toBe('pending')
    expect(reply().options).toHaveLength(2)
    expect(postOptionKept).not.toHaveBeenCalled()
    error.mockRestore()
  })

  it('Réessayer dialogue fermé, options au plafond : aucune option remplacée, le texte est gardé sans place', async () => {
    await firstReply()
    for (let index = 2; index <= MAX_REPLY_OPTIONS; index += 1) await variant(`Option ${index}.`, `call-${index}`)
    act(() => useWriteSlotStore.getState().showOption('gen-1', 1))
    await act(async () => {
      await useWriteSlotStore.getState().retryOption('gen-1')
    })
    const saved = useGraphStore.getState().document as typeof DOC
    await load(DOC, 'autre')
    await complete('Remplacée.', 'call-9')
    await load(saved)
    act(() => useWriteSlotStore.getState().settleWaiting())
    expect(useWriteSlotStore.getState().generations[VK]).toBeUndefined()
    expect(reply().options.map((o) => o.line)).toEqual(['Je pars donc.', 'Option 2.', 'Option 3.', 'Option 4.'])
    expect(useReceivedTextsStore.getState().texts).toMatchObject([{ reason: 'full', line: 'Remplacée.' }])
  })

  it('Variante dialogue fermé, options déjà au plafond : le texte est gardé sans place', async () => {
    await firstReply()
    await variant('Deux.', 'call-2')
    await variant('Trois.', 'call-3')
    await act(async () => {
      await useWriteSlotStore.getState().variant('gen-1')
    })
    act(() => {
      const current = reply()
      useWriteSlotStore.setState((state) => ({
        replies: { ...state.replies, [GK]: { ...current, options: [...current.options, { ...current.options[0], line: 'Quatre.' }] } },
      }))
    })
    const saved = useGraphStore.getState().document as typeof DOC
    await load(DOC, 'autre')
    await complete('Cinq.', 'call-5')
    await load(saved)
    act(() => useWriteSlotStore.getState().settleWaiting())
    expect(useWriteSlotStore.getState().generations[VK]).toBeUndefined()
    expect(useReceivedTextsStore.getState().texts).toMatchObject([{ reason: 'full', line: 'Cinq.' }])
    expect(reply().options).toHaveLength(MAX_REPLY_OPTIONS)
  })

  it('Rejeter pendant Réessayer : la cible suit le retrait (rang décalé, ou ajout si retirée)', async () => {
    await firstReply()
    await variant('Deux.', 'call-2')
    await variant('Trois.', 'call-3')
    act(() => useWriteSlotStore.getState().showOption('gen-1', 2))
    await act(async () => {
      await useWriteSlotStore.getState().retryOption('gen-1')
    })
    act(() => useWriteSlotStore.getState().showOption('gen-1', 0))
    await act(async () => {
      await useWriteSlotStore.getState().rejectOption('gen-1')
    })
    expect(useWriteSlotStore.getState().generations[VK]?.replaceIndex).toBe(1)
    await complete('Nouvelle.', 'call-4')
    await vi.waitFor(() => expect(useWriteSlotStore.getState().generations[VK]).toBeUndefined())
    expect(reply().options.map((o) => o.line)).toEqual(['Deux.', 'Nouvelle.'])

    await act(async () => {
      await useWriteSlotStore.getState().retryOption('gen-1')
    })
    await act(async () => {
      await useWriteSlotStore.getState().rejectOption('gen-1')
    })
    expect(useWriteSlotStore.getState().generations[VK]?.replaceIndex).toBeNull()
    await complete('Ajoutée.', 'call-5')
    await vi.waitFor(() => expect(useWriteSlotStore.getState().generations[VK]).toBeUndefined())
    expect(reply().options.map((o) => o.line)).toEqual(['Deux.', 'Ajoutée.'])
  })

  it('option rendue après retrait de sa suite : la réponse ne pointe plus vers la réplique retirée', async () => {
    await firstReply()
    act(() => {
      useGraphStore.getState().addNode({
        id: 'kid',
        type: 'dialogueNode',
        position: { x: 0, y: 600 },
        data: { id: 'kid', speaker: 'Grish', line: 'Suite.', choices: [] },
      })
      useGraphStore.getState().connectNodes('gen-1', 'kid', 0, 'choice')
    })
    expect((node('gen-1')?.data?.choices as Array<{ targetNode?: string }>)[0].targetNode).toBe('kid')
    await act(async () => {
      void useWriteSlotStore.getState().variant('gen-1')
    })
    await act(async () => useDetachWarningStore.getState().answer(true))
    await complete('Deux.', 'call-2')
    act(() => useGraphStore.getState().deleteNode('kid'))
    act(() => useWriteSlotStore.getState().showOption('gen-1', 0))
    expect((node('gen-1')?.data?.choices as Array<{ targetNode?: string }>)[0].targetNode).toBe('END')
    expect(useGraphStore.getState().edges.some((e) => e.target === 'kid')).toBe(false)
  })

  describe('réplique qui a déjà des suites', () => {
    const linkedDoc = (gen: Record<string, unknown>) => ({
      schemaVersion: '1.1.0',
      nodes: [
        { id: 'START', speaker: 'Grish', line: 'Bonjour.', choices: [{ choiceId: 'c-a', text: 'Réparez.', targetNode: 'gen-1' }] },
        { id: 'gen-1', speaker: 'Grish', line: 'Je répare.', ...gen },
        { id: 'S1', speaker: 'Grish', line: 'Un.', choices: [] },
        { id: 'S2', speaker: 'Grish', line: 'Deux.', choices: [] },
      ],
    })
    const twoLinks = linkedDoc({
      choices: [
        { choiceId: 'g0', text: 'Adieu.', targetNode: 'S1' },
        { choiceId: 'g1', text: 'Encore ?', test: 'Raison+Rhétorique:8', testSuccessNode: 'S2', testFailureNode: 'END' },
        { choiceId: 'g2', text: 'Rien.', targetNode: 'END' },
      ],
    })
    const question = () => useDetachWarningStore.getState().question
    const answer = (accepted: boolean) => useDetachWarningStore.getState().answer(accepted)
    const ask = async (run: () => Promise<boolean>) => {
      vi.mocked(createGenerateNodeJob).mockClear()
      let pending!: Promise<boolean>
      await act(async () => {
        pending = run()
      })
      return pending
    }
    const store = () => useWriteSlotStore.getState()

    afterEach(() => answer(false))

    it('« Régénérer » prévient avant l’appel : annuler ne lance ni ne change rien', async () => {
      await load(twoLinks)
      const pending = { value: null as boolean | null }
      await act(async () => {
        void store().regenerate('gen-1').then((started) => (pending.value = started))
      })
      expect(question()).toEqual({ count: 2, reversible: true })
      expect(createGenerateNodeJob).not.toHaveBeenCalled()
      await act(async () => answer(false))
      expect(pending.value).toBe(false)
      expect(createGenerateNodeJob).not.toHaveBeenCalled()
      expect(reply()).toBeUndefined()
      expect((node('gen-1')?.data?.choices as Array<{ targetNode?: string }>)[0].targetNode).toBe('S1')
    })

    it('accepter lance un seul appel ; revenir à la première version rétablit les liens', async () => {
      await load(twoLinks)
      vi.mocked(createGenerateNodeJob).mockResolvedValue({ job_id: 'job-r', stream_url: '/jobs/job-r/stream', status: 'running' })
      const calls = vi.mocked(createGenerateNodeJob).mock.calls.length
      await act(async () => {
        void store().regenerate('gen-1')
      })
      await act(async () => answer(true))
      expect(vi.mocked(createGenerateNodeJob).mock.calls.length).toBe(calls + 1)
      await complete('Autre version.', 'call-9')
      await vi.waitFor(() => expect(lineOf('gen-1')).toBe('Autre version.'))
      act(() => store().showOption('gen-1', 0))
      const choices = node('gen-1')?.data?.choices as Array<Record<string, unknown>>
      expect(choices[0].targetNode).toBe('S1')
      expect(choices[1].testSuccessNode).toBe('S2')
    })

    it('« Réessayer » remplace la version, et une suite directe ne revient pas : rien n’est promis', async () => {
      await load()
      await firstReply()
      await act(async () => {
        useGraphStore.getState().addNode({ id: 'S1', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { id: 'S1', line: 'Un.', choices: [] } })
        useGraphStore.getState().connectNodes('gen-1', 'S1', 0, 'choice')
      })
      await act(async () => {
        void store().retryOption('gen-1')
      })
      expect(question()).toEqual({ count: 1, reversible: false })
      await act(async () => answer(false))

      await load(linkedDoc({ nextNode: 'S1' }))
      await act(async () => {
        void store().regenerate('gen-1')
      })
      expect(question()).toEqual({ count: 1, reversible: false })
    })

    it('sans suite reliée, ou génération refusée d’avance : aucune question', async () => {
      vi.mocked(createGenerateNodeJob).mockResolvedValue({ job_id: 'job-r', stream_url: '/jobs/job-r/stream', status: 'running' })
      await load(linkedDoc({ choices: [{ choiceId: 'g0', text: 'Adieu.', targetNode: 'END' }] }))
      expect(await ask(() => store().regenerate('gen-1'))).toBe(true)
      expect(question()).toBeNull()

      await load(twoLinks)
      useWriteSlotStore.setState({ reachedBudget: { quota: 20, amount: 20, percentage: 100, remaining: 0, own_quota: false, team_quota: 20 } })
      expect(await ask(() => store().regenerate('gen-1'))).toBe(false)
      expect(question()).toBeNull()
    })
  })

  describe('Régénérer', () => {
    const regenerateDoc = (start: Record<string, unknown>) => ({
      schemaVersion: '1.1.0',
      nodes: [
        { id: 'START', speaker: 'Grish', line: 'Bonjour.', ...start },
        { id: 'gen-1', speaker: 'Grish', line: 'Je répare.', choices: [] },
      ],
    })
    const startRegenerate = async () => {
      vi.mocked(createGenerateNodeJob).mockResolvedValue({ job_id: 'job-r', stream_url: '/jobs/job-r/stream', status: 'running' })
      vi.mocked(cancelGenerateNodeJob).mockResolvedValue({ success: true } as never)
      await act(async () => {
        await useWriteSlotStore.getState().regenerate('gen-1')
      })
    }

    it('réplique validée, dernière option rejetée : options et variante écartées, la réplique reste', async () => {
      await load(regenerateDoc({ choices: [{ choiceId: 'c-a', text: 'Réparez.', targetNode: 'gen-1' }] }))
      const rejectNode = vi.fn().mockResolvedValue(undefined)
      const realReject = useGraphStore.getState().rejectNode
      useGraphStore.setState({ rejectNode })
      try {
        await startRegenerate()
        expect(useWriteSlotStore.getState().generations[VK]?.jobId).toBe('job-r')
        await act(async () => {
          await useWriteSlotStore.getState().rejectOption('gen-1')
        })
        expect(rejectNode).not.toHaveBeenCalled()
        expect(cancelGenerateNodeJob).toHaveBeenCalledWith('job-r')
        expect(reply()).toBeUndefined()
        expect(useWriteSlotStore.getState().generations[VK]).toBeUndefined()
        expect(lineOf('gen-1')).toBe('Je répare.')
      } finally {
        useGraphStore.setState({ rejectNode: realReject })
      }
    })

    it('variante refusée (plafond atteint) : aucune option créée pour rien', async () => {
      await load(regenerateDoc({ choices: [{ choiceId: 'c-a', text: 'Réparez.', targetNode: 'gen-1' }] }))
      useWriteSlotStore.setState({ reachedBudget: { quota: 20, amount: 20, percentage: 100, remaining: 0, own_quota: false, team_quota: 20 } })
      let started = true
      await act(async () => {
        started = await useWriteSlotStore.getState().regenerate('gen-1')
      })
      expect(started).toBe(false)
      expect(reply()).toBeUndefined()
      expect(createGenerateNodeJob).not.toHaveBeenCalled()
    })

    it('réplique atteinte par une issue de test : l’issue est visée, rouverte, et reste reliée', async () => {
      await load(
        regenerateDoc({ choices: [{ choiceId: 'c-t', text: 'Forcez.', test: 'Force+Athlétisme:8', testSuccessNode: 'gen-1' }] }),
      )
      await startRegenerate()
      const request = vi.mocked(createGenerateNodeJob).mock.calls[0][0]
      expect(request.target_outcome).toBe('success')
      expect(request.target_choice_index).toBe(0)
      expect((request.parent_node_content as { choices: Array<Record<string, unknown>> }).choices[0]).not.toHaveProperty('testSuccessNode')
      expect((request.dialogue_nodes ?? []).some((n) => (n as { id?: string }).id === 'gen-1')).toBe(false)
      await complete('Je force.', 'call-r')
      await vi.waitFor(() => expect(reply().options).toHaveLength(2))
      expect(lineOf('gen-1')).toBe('Je force.')
      expect((startChoices()[0] as Record<string, unknown>).testSuccessNode).toBe('gen-1')
    })

    it('réplique atteinte par une suite sans réponse : suite rouverte dans la requête, et reste reliée', async () => {
      await load(regenerateDoc({ nextNode: 'gen-1' }))
      await startRegenerate()
      const request = vi.mocked(createGenerateNodeJob).mock.calls[0][0]
      expect((request.parent_node_content as Record<string, unknown>).nextNode ?? null).not.toBe('gen-1')
      expect((request.dialogue_nodes ?? []).some((n) => (n as { id?: string }).id === 'gen-1')).toBe(false)
      await complete('Je ne répare rien.', 'call-r')
      await vi.waitFor(() => expect(reply().options).toHaveLength(2))
      expect(lineOf('gen-1')).toBe('Je ne répare rien.')
      expect(node('START')?.data?.nextNode).toBe('gen-1')
    })
  })
})

describe('writeSlotStore — consigne d’une régénération', () => {
  const lastRequest = () => vi.mocked(createGenerateNodeJob).mock.calls.at(-1)?.[0]
  const typed = () => useWriteSlotStore.getState().instructions[VK]
  const store = () => useWriteSlotStore.getState()
  const journalVersions = () => useEditJournalStore.getState().entries['gen-1']?.versions ?? []

  beforeEach(async () => {
    localStorage.clear()
    FakeEventSource.instances = []
    jobCount = 0
    vi.stubGlobal('EventSource', FakeEventSource)
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
      callback()
      return 1
    })
    vi.stubGlobal('cancelAnimationFrame', () => {})
    vi.mocked(createGenerateNodeJob).mockReset()
    vi.mocked(cancelGenerateNodeJob).mockReset()
    store().reset()
    useEditJournalStore.getState().reset()
    useGraphStore.getState().resetGraph()
    await load()
    await useEditJournalStore.getState().load(SCENE, { canWrite: true })
  })

  afterEach(() => {
    store().reset()
    useEditJournalStore.getState().reset()
    vi.unstubAllGlobals()
  })

  const launch = (run: () => Promise<boolean>) => act(async () => void (await run()))

  it('Variante avec consigne : envoyée, gardée dans l’option et la version, jamais dans le document', async () => {
    await firstReply()
    await launch(() => store().variant('gen-1', { instructions: '  Plus sec, sans excuses.  ' }))
    expect(lastRequest()?.user_instructions).toContain('Plus sec, sans excuses.')
    await complete('Non.', 'call-2')
    await vi.waitFor(() => expect(reply().options).toHaveLength(2))
    expect(reply().options[1].instructions).toBe('Plus sec, sans excuses.')
    expect(journalVersions().at(-1)).toMatchObject({ kind: 'regeneree', instruction: 'Plus sec, sans excuses.' })
    expect(JSON.stringify(useGraphStore.getState().document)).not.toContain('Plus sec')
    expect(JSON.stringify(node('gen-1')?.data)).not.toContain('Plus sec')
  })

  it('Réessayer avec consigne : l’option affichée est remplacée et porte la nouvelle consigne', async () => {
    await firstReply()
    await launch(() => store().retryOption('gen-1', { instructions: 'Ajouter une menace.' }))
    expect(lastRequest()?.user_instructions).toContain('Ajouter une menace.')
    await complete('Partez, ou bien.', 'call-2')
    await vi.waitFor(() => expect(lineOf('gen-1')).toBe('Partez, ou bien.'))
    expect(reply().options).toHaveLength(1)
    expect(reply().options[0].instructions).toBe('Ajouter une menace.')
  })

  it('Régénérer avec consigne une réplique sans options', async () => {
    await firstReply()
    act(() => store().forgetReply('gen-1'))
    await launch(() => store().regenerate('gen-1', { instructions: 'Plus court.' }))
    expect(lastRequest()?.user_instructions).toContain('Plus court.')
  })

  it('sans consigne : celle de l’option affichée ; champ vidé : la consigne par défaut', async () => {
    await firstReply()
    await launch(() => store().variant('gen-1', { instructions: 'Plus sec.' }))
    await complete('Non.', 'call-2')
    await vi.waitFor(() => expect(reply().options).toHaveLength(2))
    await launch(() => store().variant('gen-1'))
    expect(lastRequest()?.user_instructions).toContain('Plus sec.')
    await complete('Non, merci.', 'call-3')
    await vi.waitFor(() => expect(reply().options).toHaveLength(3))
    await launch(() => store().variant('gen-1', { instructions: '   ' }))
    expect(lastRequest()?.user_instructions).not.toContain('Plus sec.')
    expect(store().generations[VK].instructions).toBe(GRAPH_DEFAULT_REPLY_INSTRUCTION)
  })

  it('champ ouvert : prérempli par la consigne de l’auteur, jamais par celle par défaut ; Variante, Réessayer et Régénérer la lisent', async () => {
    await firstReply()
    expect(typed()).toBeUndefined()
    act(() => store().openRedoInstructions('gen-1'))
    expect(typed()).toBe('')
    act(() => store().setInstructions(VK, 'Il hésite.'))
    await launch(() => store().variant('gen-1'))
    expect(lastRequest()?.user_instructions).toContain('Il hésite.')
    // Tant que rien n'est posé, la consigne reste : un échec ne la fait pas retaper.
    expect(typed()).toBe('Il hésite.')
    await complete('Je… pars.', 'call-2')
    await vi.waitFor(() => expect(reply().options).toHaveLength(2))
    expect(typed()).toBeUndefined()
    act(() => store().openRedoInstructions('gen-1'))
    expect(typed()).toBe('Il hésite.')
    act(() => store().closeRedoInstructions('gen-1'))
    expect(typed()).toBeUndefined()
  })

  it('changer d’option : le champ suit s’il n’a pas été retouché, garde la saisie sinon', async () => {
    await firstReply()
    await launch(() => store().variant('gen-1', { instructions: 'Plus sec.' }))
    await complete('Non.', 'call-2')
    await vi.waitFor(() => expect(reply().options).toHaveLength(2))
    act(() => store().openRedoInstructions('gen-1'))
    expect(typed()).toBe('Plus sec.')
    act(() => store().showOption('gen-1', 0))
    expect(typed()).toBe('')
    act(() => store().setInstructions(VK, 'À moi.'))
    act(() => store().showOption('gen-1', 1))
    expect(typed()).toBe('À moi.')
  })

  it('variante en échec puis « Réessayer » : la même consigne repart, pas celle de l’option affichée', async () => {
    await firstReply()
    await launch(() => store().variant('gen-1', { instructions: 'Plus sec.' }))
    await act(async () => source().emit({ type: 'error', message: 'Panne', code: 'api_error' }))
    expect(store().generations[VK].status).toBe('error')
    await launch(() => store().retry(VK))
    expect(lastRequest()?.user_instructions).toContain('Plus sec.')
  })

  it('variante en échec, consigne corrigée dans le champ, « Réessayer » : la consigne corrigée part', async () => {
    await firstReply()
    act(() => store().openRedoInstructions('gen-1'))
    act(() => store().setInstructions(VK, 'Plus sec.'))
    await launch(() => store().variant('gen-1'))
    await act(async () => source().emit({ type: 'error', message: 'Panne', code: 'api_error' }))
    act(() => store().setInstructions(VK, 'Plus doux.'))
    await launch(() => store().retry(VK))
    expect(lastRequest()?.user_instructions).toContain('Plus doux.')
  })

  it('Garder referme le champ', async () => {
    await firstReply()
    act(() => store().openRedoInstructions('gen-1'))
    await act(async () => {
      await store().keepOption('gen-1')
    })
    expect(typed()).toBeUndefined()
  })

  it('CTRL+Z qui change l’option affichée : le champ non retouché la suit, la saisie reste sinon', async () => {
    await firstReply()
    act(() => commitNodeText('gen-1', 'line', 'Je pars, donc.'))
    await launch(() => store().variant('gen-1', { instructions: 'Plus sec.' }))
    await complete('Non.', 'call-2')
    await vi.waitFor(() => expect(reply().options).toHaveLength(2))
    act(() => store().openRedoInstructions('gen-1'))
    expect(typed()).toBe('Plus sec.')
    act(() => useGraphStore.getState().undo())
    expect(reply().shown).toBe(0)
    expect(typed()).toBe('')
    act(() => store().setInstructions(VK, 'À moi.'))
    act(() => useGraphStore.getState().redo())
    expect(typed()).toBe('À moi.')
  })

  describe('« Garder comme option » le texte d’une variante interrompue', () => {
    const interrupted = async () => {
      await firstReply()
      await launch(() => store().variant('gen-1', { instructions: 'Plus sec.' }))
      vi.mocked(cancelGenerateNodeJob).mockResolvedValue({
        success: true,
        draft: { title: '', line: 'Non, je', choices: [] },
        cost_engaged_usd: 0.01,
      } as never)
      await act(async () => void (await store().interrupt(VK)))
      act(() => store().openRedoInstructions('gen-1'))
    }
    const keep = async () => {
      await act(async () => void (await store().keepWritten(VK)))
      expect(reply().options).toHaveLength(2)
    }

    it('une consigne tapée depuis, pour l’essai suivant, reste', async () => {
      await interrupted()
      act(() => store().setInstructions(VK, 'Nouvelle consigne'))
      await keep()
      expect(typed()).toBe('Nouvelle consigne')
    })

    it('champ ouvert sans rien taper : il se referme', async () => {
      await interrupted()
      await keep()
      expect(typed()).toBeUndefined()
    })
  })
})

describe('writeSlotStore — première réplique d’une scène vide (story 20.11 lot C)', () => {
  const OPENING_KEY = openingSlotKey(SCENE)

  beforeEach(async () => {
    localStorage.clear()
    sessionStorage.clear()
    useReceivedTextsStore.getState().reload()
    FakeEventSource.instances = []
    vi.stubGlobal('EventSource', FakeEventSource)
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
      callback()
      return 1
    })
    vi.stubGlobal('cancelAnimationFrame', () => {})
    vi.mocked(createGenerateNodeJob).mockReset()
    vi.mocked(cancelGenerateNodeJob).mockReset()
    vi.mocked(createOpeningJob).mockReset()
    vi.mocked(createOpeningJob).mockResolvedValue({ job_id: 'open-1', stream_url: '/open/open-1/stream', status: 'running' })
    useWriteSlotStore.getState().reset()
    useGraphStore.getState().resetGraph()
    await load({ schemaVersion: '1.1.0', nodes: [] })
  })

  afterEach(() => {
    useWriteSlotStore.getState().reset()
    vi.unstubAllGlobals()
  })

  const opened = (line: string, choices: unknown[] = []) => ({
    node: { id: 'START', speaker: 'Grish', title: 'Ouverture', line, choices },
    suggested_connections: [],
    parent_node_id: '',
  })

  it('CTRL+↵ : un seul job, START créé avec ses options, teinte, une étape d’annulation', async () => {
    await act(async () => {
      const first = useWriteSlotStore.getState().generateOpening('Grish')
      const second = useWriteSlotStore.getState().generateOpening('Grish')
      await Promise.all([first, second])
    })
    expect(createOpeningJob).toHaveBeenCalledTimes(1)
    expect(createOpeningJob).toHaveBeenCalledWith(expect.objectContaining({ dialogue_id: SCENE, context_selections: expect.any(Object) }))
    expect(createGenerateNodeJob).not.toHaveBeenCalled()
    expect(source().url).toBe('/open/open-1/stream')
    await act(async () => {
      source().emit({
        type: 'complete',
        result: opened('Qui va là ?', [{ text: 'Un ami.' }]),
        call_id: 'call-open',
      })
    })
    await vi.waitFor(() => expect(node('START')).toBeDefined())
    expect(lineOf('START')).toBe('Qui va là ?')
    const gk = generatedKey(SCENE, 'START')
    expect(reply(gk)).toMatchObject({ source: { kind: 'opening' }, shown: 0 })
    expect(reply(gk).options[0].callId).toBe('call-open')
    expect(useWriteSlotStore.getState().generated[gk]).toMatchObject({ line: 'Qui va là ?' })
    expect(useWriteSlotStore.getState().generations[OPENING_KEY]).toBeUndefined()

    act(() => useGraphStore.getState().undo())
    expect(useGraphStore.getState().nodes.filter((n) => n.type === 'dialogueNode')).toEqual([])
  })

  it('« GDD modifié » : START note le contexte de sa génération', async () => {
    await act(async () => {
      await useWriteSlotStore.getState().generateOpening('Grish')
    })
    await act(async () => {
      source().emit({
        type: 'complete',
        result: {
          ...opened('Entrez.'),
          context_gdd_content_fingerprint: 'v2:1',
          context_gdd_selections: { characters_full: ['Grish'] },
        },
        cost_usd: 0.01,
        call_id: 'call-1',
      })
    })
    expect(node('START')?.data).toMatchObject({
      contextGddContentFingerprint: 'v2:1',
      gddContextSelectionsSnapshot: { characters_full: ['Grish'] },
    })
  })

  it('429 : plafond atteint, Générer la première réplique refusée ensuite', async () => {
    vi.mocked(createOpeningJob).mockRejectedValue(
      Object.assign(new Error('quota'), { response: { status: 429, data: { error: { code: 'QUOTA_EXCEEDED', message: 'Budget atteint' } } } }),
    )
    vi.mocked(getBudget).mockResolvedValueOnce({ quota: 20, amount: 20, percentage: 100, remaining: 0, own_quota: false, team_quota: 20 })
    await act(async () => {
      await useWriteSlotStore.getState().generateOpening('Grish')
    })
    expect(useWriteSlotStore.getState().reachedBudget).toMatchObject({ quota: 20 })
    let started = true
    await act(async () => {
      started = await useWriteSlotStore.getState().generateOpening('Grish')
    })
    expect(started).toBe(false)
    expect(createOpeningJob).toHaveBeenCalledTimes(1)
  })

  it('une réplique écrite entre-temps : rien n’est posé, le texte est gardé sans place', async () => {
    await act(async () => {
      await useWriteSlotStore.getState().generateOpening('Grish')
    })
    act(() => {
      useGraphStore.getState().addNode({
        id: 'START',
        type: 'dialogueNode',
        position: { x: 0, y: 0 },
        data: { id: 'START', speaker: 'Grish', line: 'Tapée.', choices: [] },
      })
    })
    await act(async () => {
      source().emit({
        type: 'complete',
        result: opened('Reçue.'),
        call_id: 'call-open',
      })
    })
    await vi.waitFor(() => expect(useWriteSlotStore.getState().generations[OPENING_KEY]).toBeUndefined())
    expect(lineOf('START')).toBe('Tapée.')
    expect(useReceivedTextsStore.getState().texts).toMatchObject([{ reason: 'target', line: 'Reçue.' }])
  })

  const emitDraft = (line: string) =>
    act(() => {
      source().emit({ type: 'draft', draft: { title: '', line, choices: [] }, cost_engaged_usd: 0.001 })
    })

  it('Interrompre : le job s’arrête, brouillon gardé', async () => {
    vi.mocked(cancelGenerateNodeJob).mockResolvedValue({
      success: true,
      draft: { title: '', line: 'Qui va', choices: [] },
      cost_engaged_usd: 0.002,
    })
    await act(async () => {
      await useWriteSlotStore.getState().generateOpening('Grish')
    })
    emitDraft('Qui')
    await act(async () => {
      await useWriteSlotStore.getState().interrupt(OPENING_KEY)
    })
    expect(cancelGenerateNodeJob).toHaveBeenCalledWith('open-1')
    expect(useWriteSlotStore.getState().generations[OPENING_KEY]).toMatchObject({
      status: 'interrupted',
      draft: { line: 'Qui va' },
      costEngagedUsd: 0.002,
    })
  })

  it('interrompue pendant la préparation : aucun job créé', async () => {
    await act(async () => {
      const launched = useWriteSlotStore.getState().generateOpening('Grish')
      await useWriteSlotStore.getState().interrupt(OPENING_KEY)
      await launched
    })
    expect(createOpeningJob).not.toHaveBeenCalled()
    expect(useWriteSlotStore.getState().generations[OPENING_KEY]).toMatchObject({ status: 'interrupted' })
  })

  /** Recharge la page : l'état en mémoire disparaît, les copies de reprise restent. */
  const reload = async (edit: (copies: { jobs: string; results: string }) => { jobs: string; results: string } = (kept) => kept) => {
    const copies = edit({
      jobs: sessionStorage.getItem('dialogueGenerator.writeSlotJobs.v1') ?? '{}',
      results: localStorage.getItem('dialogueGenerator.writeSlotResults.v1') ?? '{}',
    })
    act(() => useWriteSlotStore.getState().reset())
    sessionStorage.setItem('dialogueGenerator.writeSlotJobs.v1', copies.jobs)
    localStorage.setItem('dialogueGenerator.writeSlotResults.v1', copies.results)
    FakeEventSource.instances = []
    await load({ schemaVersion: '1.1.0', nodes: [] })
    act(() => useWriteSlotStore.getState().resumeJobs(SCENE))
  }

  it('F5 pendant une ouverture : flux rouvert, START posé à l’arrivée, coût réel', async () => {
    await act(async () => {
      await useWriteSlotStore.getState().generateOpening('Grish')
    })
    await reload()
    expect(source().url).toBe('/open/open-1/stream')
    expect(useWriteSlotStore.getState().generations[OPENING_KEY]).toMatchObject({ status: 'streaming', resumed: true })
    await act(async () => {
      source().emit({ type: 'complete', result: opened('Qui va là ?'), call_id: 'call-open', cost_usd: 0.03 })
    })
    await vi.waitFor(() => expect(lineOf('START')).toBe('Qui va là ?'))
    expect(createOpeningJob).toHaveBeenCalledTimes(1)
    expect(reply(generatedKey(SCENE, 'START')).options[0].costUsd).toBe(0.03)
  })

  it('F5 sur un job d’ouverture de l’ancienne version : ni flux ni erreur, l’emplacement est libre', async () => {
    await act(async () => {
      await useWriteSlotStore.getState().generateOpening('Grish')
    })
    await reload(({ jobs, results }) => ({
      jobs: jobs.replace('/open/open-1/stream', '/api/v1/dialogues/generate/jobs/open-1/stream?sse_token=x'),
      results,
    }))
    expect(FakeEventSource.instances).toEqual([])
    expect(useWriteSlotStore.getState().generations).toEqual({})
    await act(async () => {
      await useWriteSlotStore.getState().generateOpening('Grish')
    })
    expect(source().url).toBe('/open/open-1/stream')
  })

  it('ouverture payée gardée par l’ancienne version : posée avec son titre', async () => {
    const waiting = {
      kind: 'opening',
      opening: true,
      choiceKey: null,
      nodeId: null,
      replaceIndex: null,
      dialogueId: SCENE,
      target: { parentNodeId: '', choiceIndex: null, outcome: null, speaker: 'Grish' },
      instructions: 'Écris.',
      jobId: 'open-0',
      expectedTokens: null,
      startedAt: 1,
      draft: { title: '', line: 'Qui va là ?', choices: [] },
      result: {
        response: { json_content: JSON.stringify([{ id: 'START', speaker: 'Grish', line: 'Qui va là ?' }]), title: 'La porte' },
        costUsd: 0.03,
        durationMs: 9,
        callId: 'call-0',
      },
      status: 'ready',
    }
    await reload(({ jobs }) => ({ jobs, results: JSON.stringify({ [OPENING_KEY]: waiting }) }))
    await act(async () => {
      await useWriteSlotStore.getState().keepWritten(OPENING_KEY)
    })
    expect(node('START')?.data).toMatchObject({ line: 'Qui va là ?', title: 'La porte' })
    expect(useReceivedTextsStore.getState().texts).toEqual([])
  })

  it('Variante d’une ouverture : demande sans parent, deux options, START mis à jour', async () => {
    await act(async () => {
      await useWriteSlotStore.getState().generateOpening('Grish')
    })
    await act(async () => {
      source().emit({
        type: 'complete',
        result: opened('Qui va là ?'),
        call_id: 'call-open',
      })
    })
    const gk = generatedKey(SCENE, 'START')
    await vi.waitFor(() => expect(reply(gk)).toBeDefined())
    await act(async () => {
      await useWriteSlotStore.getState().variant('START')
    })
    expect(createOpeningJob).toHaveBeenCalledTimes(2)
    // Le suivi d'usage les sépare : « Première réplique », puis « Variante ».
    expect(vi.mocked(createOpeningJob).mock.calls.map(([request]) => request.variant)).toEqual([undefined, true])
    expect(createGenerateNodeJob).not.toHaveBeenCalled()
    await act(async () => {
      source().emit({
        type: 'complete',
        result: opened('Halte !'),
        call_id: 'call-open-2',
      })
    })
    await vi.waitFor(() => expect(reply(gk).options).toHaveLength(2))
    expect(lineOf('START')).toBe('Halte !')
  })
})

describe('writeSlotStore — versions au journal d’édition (story 20.17)', () => {
  const journalVersions = (nodeId = 'gen-1') => useEditJournalStore.getState().entries[nodeId]?.versions ?? []

  beforeEach(async () => {
    localStorage.clear()
    useReceivedTextsStore.getState().reload()
    FakeEventSource.instances = []
    jobCount = 0
    vi.stubGlobal('EventSource', FakeEventSource)
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
      callback()
      return 1
    })
    vi.stubGlobal('cancelAnimationFrame', () => {})
    vi.mocked(createGenerateNodeJob).mockReset()
    useWriteSlotStore.getState().reset()
    useEditJournalStore.getState().reset()
    useGraphStore.getState().resetGraph()
    useLLMStore.setState({ model: 'gpt-6.2-sol' })
    await load()
    await act(async () => {
      await useEditJournalStore.getState().load(SCENE, { canWrite: true })
    })
  })

  afterEach(() => {
    useWriteSlotStore.getState().reset()
    useEditJournalStore.getState().reset()
    vi.unstubAllGlobals()
  })

  it('arrivée : version « Générée » avec modèle, option 1 sur 1 et consigne de l’auteur', async () => {
    useWriteSlotStore.getState().setInstructions(writeSlotKey(SCENE, TARGET), 'plus sec')
    await firstReply()
    expect(journalVersions()).toHaveLength(1)
    expect(journalVersions()[0]).toMatchObject({
      by: 'llm',
      kind: 'generee',
      model: 'gpt-6.2-sol',
      instruction: 'plus sec',
      optionRank: 1,
      optionCount: 1,
      text: 'Je pars donc.',
    })
    expect(useEditJournalStore.getState().entries['gen-1']?.variants?.options).toHaveLength(1)
    expect(useEditJournalStore.getState().entries['gen-1']?.provenance?.line).toBe('Je pars donc.')
  })

  it('consigne par défaut : rien n’est cité', async () => {
    await firstReply()
    expect(journalVersions()[0].instruction).toBeUndefined()
  })

  it('variante : version « Régénérée » option 2 sur 2 ; ‹ › fait suivre la dernière sans en créer', async () => {
    await firstReply()
    await variant('Je reste.', 'call-2')
    expect(journalVersions().map((v) => [v.kind, v.optionRank, v.optionCount, v.text])).toEqual([
      ['generee', 1, 1, 'Je pars donc.'],
      ['regeneree', 2, 2, 'Je reste.'],
    ])
    act(() => useWriteSlotStore.getState().showOption('gen-1', 0))
    expect(journalVersions()).toHaveLength(2)
    expect(journalVersions()[1]).toMatchObject({ kind: 'regeneree', optionRank: 1, optionCount: 2, text: 'Je pars donc.' })
    expect(useEditJournalStore.getState().entries['gen-1']?.variants?.shown).toBe(0)
  })

  it('Régénérer une réplique écrite à la main garde son texte comme version d’origine', async () => {
    await load({
      schemaVersion: '1.1.0',
      nodes: [
        { id: 'START', speaker: 'Grish', line: 'Bonjour.', choices: [{ choiceId: 'c-a', text: 'Réparez.', targetNode: 'gen-1' }] },
        { id: 'gen-1', speaker: 'Grish', line: 'Je répare.', choices: [] },
      ],
    })
    vi.mocked(createGenerateNodeJob).mockResolvedValue({ job_id: 'job-r', stream_url: '/jobs/job-r/stream', status: 'running' })
    await act(async () => {
      await useWriteSlotStore.getState().regenerate('gen-1')
    })
    await complete('Je ne répare rien.', 'call-r')
    await vi.waitFor(() => expect(journalVersions()).toHaveLength(2))
    expect(journalVersions().map((v) => [v.kind, v.text])).toEqual([
      ['originale', 'Je répare.'],
      ['regeneree', 'Je ne répare rien.'],
    ])
  })

  describe('intention déclarée (story 20.23)', () => {
    const FIRST = 'Faire partir Grish sans rancune.'
    const SECOND = 'Le retenir par la promesse du joueur.'

    it('arrivée : l’option et la version « Générée » portent l’intention ; jamais le nœud', async () => {
      await firstReply(FIRST)
      expect(reply().options[0].intention).toBe(FIRST)
      expect(journalVersions()[0]).toMatchObject({ kind: 'generee', intention: FIRST })
      expect(node('gen-1')?.data).not.toHaveProperty('intention')
      expect(JSON.stringify(useGraphStore.getState().document)).not.toContain(FIRST)
    })

    it('variante : la sienne ; ‹ › fait suivre l’intention de l’option affichée', async () => {
      await firstReply(FIRST)
      await variant('Je reste.', 'call-2', SECOND)
      expect(reply().options.map((option) => option.intention)).toEqual([FIRST, SECOND])
      expect(journalVersions()[1]).toMatchObject({ kind: 'regeneree', intention: SECOND })
      act(() => useWriteSlotStore.getState().showOption('gen-1', 0))
      expect(journalVersions()).toHaveLength(2)
      expect(journalVersions()[1]).toMatchObject({ optionRank: 1, text: 'Je pars donc.', intention: FIRST })
    })

    it('option sans intention : la version suivie la perd, aucune version n’en invente', async () => {
      await firstReply(FIRST)
      await variant('Je reste.', 'call-2')
      expect(reply().options[1].intention).toBeUndefined()
      expect(journalVersions()[1].intention).toBeUndefined()
      act(() => useWriteSlotStore.getState().showOption('gen-1', 0))
      expect(journalVersions()[1].intention).toBe(FIRST)
      act(() => useWriteSlotStore.getState().showOption('gen-1', 1))
      expect(journalVersions()[1].intention).toBeUndefined()
    })

    it('sans intention du serveur : ni option ni version n’en portent', async () => {
      await firstReply()
      expect(reply().options[0]).not.toHaveProperty('intention')
      expect(journalVersions()[0]).not.toHaveProperty('intention')
    })

    it('résultat de lot : la version « Générée » porte l’intention du résultat', async () => {
      const outcome = await act(async () =>
        useWriteSlotStore.getState().applyLotArrival({
          dialogueId: SCENE,
          parentNodeId: 'START',
          choiceKey: 'c-b',
          outcome: null,
          response: {
            ...result('Je pars, lot.'),
            node: { id: 'lot-1', speaker: 'Grish', line: 'Je pars, lot.', choices: [] },
            suggested_connections: [{ from: 'START', to: 'lot-1', via_choice_index: 1, connection_type: 'choice' }],
            intentions: { 'lot-1': FIRST },
          },
          costUsd: 0.01,
          callId: 'call-lot',
        }),
      )
      expect(outcome).toBe('applied')
      expect(journalVersions('lot-1')[0]).toMatchObject({ kind: 'generee', intention: FIRST })
      expect(useWriteSlotStore.getState().replies[generatedKey(SCENE, 'lot-1')].options[0].intention).toBe(FIRST)
    })
  })
})
