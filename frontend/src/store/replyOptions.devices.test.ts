/**
 * Options payées d'une réplique face à un autre appareil, une reprise du journal local, une scène
 * récupérée d'une sauvegarde et un invité : aucune n'est écrasée ni consommée. Serveur simulé, avec
 * ses révisions ; l'autre appareil y écrit directement.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import * as documentsAPI from '../api/documents'
import { getEditJournal, putEditJournal } from '../api/editJournal'
import { createGenerateNodeJob } from '../api/graphGenerationJobs'
import { useSceneWriteSlots } from '../components/graph/sceneWriteSlots'
import { FakeEventSource } from '../testFixtures/generationJobs'
import type { EditJournal, JournalVariants } from '../types/editJournal'
import type { UserResponse } from '../types/api'
import { cloneJson } from '../utils/cloneJson'
import { readJournalEntry } from '../utils/graphJournal'
import { useAuthStore } from './authStore'
import { beginLineEdit } from './editJournal/lineFields'
import { endLineEdit } from './editJournal/lineVersions'
import { useEditJournalStore } from './editJournalStore'
import { useGraphStore } from './graphStore'
import { pendingJournalEntry } from './persistence/journalEntry'
import { useReceivedTextsStore } from './receivedTexts'
import { toastManager } from './toastStore'
import { commitNodeText } from './utils/nodeTextField'
import { generatedKey, type WriteSlotTarget } from './writeSlot/model'
import { useWriteSlotStore } from './writeSlotStore'

vi.mock('../api/graphGenerationJobs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/graphGenerationJobs')>()),
  createGenerateNodeJob: vi.fn(),
  cancelGenerateNodeJob: vi.fn(),
}))
vi.mock('../api/sceneLots', () => ({ getSceneLotForDialogue: vi.fn().mockResolvedValue(null) }))
vi.mock('../api/graph', () => ({ validateGraph: vi.fn().mockResolvedValue({ errors: [], warnings: [] }) }))
vi.mock('../api/costs', () => ({ getBudget: vi.fn().mockResolvedValue(null) }))
vi.mock('./sceneProfileStore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./sceneProfileStore')>()),
  resolveSceneAuthorProfile: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn(),
  putDocument: vi.fn(),
  putLayout: vi.fn(),
  putDocumentKeepalive: vi.fn(),
  putLayoutKeepalive: vi.fn(),
}))
vi.mock('../api/editJournal', () => ({
  getEditJournal: vi.fn(),
  putEditJournal: vi.fn(),
  putEditJournalKeepalive: vi.fn().mockResolvedValue(null),
}))
vi.mock('../utils/graphJournal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/graphJournal')>()),
  writeJournalEntry: vi.fn().mockResolvedValue(undefined),
  acknowledgeJournal: vi.fn().mockResolvedValue(undefined),
  readJournalEntry: vi.fn(),
  discardJournal: vi.fn().mockResolvedValue(undefined),
}))

type Reply = { id: string; line: string; choices?: { choiceId: string; text: string }[] } & Record<string, unknown>

const SCENE = 'forge'
const LAYOUT = { nodesLR: { START: { x: 0, y: 0 } } }
const DOCUMENT = {
  schemaVersion: '1.1.0',
  title: 'Forge',
  nodes: [
    { id: 'START', speaker: 'Grish', line: 'Bonjour.', choices: [{ choiceId: 'c-a', text: 'Réparez.', targetNode: 'END' }] },
  ],
}
const TARGET: WriteSlotTarget = { parentNodeId: 'START', choiceIndex: 0, outcome: null, speaker: 'Grish' }
const GK = generatedKey(SCENE, 'gen-1')
const MARC: UserResponse = { id: 'marc', username: 'marc', role: 'admin', is_active: true }
const GUEST: UserResponse = { id: 'guest', username: 'guest', role: 'guest', is_active: true }

/** Ce que tient le serveur. */
let server: {
  document: Record<string, unknown>
  revision: number
  recoveredRevision: number | null
  recoveredFromRevision?: number | null
  journal: EditJournal
  journalRevision: number
}

const refuse = (data: unknown) => Object.assign(new Error('409'), { response: { status: 409, data } })
const servedDocument = () => {
  const { document, revision, recoveredRevision, recoveredFromRevision } = server
  return cloneJson({ document, schemaVersion: '1.1.0', revision, recoveredRevision, recoveredFromRevision: recoveredFromRevision ?? null })
}
const servedJournal = () =>
  cloneJson({ journal: server.journal, revision: server.journalRevision, recoveredRevision: server.recoveredRevision })

function serve() {
  vi.mocked(documentsAPI.getDocument).mockImplementation(async () => ({
    ...servedDocument(),
    capabilities: { can_edit: useAuthStore.getState().user?.role !== 'guest', can_read: true, can_delete: false, is_owner: true },
  }))
  vi.mocked(documentsAPI.getLayout).mockImplementation(async () => ({ layout: cloneJson(LAYOUT), revision: 1 }))
  vi.mocked(documentsAPI.putDocument).mockImplementation(async (_id, body) => {
    if (body.revision !== server.revision) throw refuse(servedDocument())
    server.document = cloneJson(body.document)
    server.revision += 1
    server.recoveredFromRevision = Math.max(server.recoveredFromRevision ?? 0, body.recoveredFromRevision ?? 0) || null
    return { revision: server.revision }
  })
  vi.mocked(documentsAPI.putLayout).mockResolvedValue({ revision: 1 })
  vi.mocked(getEditJournal).mockImplementation(async () => servedJournal())
  vi.mocked(putEditJournal).mockImplementation(async (_id, body) => {
    if (body.revision !== server.journalRevision) throw refuse(servedJournal())
    server.journal = cloneJson(body.journal)
    server.journalRevision += 1
    return { revision: server.journalRevision }
  })
}

const graph = () => useGraphStore.getState()
const slots = () => useWriteSlotStore.getState()
const reply = () => slots().replies[GK]
const lineOf = (id: string) => graph().nodes.find((node) => node.id === id)?.data?.line
const optionLines = () => reply().options.map(({ line }) => line)
const optionCalls = () => reply().options.map(({ callId }) => callId)
const show = (index: number) => act(() => slots().showOption('gen-1', index))
const write = (line: string, id = 'START') => act(() => commitNodeText(id, 'line', line))
const save = () => act(async () => void (await graph().saveDialogue()))
const saveJournal = () => act(async () => useEditJournalStore.getState().flush())
const settle = () => act(async () => new Promise<void>((resolve) => setTimeout(resolve, 0)))
const serverVariants = () => server.journal.entries['gen-1'].variants as JournalVariants
const displacedTexts = () => useReceivedTextsStore.getState().texts.map(({ line }) => line)

const openScene = () =>
  act(async () => {
    graph().incrementLoadSeq()
    await graph().loadDialogueByDocumentId(SCENE)
  })
const openJournal = () => act(async () => useEditJournalStore.getState().load(SCENE, { canWrite: true }))

async function receive(line: string, callId: string) {
  await act(async () => {
    FakeEventSource.instances.at(-1)!.emit({
      type: 'complete',
      result: {
        node: { id: 'gen-1', speaker: 'Grish', line, choices: [{ choiceId: 'g0', text: `Réponse à « ${line} »` }] },
        suggested_connections: [{ from: 'START', to: 'gen-1', via_choice_index: 0, connection_type: 'choice' }],
        parent_node_id: 'START',
      },
      cost_usd: 0.02,
      call_id: callId,
    })
  })
  await settle()
}
const askVariant = () => act(async () => void (await slots().variant('gen-1')))

/** Une réplique et ses options, telles que le serveur les tient. */
async function withOptions(...lines: string[]) {
  await openScene()
  await openJournal()
  await act(async () => void (await slots().generate(TARGET)))
  await receive(lines[0], 'call-1')
  for (const [index, line] of lines.slice(1).entries()) {
    await askVariant()
    await receive(line, `call-${index + 2}`)
  }
  await save()
  await saveJournal()
}

/** L'autre appareil enregistre la réplique avec ce texte. */
function elsewhereWrites(line: string, extra: Partial<Reply> = {}) {
  server.document = cloneJson(server.document)
  const node = (server.document.nodes as Reply[]).find(({ id }) => id === 'gen-1')!
  Object.assign(node, { line }, extra)
  server.revision += 1
}

/** Il y ajoute une option payée au journal. */
function elsewhereAsks(line: string, callId: string) {
  const { variants } = server.journal.entries['gen-1']
  variants!.options.push({ ...variants!.options[0], line, callId, received: { line, choices: {} } })
  variants!.shown = variants!.options.length - 1
  server.journalRevision += 1
}

/** Page rechargée : la mémoire part, les stockages du navigateur restent. */
async function reloadPage() {
  const kept = [sessionStorage, localStorage].map((storage) => Object.entries({ ...storage }))
  act(() => {
    slots().reset()
    useEditJournalStore.getState().reset()
    graph().resetGraph()
  })
  ;[sessionStorage, localStorage].forEach((storage, i) => {
    storage.clear()
    for (const [key, value] of kept[i]) storage.setItem(key, value as string)
  })
  // Le champ ouvert part avec la page.
  act(() => endLineEdit('gen-1'))
  FakeEventSource.instances = []
  await openScene()
}

/** Dans le champ de la réplique générée, sans en sortir. */
const typeInField = (line: string) =>
  act(() => {
    beginLineEdit('gen-1')
    commitNodeText('gen-1', 'line', line)
  })
const mountEditor = () =>
  renderHook(() => useSceneWriteSlots({ filename: SCENE, loading: false, toast: vi.fn(), onArrival: () => {} }))

beforeEach(() => {
  FakeEventSource.instances = []
  sessionStorage.clear()
  localStorage.clear()
  vi.stubGlobal('EventSource', FakeEventSource)
  vi.spyOn(toastManager, 'show').mockImplementation(() => undefined as never)
  let jobs = 0
  vi.mocked(createGenerateNodeJob).mockImplementation(async () => {
    jobs += 1
    return { job_id: `job-${jobs}`, stream_url: `/jobs/job-${jobs}/stream`, status: 'running' }
  })
  vi.mocked(readJournalEntry).mockResolvedValue(null)
  server = { document: cloneJson(DOCUMENT), revision: 3, recoveredRevision: null, journal: { entries: {} }, journalRevision: 1 }
  serve()
  useAuthStore.setState({ user: MARC, isAuthenticated: true })
  slots().reset()
  useEditJournalStore.getState().reset()
  graph().resetGraph()
  useGraphStore.setState({ pendingVersionOrigins: {} })
  useReceivedTextsStore.getState().reload()
})
afterEach(() => {
  slots().reset()
  useEditJournalStore.getState().reset()
  useAuthStore.setState({ user: null, isAuthenticated: false })
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('fusion après un 409 : les options suivent le texte affiché', () => {
  it('l’autre appareil a changé d’option : la même s’affiche ici, aucune n’est écrasée', async () => {
    await withOptions('Un.', 'Deux.')
    show(0)
    await save()
    elsewhereWrites('Deux.', { choices: cloneJson(reply().options[1].choices) as Reply['choices'] })
    write('Bonjour, ici.')
    await save()

    expect([lineOf('gen-1'), reply().shown]).toEqual(['Deux.', 1])
    show(0)
    show(1)
    expect(optionLines()).toEqual(['Un.', 'Deux.'])
  })

  it('un texte qu’aucune option ne connaît en devient une ; au journal, elle retrouve son appel', async () => {
    await withOptions('Un.', 'Deux.')
    elsewhereAsks('Trois, au téléphone.', 'call-tel')
    elsewhereWrites('Trois, au téléphone.')
    write('Bonjour, ici.')
    await save()

    expect(optionLines()).toEqual(['Un.', 'Deux.', 'Trois, au téléphone.'])
    show(0)
    await saveJournal()
    expect(optionLines()).toEqual(['Un.', 'Deux.', 'Trois, au téléphone.'])
    expect(serverVariants().options.map(({ callId }) => callId)).toEqual(['call-1', 'call-2', 'call-tel'])
  })

  it('l’autre appareil continue sa frappe : une seule option la suit', async () => {
    await withOptions('Un.', 'Deux.')
    for (const [turn, line] of ['Tro', 'Trois', 'Trois.'].entries()) {
      elsewhereWrites(line)
      write(`Bonjour ${turn}.`)
      await save()
    }
    expect(optionLines()).toEqual(['Un.', 'Deux.', 'Trois.'])
  })

  it('quatre options déjà : celle qui laisse sa place va aux textes sans place', async () => {
    await withOptions('Un.', 'Deux.', 'Trois.', 'Quatre.')
    elsewhereWrites('Cinq.')
    write('Bonjour, ici.')
    await save()

    expect(optionLines()).toEqual(['Un.', 'Deux.', 'Trois.', 'Cinq.'])
    expect(displacedTexts()).toEqual(['Quatre.'])
  })

  it('CTRL+Z après la fusion : l’option de l’autre appareil garde son texte', async () => {
    await withOptions('Un.', 'Deux.')
    elsewhereWrites('Trois.')
    write('Bonjour, ici.')
    await save()
    show(0)
    act(() => graph().undo())
    expect(lineOf('gen-1')).toBe('Trois.')
    show(0)
    expect(optionLines()).toEqual(['Un.', 'Deux.', 'Trois.'])
  })
})

describe('reprise du journal local et réouverture', () => {
  it('Reprendre rend la saisie perdue : l’option affichée la porte, l’autre garde son texte', async () => {
    await withOptions('Un.', 'Deux.')
    show(0)
    write('Bonjour, perdu.')
    const entry = pendingJournalEntry(graph())
    vi.mocked(readJournalEntry).mockResolvedValue(entry)
    await reloadPage()
    await openJournal()
    expect(lineOf('gen-1')).toBe('Deux.')

    act(() => graph().resumeJournal())

    expect([lineOf('gen-1'), reply().shown]).toEqual(['Un.', 0])
    show(1)
    expect(optionLines()).toEqual(['Un.', 'Deux.'])
  })

  it('journal d’édition en retard sur le texte : l’option affichée est celle du texte', async () => {
    await withOptions('Un.', 'Deux.')
    show(0)
    await saveJournal()
    await reloadPage()
    await openJournal()

    expect([lineOf('gen-1'), reply().shown]).toEqual(['Deux.', 1])
    show(0)
    expect(optionLines()).toEqual(['Un.', 'Deux.'])
  })

  it('réplique écrite ailleurs depuis : son texte est une option de plus', async () => {
    await withOptions('Un.', 'Deux.')
    elsewhereWrites('Écrit au téléphone.')
    await reloadPage()
    await openJournal()

    show(0)
    expect(optionLines()).toEqual(['Un.', 'Deux.', 'Écrit au téléphone.'])
  })

  it('retouche de l’auteur gardée comme version : c’est l’option affichée, pas une de plus', async () => {
    await withOptions('Un.', 'Deux.')
    act(() => {
      beginLineEdit('gen-1')
      commitNodeText('gen-1', 'line', 'Deux, retouché.')
      endLineEdit('gen-1')
    })
    await save()
    await saveJournal()
    await reloadPage()
    await openJournal()
    expect(optionLines()).toEqual(['Un.', 'Deux, retouché.'])
  })

  it('page rechargée sans sortir du champ : l’option retouchée garde son appel et sa provenance', async () => {
    await withOptions('Un.')
    typeInField('Un, corrigé.')
    await save()
    await saveJournal()
    await reloadPage()
    await openJournal()

    expect(optionLines()).toEqual(['Un, corrigé.'])
    expect(optionCalls()).toEqual(['call-1'])
    expect(slots().generated[GK]).toMatchObject({ costUsd: 0.02 })
  })

  it('la même retouche à quatre options : aucune ne laisse sa place', async () => {
    await withOptions('Un.', 'Deux.', 'Trois.', 'Quatre.')
    typeInField('Quatre, corrigé.')
    await save()
    await saveJournal()
    await reloadPage()
    await openJournal()

    expect(optionLines()).toEqual(['Un.', 'Deux.', 'Trois.', 'Quatre, corrigé.'])
    expect(displacedTexts()).toEqual([])
  })

  it('CTRL+Z d’une retouche puis page rechargée : pas d’option de plus', async () => {
    await withOptions('Un.')
    typeInField('Un, corrigé.')
    act(() => endLineEdit('gen-1'))
    await save()
    act(() => graph().undo())
    await save()
    await saveJournal()
    await reloadPage()
    await openJournal()

    expect(optionLines()).toEqual(['Un.'])
  })

  it('retouche plus ancienne que l’option affichée, restaurée ailleurs : c’est un autre texte', async () => {
    await withOptions('Un.')
    for (const line of ['Un, corrigé.', 'Un, mieux corrigé.']) {
      typeInField(line)
      act(() => endLineEdit('gen-1'))
    }
    await askVariant()
    await receive('Deux.', 'call-2')
    await save()
    await saveJournal()
    elsewhereWrites('Un, corrigé.')
    await reloadPage()
    await openJournal()

    show(0)
    expect(optionLines()).toEqual(['Un, mieux corrigé.', 'Deux.', 'Un, corrigé.'])
  })
})

describe('version de la scène restaurée', () => {
  it('un texte d’avant toutes les options en devient une, celle qu’on quitte garde le sien', async () => {
    await withOptions('Un.', 'Deux.')
    const document = cloneJson(server.document)
    ;(document.nodes as Reply[]).find(({ id }) => id === 'gen-1')!.line = 'Texte de la version.'
    act(() => void graph().restoreSceneVersion({ document, scene: null, layout: LAYOUT }))

    show(0)
    expect(optionLines()).toEqual(['Un.', 'Deux.', 'Texte de la version.'])
  })
})

describe('chaque appareil demande sa variante', () => {
  it('journal enregistré après l’autre : les deux textes payés restent', async () => {
    await withOptions('Un.')
    elsewhereAsks('Au téléphone.', 'call-tel')
    await askVariant()
    await receive('Sur le PC.', 'call-pc')
    await saveJournal()

    expect(serverVariants().options.map(({ line }) => line)).toEqual(['Un.', 'Sur le PC.', 'Au téléphone.'])
    expect(serverVariants().options[serverVariants().shown].line).toBe('Sur le PC.')
    // Un geste de plus ici ne doit pas les reprendre au journal.
    show(0)
    await saveJournal()
    expect(serverVariants().options).toHaveLength(3)
  })

  it('F5 pendant une variante, journal lu après la reprise du job : toutes les options restent', async () => {
    await withOptions('Un.', 'Deux.', 'Trois.')
    await askVariant()
    let answer!: () => void
    vi.mocked(getEditJournal).mockImplementationOnce(
      () => new Promise((resolve) => { answer = () => resolve(servedJournal()) }),
    )
    await reloadPage()
    const editor = mountEditor()
    await act(async () => answer())
    await settle()
    await receive('Quatre.', 'call-4')
    await saveJournal()

    expect(optionLines()).toEqual(['Un.', 'Deux.', 'Trois.', 'Quatre.'])
    expect(serverVariants().options.map(({ callId }) => callId)).toEqual(['call-1', 'call-2', 'call-3', 'call-4'])
    editor.unmount()
  })
})

describe('journal d’édition réuni sans que la scène le soit', () => {
  const PAID = { callId: 'call-tel', received: { line: 'Payée au téléphone.', choices: {} } }

  /** « Régénérer » au téléphone sur une réplique écrite à la main ; ce poste a la scène d'avant. */
  async function regeneratedElsewhere(kept: string) {
    server.document = cloneJson(DOCUMENT)
    const nodes = server.document.nodes as Reply[]
    nodes[0].choices = [{ choiceId: 'c-a', text: 'Réparez.', targetNode: 'gen-1' } as never]
    nodes.push({ id: 'gen-1', speaker: 'Grish', line: 'Texte gardé.', choices: [{ choiceId: 'g0', text: 'Oui.' }] })
    await openScene()
    await openJournal()
    const option = { title: '', choices: [], instructions: '', costUsd: 0.02, durationMs: 1, callId: null, received: null }
    const variants = {
      source: { kind: 'continuation', parentNodeId: 'START', choiceKey: 'c-a', outcome: null, speaker: 'Grish' },
      options: [{ ...option, line: kept, seed: true }, { ...option, line: 'Payée au téléphone.', ...PAID }],
      shown: 1,
    }
    server.journal = { entries: { 'gen-1': { variants: variants as unknown as JournalVariants } } }
    server.journalRevision += 1
    elsewhereWrites('Payée au téléphone.')
  }

  it('note ignorée ici : la variante payée ailleurs n’est pas prise pour le texte affiché', async () => {
    await regeneratedElsewhere('Texte gardé.')
    act(() => useEditJournalStore.getState().dismiss(SCENE, { nodeId: 'START', rule: 'r' } as never))
    await saveJournal()
    expect([lineOf('gen-1'), reply().shown]).toEqual(['Texte gardé.', 0])

    await act(async () => void (await slots().regenerate('gen-1')))
    await receive('Payée sur le PC.', 'call-pc')
    await saveJournal()
    const texts = ['Texte gardé.', 'Payée au téléphone.', 'Payée sur le PC.']
    expect(optionLines()).toEqual(texts)
    expect(serverVariants().options.map(({ line }) => line)).toEqual(texts)
  })

  it('« Régénérer » sur les deux appareils, texte retouché là-bas avant : quatre textes, quatre options', async () => {
    await regeneratedElsewhere('Texte gardé, mieux.')
    await act(async () => void (await slots().regenerate('gen-1')))
    await saveJournal()
    await receive('Payée sur le PC.', 'call-pc')
    await saveJournal()

    const texts = ['Texte gardé, mieux.', 'Payée au téléphone.', 'Texte gardé.', 'Payée sur le PC.']
    expect(optionLines()).toEqual(texts)
    expect(serverVariants().options.map(({ line }) => line)).toEqual(texts)
  })

  it('option affichée retouchée ailleurs, scène réunie avant le journal : elle ne se dédouble pas', async () => {
    await withOptions('Un.', 'Deux.', 'Trois.')
    server.journal.entries['gen-1'].variants!.options[2].line = 'Trois, mieux.'
    server.journalRevision += 1
    elsewhereWrites('Trois, mieux.')
    write('Bonjour, ici.')
    await save()
    await saveJournal()

    expect(optionLines()).toEqual(['Un.', 'Deux.', 'Trois, mieux.'])
    expect(reply().shown).toBe(2)
    expect(serverVariants().options.map(({ callId }) => callId)).toEqual(['call-1', 'call-2', 'call-3'])
  })

  it('« Retirer » une option, le journal ayant changé ailleurs : elle ne revient pas', async () => {
    await withOptions('Un.', 'Deux.', 'Trois.')
    server.journalRevision += 1
    await act(async () => slots().rejectOption('gen-1'))
    await saveJournal()

    expect(optionLines()).toEqual(['Un.', 'Deux.'])
    expect(serverVariants().options.map(({ line }) => line)).toEqual(['Un.', 'Deux.'])
  })

  it('« Réessayer » dans le même cas : l’option remplacée ne revient pas non plus', async () => {
    await withOptions('Un.', 'Deux.')
    server.journalRevision += 1
    await act(async () => void (await slots().retryOption('gen-1')))
    await receive('Deux, refaite.', 'call-3')
    await saveJournal()

    expect(serverVariants().options.map(({ line }) => line)).toEqual(['Un.', 'Deux, refaite.'])
  })

  it('option retirée ici mais retouchée ailleurs depuis : son nouveau texte reste', async () => {
    await withOptions('Un.', 'Deux.', 'Trois.')
    server.journal.entries['gen-1'].variants!.options[2].line = 'Trois, mieux.'
    server.journalRevision += 1
    await act(async () => slots().rejectOption('gen-1'))
    await saveJournal()

    expect(optionLines()).toEqual(['Un.', 'Deux.', 'Trois, mieux.'])
  })
})

describe('scène récupérée d’une sauvegarde pendant qu’un onglet la tient ouverte', () => {
  it('l’onglet garde sa scène et ses options, l’état récupéré est remplacé comme tel', async () => {
    await withOptions('Un.', 'Deux.')
    // La sauvegarde date d'avant la réplique générée.
    server = { document: cloneJson(DOCUMENT), revision: 9_000, recoveredRevision: 9_000, journal: { entries: {} }, journalRevision: 9_000 }
    write('Bonjour, ici.')
    await save()
    await settle()

    expect(lineOf('gen-1')).toBe('Deux.')
    expect((server.document.nodes as Reply[]).map(({ line }) => line)).toEqual(['Bonjour, ici.', 'Deux.'])
    expect(vi.mocked(documentsAPI.putDocument).mock.lastCall![1]).toMatchObject({ revision: 9_000, versionOrigin: 'recovery' })
    expect(serverVariants().options.map(({ line }) => line)).toEqual(['Un.', 'Deux.'])
    expect(toastManager.show).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('récupérée d’une sauvegarde'), 'info')

    // La suite part de l'état récupéré : elle se réunit de nouveau, sans refaire l'annonce.
    server.document = { ...cloneJson(server.document), title: 'Renommée ailleurs' }
    server.revision += 1
    write('Bonjour, encore.')
    await save()
    expect(server.document).toMatchObject({ title: 'Renommée ailleurs' })
    expect(vi.mocked(documentsAPI.putDocument).mock.lastCall![1].versionOrigin).toBe('merge')
  })
})

describe('invité', () => {
  async function waitingVariant() {
    await withOptions('Un.')
    await askVariant()
    await act(async () => {
      graph().incrementLoadSeq()
      await graph().loadDialogueFromRawJson(JSON.stringify(DOCUMENT), 'autre')
    })
    await receive('Variante payée.', 'call-2')
  }

  it('la variante payée attend sur ce poste, le compte la retrouve à la connexion', async () => {
    await waitingVariant()
    useAuthStore.setState({ user: GUEST })
    await reloadPage()
    const editor = mountEditor()
    await settle()
    expect(reply()).toBeUndefined()
    expect(displacedTexts()).toEqual([])

    act(() => useAuthStore.setState({ user: MARC }))
    await openScene()
    await settle()
    expect(optionLines()).toEqual(['Un.', 'Variante payée.'])
    editor.unmount()
  })

  it('variante encore en route : l’invité ne rouvre pas son flux, le compte la reçoit une fois', async () => {
    await withOptions('Un.')
    await askVariant()
    useAuthStore.setState({ user: GUEST })
    await reloadPage()
    const editor = mountEditor()
    await settle()
    expect(FakeEventSource.instances).toHaveLength(0)
    expect(slots().generations).toEqual({})

    act(() => useAuthStore.setState({ user: MARC }))
    await openScene()
    await settle()
    expect(FakeEventSource.instances).toHaveLength(1)
    await receive('Deux.', 'call-2')
    expect(optionLines()).toEqual(['Un.', 'Deux.'])
    editor.unmount()
  })

  it('texte reçu pendant la session invité : ni posé ni jeté, il attend le compte', async () => {
    await openScene()
    const editor = mountEditor()
    await settle()
    await act(async () => void (await slots().generate(TARGET)))
    act(() => useAuthStore.setState({ user: GUEST }))
    await receive('Suite payée.', 'call-1')
    expect(lineOf('gen-1')).toBeUndefined()
    expect(Object.values(slots().generations).map(({ draft }) => draft.line)).toEqual(['Suite payée.'])

    act(() => useAuthStore.setState({ user: MARC }))
    await act(async () => void (await slots().keepWritten(Object.keys(slots().generations)[0])))
    expect(lineOf('gen-1')).toBe('Suite payée.')
    editor.unmount()
  })

  it('journal réservé aux comptes : l’invité ne le demande pas, la connexion le lit avant d’écrire', async () => {
    await withOptions('Un.', 'Deux.')
    const complete = cloneJson(server.journal)
    useAuthStore.setState({ user: GUEST })
    await reloadPage()
    vi.mocked(getEditJournal).mockClear()
    const editor = mountEditor()
    await settle()
    expect(getEditJournal).not.toHaveBeenCalled()

    act(() => useAuthStore.setState({ user: MARC }))
    await openScene()
    await settle()
    show(0)
    await saveJournal()
    expect(serverVariants().options.map(({ line }) => line)).toEqual(['Un.', 'Deux.'])
    expect(serverVariants().options.map(({ costUsd }) => costUsd)).toEqual(
      complete.entries['gen-1'].variants!.options.map(({ costUsd }) => costUsd),
    )
    editor.unmount()
  })

  it('déconnexion sur la scène : le journal du compte ne part plus au nom de l’invité', async () => {
    await withOptions('Un.', 'Deux.')
    const editor = mountEditor()
    await settle()
    show(0)
    act(() => useAuthStore.setState({ user: GUEST }))
    await settle()
    vi.mocked(putEditJournal).mockClear()
    await saveJournal()
    expect(putEditJournal).not.toHaveBeenCalled()
    editor.unmount()
  })
})
