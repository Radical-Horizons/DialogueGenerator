/**
 * Fiche de scène dans le store : lecture, enregistrement, conflit, générations (story 20.4).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useGraphStore } from '../store/graphStore'
import { useAuthStore } from '../store/authStore'
import { useTemplateSessionStore } from '../store/templateSessionStore'
import { useLLMStore } from '../store/llmStore'
import * as documentsAPI from '../api/documents'
import * as graphAPI from '../api/graph'

vi.mock('../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn(),
  putDocument: vi.fn(),
  putLayout: vi.fn(),
  putDocumentKeepalive: vi.fn(),
  putLayoutKeepalive: vi.fn(),
}))
vi.mock('../api/graph', () => ({
  generateNode: vi.fn(),
  detectContextDropping: vi.fn(),
  validateGraph: vi.fn(),
}))
vi.mock('../utils/graphJournal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/graphJournal')>()),
  writeJournalEntry: vi.fn().mockResolvedValue(undefined),
  acknowledgeJournal: vi.fn().mockResolvedValue(undefined),
  readJournalEntry: vi.fn().mockResolvedValue(null),
  discardJournal: vi.fn().mockResolvedValue(undefined),
}))

const INITIAL_AUTH = useAuthStore.getState()

const STRAIGHT = "Grish T'vok"
const CURLY = 'Grish T’vok'

function sheetOf(npc: string, place: string, brief = '') {
  return {
    npcs: [{ name: npc, entryId: null }],
    pc: { name: 'Vethraak', entryId: null },
    place: { name: place, entryId: null },
    brief,
    linkedEntries: [],
    tones: ['conservé'],
  }
}

function documentOf(speakers: string[], scene?: Record<string, unknown>) {
  return {
    schemaVersion: '1.2.0',
    title: 'Dialogue',
    nodes: speakers.map((speaker, index) => ({
      id: index === 0 ? 'START' : `node-${index}`,
      speaker,
      line: '*Il regarde Uresaïr.*',
    })),
    ...(scene ? { scene } : {}),
  }
}

async function open(
  documentId: string,
  document: Record<string, unknown>,
  capabilities?: { can_edit: boolean },
) {
  vi.mocked(documentsAPI.getDocument).mockResolvedValueOnce({
    document,
    schemaVersion: '1.2.0',
    revision: 3,
    ...(capabilities
      ? { capabilities: { can_read: true, can_delete: false, is_owner: false, ...capabilities } }
      : {}),
  })
  await useGraphStore.getState().loadDialogueByDocumentId(documentId)
}

function putBody(call = 0): { document: Record<string, unknown> } {
  return vi.mocked(documentsAPI.putDocument).mock.calls[call][1]
}

beforeEach(() => {
  vi.clearAllMocks()
  useGraphStore.getState().resetGraph()
  useAuthStore.setState(INITIAL_AUTH, true)
  useTemplateSessionStore.getState().setContextDroppingRulesOverlay(null)
  vi.mocked(documentsAPI.getLayout).mockResolvedValue({
    layout: { nodes: { START: { x: 0, y: 0 } } },
    revision: 1,
  })
  vi.mocked(documentsAPI.putDocument).mockResolvedValue({ revision: 4 })
  vi.mocked(documentsAPI.putLayout).mockResolvedValue({ revision: 2 })
  vi.mocked(graphAPI.validateGraph).mockResolvedValue({ errors: [], warnings: [] } as never)
  vi.mocked(graphAPI.generateNode).mockResolvedValue({
    node: { id: 'node-gen', speaker: STRAIGHT, line: '« Bien. »' },
    suggested_connections: [],
    parent_node_id: 'START',
  })
})

describe('lecture et enregistrement de la fiche', () => {
  it('la fiche lue sort du document et le PUT ne la porte pas si elle n’a pas changé', async () => {
    await open('a', documentOf([STRAIGHT], sheetOf(STRAIGHT, 'Forge')))

    expect(useGraphStore.getState().scene?.place?.name).toBe('Forge')
    expect(useGraphStore.getState().document).not.toHaveProperty('scene')

    useGraphStore.getState().markDirty()
    await useGraphStore.getState().saveDialogue()

    expect(putBody().document).not.toHaveProperty('scene')
  })

  it('un dialogue sans fiche reste sans fiche à l’ouverture : rien à écrire', async () => {
    await open('a', documentOf([STRAIGHT]))

    expect(useGraphStore.getState().scene).toBeNull()
    expect(useGraphStore.getState().hasUnsavedChanges).toBe(false)
    expect(documentsAPI.putDocument).not.toHaveBeenCalled()
  })

  it('un geste enregistre la fiche déduite et corrigée, puis ne la renvoie plus', async () => {
    await open('a', documentOf([STRAIGHT]))

    useGraphStore.getState().updateScene((sheet) => ({ ...sheet, brief: 'Un marché.' }))
    await useGraphStore.getState().saveDialogue()

    expect(putBody().document.scene).toMatchObject({
      npcs: [{ name: STRAIGHT, entryId: null }],
      brief: 'Un marché.',
    })
    expect(useGraphStore.getState().sceneDirty).toBe(false)

    useGraphStore.getState().markDirty()
    await useGraphStore.getState().saveDialogue()
    expect(putBody(1).document).not.toHaveProperty('scene')
  })

  it('409, fiche non touchée : celle du serveur est gardée et adoptée', async () => {
    await open('a', documentOf([STRAIGHT], sheetOf(STRAIGHT, 'Ancien lieu')))
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce({
      response: {
        status: 409,
        data: { revision: 9, document: documentOf([STRAIGHT], sheetOf(STRAIGHT, 'Lieu serveur')) },
      },
    })

    useGraphStore.getState().markDirty()
    await useGraphStore.getState().saveDialogue()

    expect(putBody(1).document).not.toHaveProperty('scene')
    expect(useGraphStore.getState().scene?.place?.name).toBe('Lieu serveur')
  })

  it('409, fiche changée des deux côtés : chaque champ garde celui qui l’a écrit', async () => {
    await open('a', documentOf([STRAIGHT], sheetOf(STRAIGHT, 'Ancien lieu')))
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce({
      response: {
        status: 409,
        data: { revision: 9, document: documentOf([STRAIGHT], sheetOf(STRAIGHT, 'Lieu serveur')) },
      },
    })

    useGraphStore.getState().updateScene((sheet) => ({ ...sheet, brief: 'Ici' }))
    await useGraphStore.getState().saveDialogue()

    const merged = { brief: 'Ici', place: { name: 'Lieu serveur' }, tones: ['conservé'] }
    expect(putBody(1).document.scene).toMatchObject(merged)
    expect(useGraphStore.getState().scene).toMatchObject(merged)
  })

  it('sans droit d’écriture ou en invité, la fiche ne change pas', async () => {
    await open('a', documentOf([STRAIGHT]), { can_edit: false })
    useGraphStore.getState().updateScene((sheet) => ({ ...sheet, brief: 'Non' }))
    expect(useGraphStore.getState().scene).toBeNull()
    expect(useGraphStore.getState().hasUnsavedChanges).toBe(false)

    useGraphStore.getState().resetGraph()
    await open('a', documentOf([STRAIGHT]))
    useAuthStore.setState({ user: { role: 'guest' } } as never)
    useGraphStore.getState().ensureSceneStored()
    expect(useGraphStore.getState().scene).toBeNull()
  })

  it('un dialogue ouvert après un autre ne garde pas sa fiche', async () => {
    await open('a', documentOf([STRAIGHT], sheetOf(STRAIGHT, 'Forge')))
    await open('b', documentOf(['Autre']))

    expect(useGraphStore.getState().scene).toBeNull()
    expect(useGraphStore.getState().sceneDirty).toBe(false)
  })
})

describe('CTRL+Z sur la fiche', () => {
  const SEARCH = {
    elements: {},
    searchedAt: '2026-12-26T10:00:00Z',
    costEur: 0.01,
    start: { npcs: [], pc: null, place: null, tones: [], brief: '' },
  }
  const state = () => useGraphStore.getState()
  const place = (name: string) => state().updateScene((sheet) => ({ ...sheet, place: { name, entryId: null } }))
  const type = (brief: string) => state().updateScene((sheet) => ({ ...sheet, brief }), 'brief')

  afterEach(() => vi.useRealTimers())

  it('un geste est une étape : annulé, rétabli, annoncé, enregistré', async () => {
    await open('a', documentOf([STRAIGHT], sheetOf(STRAIGHT, 'Forge')))
    place('Caravane')
    await state().saveDialogue()

    state().undo()
    expect(state().scene?.place?.name).toBe('Forge')
    expect(state().historyAnnouncement?.message).toBe('Annulé : fiche de scène')
    await state().saveDialogue()
    expect(putBody(1).document.scene).toMatchObject({ place: { name: 'Forge' } })

    state().redo()
    expect(state().scene?.place?.name).toBe('Caravane')
    expect(state().historyAnnouncement?.message).toBe('Rétabli : fiche de scène')
  })

  it('premier geste annulé : la fiche redevient déduite, et le serveur oublie celle qu’il avait reçue', async () => {
    await open('a', documentOf([STRAIGHT]))
    place('Caravane')
    await state().saveDialogue()

    state().undo()
    await state().saveDialogue()

    expect(state().scene).toBeNull()
    expect(putBody(1).document).toHaveProperty('scene', null)
  })

  it('graphe et fiche se défont chacun à leur tour, sans revenir l’un sur l’autre', async () => {
    await open('a', documentOf([STRAIGHT, STRAIGHT], sheetOf(STRAIGHT, 'Forge')))
    state().deleteNode('node-1')
    place('Caravane')
    state().addNode({
      id: 'node-9',
      type: 'dialogueNode',
      position: { x: 0, y: 0 },
      data: { id: 'node-9', speaker: STRAIGHT, line: '', choices: [] },
    })
    const ids = () => state().nodes.map((node) => node.id)

    state().undo()
    expect([ids(), state().scene?.place?.name]).toEqual([['START'], 'Caravane'])
    state().undo()
    expect([ids(), state().scene?.place?.name]).toEqual([['START'], 'Forge'])
    state().undo()
    expect([ids(), state().scene?.place?.name]).toEqual([['START', 'node-1'], 'Forge'])
  })

  it('après une fusion : mon geste se défait, ce que l’autre a écrit dans la fiche reste', async () => {
    await open('a', documentOf([STRAIGHT], sheetOf(STRAIGHT, 'Ancien lieu')))
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce({
      response: {
        status: 409,
        data: { revision: 9, document: documentOf([STRAIGHT], sheetOf(STRAIGHT, 'Lieu serveur')) },
      },
    })
    type('Ici')
    await state().saveDialogue()

    state().undo()
    expect(state().scene).toMatchObject({ brief: '', place: { name: 'Lieu serveur' } })
  })

  it('brief : une rafale de frappe est une étape, une pause en ouvre une autre', async () => {
    await open('a', documentOf([STRAIGHT], sheetOf(STRAIGHT, 'Forge')))
    vi.useFakeTimers()
    for (const text of ['U', 'Un', 'Un marché']) type(text)
    vi.advanceTimersByTime(1500)
    type('Un marché perdu')
    expect(state().undoStack).toHaveLength(2)

    state().undo()
    expect(state().scene?.brief).toBe('Un marché')
    state().undo()
    expect(state().scene?.brief).toBe('')
  })

  it('résultat arrivé en arrière-plan : ni étape ni pile « rétablir » vidée, et chaque étape le garde', async () => {
    await open('a', documentOf([STRAIGHT]))
    place('Forge')
    place('Caravane')
    state().undo()
    state().receiveInScene((sheet) => ({ ...sheet, gddSearch: SEARCH }))
    expect([state().undoStack.length, state().redoStack.length]).toEqual([1, 1])

    state().redo()
    expect(state().scene).toMatchObject({ place: { name: 'Caravane' }, gddSearch: SEARCH })
    state().undo()
    state().undo()
    // La fiche était déduite : elle garde ce que la recherche a trouvé.
    expect(state().scene).toMatchObject({ npcs: [{ name: STRAIGHT, entryId: null }], gddSearch: SEARCH })
    expect(state().scene).not.toHaveProperty('castDeduced')
    expect(state().scene?.place ?? null).toBeNull()

    await open('b', documentOf([STRAIGHT]))
    expect(state().sheetArrivals).toEqual([])
  })

  it('résultat reçu puis remplacé par celui d’un autre auteur : annuler garde le dernier', async () => {
    const other = { ...SEARCH, costEur: 0.02 }
    await open('a', documentOf([STRAIGHT], sheetOf(STRAIGHT, 'Forge')))
    place('Caravane')
    state().receiveInScene((sheet) => ({ ...sheet, gddSearch: SEARCH }))
    await state().saveDialogue()
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce({
      response: {
        status: 409,
        data: { revision: 9, document: documentOf([STRAIGHT], { ...sheetOf(STRAIGHT, 'Caravane'), gddSearch: other }) },
      },
    })
    state().markDirty()
    await state().saveDialogue()

    state().undo()
    expect(state().scene).toMatchObject({ place: { name: 'Forge' }, gddSearch: { costEur: 0.02 } })
  })

  it('version restaurée puis annulée : le résultat arrivé entre-temps reste', async () => {
    await open('a', documentOf([STRAIGHT], sheetOf(STRAIGHT, 'Forge')))
    state().restoreSceneVersion({ document: documentOf([STRAIGHT]), scene: sheetOf(STRAIGHT, 'Ancien lieu'), layout: {} } as never)
    state().receiveInScene((sheet) => ({ ...sheet, gddSearch: SEARCH }))

    state().undo()
    expect(state().scene).toMatchObject({ place: { name: 'Forge' }, gddSearch: SEARCH })
  })

  it('valeur inchangée, ou fiche déduite enregistrée par une génération : aucune étape', async () => {
    await open('a', documentOf([STRAIGHT], sheetOf(STRAIGHT, 'Forge')))
    place('Forge')
    expect(state()).toMatchObject({ undoStack: [], hasUnsavedChanges: false })

    await open('b', documentOf([STRAIGHT]))
    state().ensureSceneStored()
    expect(state().scene?.npcs).toEqual([{ name: STRAIGHT, entryId: null }])
    expect(state()).toMatchObject({ undoStack: [], sceneDirty: true, hasUnsavedChanges: true })
  })
})

describe('écritures concurrentes', () => {
  /** PUT retenu : le test choisit quand il aboutit ou échoue. */
  function heldPut() {
    let release!: (value: { revision: number }) => void
    let fail!: (reason: unknown) => void
    vi.mocked(documentsAPI.putDocument).mockImplementationOnce(
      () =>
        new Promise((resolve, reject) => {
          release = resolve
          fail = reject
        }),
    )
    return {
      release: () => release({ revision: 4 }),
      conflict: (document: Record<string, unknown>) =>
        fail({ response: { status: 409, data: { revision: 9, document } } }),
    }
  }

  const brief = (value: string) =>
    useGraphStore.getState().updateScene((sheet) => ({ ...sheet, brief: value }))

  it('fiche modifiée pendant un PUT : elle reste à envoyer, et le PUT suivant porte la nouvelle', async () => {
    await open('a', documentOf([STRAIGHT], sheetOf(STRAIGHT, 'Forge')))
    brief('Première')
    const put = heldPut()

    const saving = useGraphStore.getState().saveDialogue()
    await vi.waitFor(() => expect(documentsAPI.putDocument).toHaveBeenCalledTimes(1))
    brief('Seconde')
    put.release()
    await saving

    expect(putBody(0).document.scene).toMatchObject({ brief: 'Première' })
    expect(useGraphStore.getState().sceneDirty).toBe(true)

    await useGraphStore.getState().saveDialogue()
    expect(putBody(1).document.scene).toMatchObject({ brief: 'Seconde' })
    expect(useGraphStore.getState().sceneDirty).toBe(false)
  })

  it('409 après une retouche faite pendant le PUT : elle part avec la fiche du serveur', async () => {
    await open('a', documentOf([STRAIGHT], sheetOf(STRAIGHT, 'Ancien lieu')))
    useGraphStore.getState().markDirty()
    const put = heldPut()

    const saving = useGraphStore.getState().saveDialogue()
    await vi.waitFor(() => expect(documentsAPI.putDocument).toHaveBeenCalledTimes(1))
    brief('Écrit pendant le PUT')
    put.conflict(documentOf([STRAIGHT], sheetOf(STRAIGHT, 'Lieu serveur')))
    await saving

    const merged = { brief: 'Écrit pendant le PUT', place: { name: 'Lieu serveur' } }
    expect(putBody(1).document.scene).toMatchObject(merged)
    expect(useGraphStore.getState().scene).toMatchObject(merged)
    expect(useGraphStore.getState().sceneDirty).toBe(false)
  })

  it('409 d’un dialogue quitté : sa fiche serveur ne se pose pas sur le nouveau', async () => {
    await open('a', documentOf([STRAIGHT], sheetOf(STRAIGHT, 'Lieu de A')))
    useGraphStore.getState().markDirty()
    const put = heldPut()

    const saving = useGraphStore.getState().saveDialogue()
    await vi.waitFor(() => expect(documentsAPI.putDocument).toHaveBeenCalledTimes(1))
    useGraphStore.getState().incrementLoadSeq()
    await open('b', documentOf(['PNJ de B'], sheetOf('PNJ de B', 'Lieu de B')))
    put.conflict(documentOf([STRAIGHT], sheetOf(STRAIGHT, 'Lieu serveur de A')))
    await saving

    expect(useGraphStore.getState().scene?.place?.name).toBe('Lieu de B')
  })
})

describe('graphies des locuteurs', () => {
  it('aucun speaker ne change à l’ouverture ; le clic les réécrit en un seul CTRL+Z', async () => {
    await open('a', documentOf([STRAIGHT, STRAIGHT, CURLY, CURLY]))
    const speakers = () =>
      useGraphStore
        .getState()
        .nodes.filter((node) => node.type === 'dialogueNode')
        .map((node) => node.data.speaker)

    expect(speakers()).toEqual([STRAIGHT, STRAIGHT, CURLY, CURLY])

    useGraphStore.getState().rewriteSpeakers(['node-2', 'node-3'], STRAIGHT)
    expect(speakers()).toEqual([STRAIGHT, STRAIGHT, STRAIGHT, STRAIGHT])
    expect(useGraphStore.getState().scene?.npcs).toEqual([{ name: STRAIGHT, entryId: null }])

    useGraphStore.getState().undo()
    expect(speakers()).toEqual([STRAIGHT, STRAIGHT, CURLY, CURLY])
    expect(useGraphStore.getState().canUndo()).toBe(false)
  })
})

describe('générations du dialogue ouvert', () => {
  const llmBefore = { model: useLLMStore.getState().model, reasoningEffort: useLLMStore.getState().reasoningEffort }
  afterEach(() => {
    useLLMStore.setState(llmBefore)
  })

  const generatedNode = () =>
    useGraphStore.getState().nodes.find((node) => node.id === 'node-gen')?.data

  it('suite : le nœud écrit garde les fiches et l’empreinte que le serveur a notées', async () => {
    const noted = { locations_full: ['Forge'], searched_fiches: { species: ['x'] } }
    vi.mocked(graphAPI.generateNode).mockResolvedValue({
      node: { id: 'node-gen', speaker: STRAIGHT, line: '« Bien. »' },
      suggested_connections: [],
      parent_node_id: 'START',
      context_gdd_content_fingerprint: 'v2:abc',
      context_gdd_selections: noted,
    })
    await open('a', documentOf([STRAIGHT], sheetOf(STRAIGHT, 'Forge')))

    await useGraphStore.getState().generateFromNode('START', 'Suite', {})

    expect(generatedNode()).toMatchObject({
      contextGddContentFingerprint: 'v2:abc',
      gddContextSelectionsSnapshot: noted,
    })
  })

  it('la recherche de la scène part avec la génération (15.4)', async () => {
    const element = { id: 'x', mode: 'full', section_filters: null, justification: { reason: 'deduction', proof: null } }
    await open('a', documentOf([STRAIGHT], {
      ...sheetOf(STRAIGHT, 'Forge'),
      gddSearch: {
        elements: { species: { Moribandons: { ...element, sections: [], sections_chosen: false } } },
        searchedAt: '2026-12-24T10:00:00.000Z',
        costEur: 0.01,
        start: { npcs: [], pc: null, place: null, tones: [], brief: '' },
      },
    }))

    await useGraphStore.getState().generateFromNode('START', 'Suite', {})

    const sent = vi.mocked(graphAPI.generateNode).mock.calls[0][0].context_selections
    expect(sent?.gdd_search).toEqual({ selected_elements: { species: { Moribandons: element } } })
  })

  it('budget de la fiche et raisonnement de session partent avec la génération (20.25)', async () => {
    useLLMStore.setState({ model: 'gpt-6.2-sol', reasoningEffort: 'high' })
    await open('a', documentOf([STRAIGHT], { ...sheetOf(STRAIGHT, 'Forge'), contextBudget: 20000 }))

    await useGraphStore.getState().generateFromNode('START', 'Suite', {})

    expect(vi.mocked(graphAPI.generateNode).mock.calls[0][0]).toMatchObject({
      max_context_tokens: 20000,
      reasoning_effort: 'high',
    })
  })

  it('une déduction sans PNJ ni PJ n’est pas enregistrée : elle sera refaite', async () => {
    await open('a', {
      schemaVersion: '1.2.0',
      nodes: [{ id: 'START', speaker: '', line: '…' }],
    })

    await useGraphStore.getState().generateFromNode('START', 'Suite', {})

    expect(graphAPI.generateNode).toHaveBeenCalled()
    expect(useGraphStore.getState().scene).toBeNull()
    expect(useGraphStore.getState().sceneDirty).toBe(false)
  })

  it('scène A après B : la suite dans A ne part qu’avec A, quoi que passe l’appelant', async () => {
    await open('b', documentOf(['PNJ de B'], sheetOf('PNJ de B', 'Lieu de B', 'Brief de B')))
    await open('a', documentOf(['PNJ de A'], sheetOf('PNJ de A', 'Lieu de A', 'Brief de A')))

    await useGraphStore.getState().generateFromNode('START', 'Plus sec', {
      context_selections: { characters_full: ['PNJ de B', 'Fiche de B'], locations_full: ['Lieu de B'] },
      npc_speaker_id: 'PNJ de B',
      player_character_id: 'Uresaïr',
    })

    const request = vi.mocked(graphAPI.generateNode).mock.calls[0][0]
    expect(request.npc_speaker_id).toBe('PNJ de A')
    expect(request.player_character_id).toBe('Vethraak')
    expect(request.context_selections).toMatchObject({
      scene_location: { lieu: 'Lieu de A' },
      characters_full: ['PNJ de A'],
    })
    expect(JSON.stringify(request.context_selections)).not.toContain('de B')
    expect(request.user_instructions).toBe('Brief de la scène : Brief de A\n\nPlus sec')

    const generated = useGraphStore.getState().nodes.find((node) => node.id === 'node-gen')
    expect(generated?.data.lastGenerationInstructions).toBe('Plus sec')
  })

  it('la première génération enregistre la fiche déduite', async () => {
    await open('a', documentOf([STRAIGHT]))

    await useGraphStore.getState().generateFromNode('START', 'Suite', {})

    expect(useGraphStore.getState().scene?.npcs).toEqual([{ name: STRAIGHT, entryId: null }])
    expect(useGraphStore.getState().sceneDirty).toBe(true)
  })
})
