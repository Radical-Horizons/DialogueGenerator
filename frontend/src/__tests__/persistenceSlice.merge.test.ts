/**
 * 409 de révision : la scène ouverte et la version du serveur sont réunies (`sceneMerge`), dans le
 * graphe comme dans l'envoi, sans perdre une frappe ni fausser l'annulation.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Node } from 'reactflow'
import * as documentsAPI from '../api/documents'
import { useGraphStore } from '../store/graphStore'
import { announceServerVersion } from '../store/utils/announceServerVersion'
import { newChoiceId } from '../utils/stableChoiceId'

vi.mock('../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn(),
  putDocument: vi.fn(),
  putLayout: vi.fn(),
  putDocumentKeepalive: vi.fn(),
  putLayoutKeepalive: vi.fn(),
}))
vi.mock('../store/utils/announceServerVersion', { spy: true })
vi.mock('../api/graph', () => ({ validateGraph: vi.fn().mockResolvedValue({ errors: [], warnings: [] }) }))

type Reply = Record<string, unknown>

const reply = (id: string, line: string, extra: Reply = {}): Reply => ({ id, speaker: 'Korga', line, ...extra })
const BASE = [reply('A', 'a0', { nextNode: 'B' }), reply('B', 'b0', { nextNode: 'C' }), reply('C', 'c0')]
const at = (x: number) => ({ x, y: 0 })
const POSITIONS = { A: at(0), B: at(500), C: at(1000) }

const state = () => useGraphStore.getState()
const nodeOf = (id: string) => state().nodes.find((node) => node.id === id) as Node
const lines = () => Object.fromEntries(state().nodes.map((node) => [node.id, node.data.line]))
const type = (id: string, line: string) => state().updateNode(id, { data: { ...nodeOf(id).data, line } })

const documentOf = (nodes: Reply[], extra: Reply = {}) => ({ schemaVersion: '1.1.0', title: 'Atelier', nodes, ...extra })

function conflict(
  nodes: Reply[],
  revision: number,
  { saveId, recoveredRevision, recoveredFromRevision, ...extra }: Reply = {},
) {
  const data = { document: documentOf(nodes, extra), revision, saveId, recoveredRevision, recoveredFromRevision }
  return Object.assign(new Error('Conflit'), { response: { status: 409, data } })
}

const serveLayout = (nodesLR: Record<string, unknown>, revision: number) =>
  vi.mocked(documentsAPI.getLayout).mockResolvedValue({ layout: { nodes: {}, nodesLR }, revision })

async function open(id = 'scene') {
  vi.mocked(documentsAPI.getDocument).mockResolvedValue({
    document: documentOf(BASE),
    schemaVersion: '1.1.0',
    revision: 3,
  })
  serveLayout(POSITIONS, 1)
  state().incrementLoadSeq()
  await state().loadDialogueByDocumentId(id)
}

/** Compte rendu de la dernière fusion annoncée à l'auteur. */
const announced = () => vi.mocked(announceServerVersion).mock.calls.at(-1)?.[0].merge

const puts = () => vi.mocked(documentsAPI.putDocument).mock.calls.map(([, body]) => body)
const sentLines = (put: ReturnType<typeof puts>[number]) =>
  Object.fromEntries((put.document.nodes as Reply[]).map((node) => [node.id, node.line]))

beforeEach(async () => {
  vi.clearAllMocks()
  vi.mocked(documentsAPI.putDocument).mockReset().mockResolvedValue({ revision: 10 })
  vi.mocked(documentsAPI.putLayout).mockReset().mockResolvedValue({ revision: 2 })
  vi.mocked(documentsAPI.putDocumentKeepalive).mockReset().mockResolvedValue(null)
  vi.mocked(documentsAPI.putLayoutKeepalive).mockReset().mockResolvedValue(null)
  state().resetGraph()
  useGraphStore.setState({ pendingVersionOrigins: {} })
  await open()
})

describe('saveDialogue — réunir les deux versions', () => {
  it('chacun sa réplique : le graphe et l’envoi portent les deux, l’état remplacé se garde', async () => {
    type('A', 'a, ici')
    const untouched = nodeOf('C')
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(conflict([BASE[0], reply('B', 'b, ailleurs', { nextNode: 'C' }), BASE[2]], 9))

    await state().saveDialogue()

    expect(puts()).toHaveLength(2)
    expect(puts()[1]).toMatchObject({ revision: 9, versionOrigin: 'merge' })
    expect(sentLines(puts()[1])).toEqual({ A: 'a, ici', B: 'b, ailleurs', C: 'c0' })
    expect(lines()).toEqual({ A: 'a, ici', B: 'b, ailleurs', C: 'c0' })
    expect(nodeOf('C')).toBe(untouched)
    expect(vi.mocked(announceServerVersion).mock.calls).toEqual([
      [
        { origin: 'merge', merge: { collided: [], collidedHeader: [], restored: [] } },
        { documentId: 'scene', title: 'Atelier', isOpen: true },
      ],
    ])
    expect(state()).toMatchObject({
      documentRevision: 10,
      hasUnsavedChanges: false,
      syncStatus: 'synced',
      pendingVersionOrigins: {},
    })
    expect(documentsAPI.putLayout).not.toHaveBeenCalled()
  })

  it('la même réplique des deux côtés : la saisie reste, l’autre texte est gardé comme version', async () => {
    type('A', 'a, ici')
    state().setDocumentTitle('Ici')
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(
      conflict([reply('A', 'a, ailleurs', { nextNode: 'B' }), BASE[1], BASE[2]], 9, { title: 'Ailleurs' }),
    )

    await state().saveDialogue()

    expect(puts()[1]).toMatchObject({ versionOrigin: 'conflict', document: { title: 'Ici' } })
    expect(sentLines(puts()[1]).A).toBe('a, ici')
    expect(announced()).toEqual({ collided: ['A'], collidedHeader: ['title'], restored: [] })
  })

  it('une réplique ajoutée là-bas arrive avec sa position, une supprimée là-bas part', async () => {
    state().setSelectedNode('C')
    type('A', 'a, ici')
    serveLayout({ ...POSITIONS, N: at(1500) }, 4)
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(
      conflict([BASE[0], reply('B', 'b0', { nextNode: 'N' }), reply('N', 'neuve')], 9),
    )

    await state().saveDialogue()

    expect(lines()).toEqual({ A: 'a, ici', B: 'b0', N: 'neuve' })
    expect(nodeOf('N').position).toEqual(at(1500))
    expect(state().edges.map(({ source, target }) => [source, target])).toEqual([['A', 'B'], ['B', 'N']])
    expect(state().selectedNodeId).toBeNull()
    expect(state().dialogueMetadata).toMatchObject({ node_count: 3, edge_count: 2 })
  })

  it('chacun ajoute une réponse à la même réplique : elle a les deux', async () => {
    const mine = state().addChoice('C')!
    state().updateChoiceText('C', mine, 'Ici')
    const theirs = newChoiceId('C')
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(
      conflict([BASE[0], BASE[1], reply('C', 'c0', { choices: [{ choiceId: theirs, text: 'Ailleurs', targetNode: 'END' }] })], 9),
    )
    await state().saveDialogue()
    const choices = nodeOf('C').data.choices as Reply[]
    expect(new Map(choices.map(({ choiceId, text }) => [choiceId, text]))).toEqual(
      new Map([[mine, 'Ici'], [theirs, 'Ailleurs']]),
    )
    expect(announced()?.collided).toEqual([])
  })

  it('une suite écrite là-bas, la première réponse ici : la réponse y mène, la suite n’est pas orpheline', async () => {
    const mine = state().addChoice('C')!
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(
      conflict([BASE[0], BASE[1], reply('C', 'c0', { nextNode: 'N' }), reply('N', 'payée')], 9),
    )
    await state().saveDialogue()
    expect(nodeOf('C').data.choices).toMatchObject([{ choiceId: mine, targetNode: 'N' }])
    expect(state().edges.filter(({ source }) => source === 'C').map(({ target }) => target)).toEqual(['N'])
    expect(announced()).toEqual({ collided: [], collidedHeader: [], restored: [] })
  })

  it('une frappe faite pendant l’envoi puis pendant la fusion part avec elle', async () => {
    type('A', 'a, i')
    let refuse!: (error: unknown) => void
    let answerLayout!: (layout: { layout: Reply; revision: number }) => void
    vi.mocked(documentsAPI.putDocument).mockImplementationOnce(() => new Promise((_, reject) => { refuse = reject }))
    vi.mocked(documentsAPI.getLayout).mockImplementationOnce(() => new Promise((resolve) => { answerLayout = resolve }))
    const saving = state().saveDialogue()
    type('A', 'a, ic')
    refuse(conflict([BASE[0], reply('B', 'b, ailleurs', { nextNode: 'C' }), BASE[2]], 9))
    await vi.waitFor(() => expect(documentsAPI.getLayout).toHaveBeenCalledTimes(2))
    type('A', 'a, ici')
    answerLayout({ layout: { nodesLR: POSITIONS }, revision: 1 })
    await saving

    expect(sentLines(puts()[1])).toMatchObject({ A: 'a, ici', B: 'b, ailleurs' })
    expect(lines()).toMatchObject({ A: 'a, ici', B: 'b, ailleurs' })
    expect(state().hasUnsavedChanges).toBe(false)
  })

  it('deux conflits de suite : chaque version passe, l’annonce les réunit', async () => {
    type('A', 'a, ici')
    vi.mocked(documentsAPI.putDocument)
      .mockRejectedValueOnce(conflict([reply('A', 'a, ailleurs', { nextNode: 'B' }), BASE[1], BASE[2]], 9))
      .mockRejectedValueOnce(
        conflict([reply('A', 'a, ailleurs', { nextNode: 'B' }), BASE[1], reply('C', 'c, ailleurs')], 11),
      )
    await state().saveDialogue()
    expect(puts()[2]).toMatchObject({ revision: 11, versionOrigin: 'conflict' })
    expect(sentLines(puts()[2])).toEqual({ A: 'a, ici', B: 'b0', C: 'c, ailleurs' })
    expect(announced()?.collided).toEqual(['A'])
  })

  it('l’enregistrement suivant part de la fusion : l’autre texte n’est plus une modification', async () => {
    type('A', 'a, ici')
    const elsewhere = [BASE[0], reply('B', 'b, ailleurs', { nextNode: 'C' }), BASE[2]]
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(conflict(elsewhere, 9))
    await state().saveDialogue()
    type('B', 'b, ici ensuite')
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(
      conflict([reply('A', 'a, ici', { nextNode: 'B' }), elsewhere[1], reply('C', 'c, ailleurs')], 12),
    )
    await state().saveDialogue()
    expect(sentLines(puts().at(-1)!)).toEqual({ A: 'a, ici', B: 'b, ici ensuite', C: 'c, ailleurs' })
    expect(announced()?.collided).toEqual([])
  })

  it('un lot en attente de marque garde la sienne si rien ne se touche', async () => {
    state().markVersionOrigin('lot')
    type('A', 'a, ici')
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(conflict([BASE[0], BASE[1], reply('C', 'c1')], 9))
    await state().saveDialogue()
    expect(puts()[1].versionOrigin).toBe('lot')
  })
})

describe('annuler après une fusion', () => {
  const elsewhere = [BASE[0], reply('B', 'b, ailleurs', { nextNode: 'N' }), reply('N', 'neuve')]

  it('ne reprend que les gestes d’ici, et refaire les rend', async () => {
    type('A', 'a, ici')
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(conflict(elsewhere, 9))
    await state().saveDialogue()
    expect(state().undoStack).toHaveLength(1)

    state().undo()
    expect(lines()).toEqual({ A: 'a0', B: 'b, ailleurs', N: 'neuve' })
    await state().saveDialogue()
    expect(sentLines(puts().at(-1)!)).toEqual({ A: 'a0', B: 'b, ailleurs', N: 'neuve' })

    state().redo()
    expect(lines()).toEqual({ A: 'a, ici', B: 'b, ailleurs', N: 'neuve' })
  })

  it('une étape d’avant plusieurs fusions les rejoue toutes, dans l’ordre', async () => {
    type('A', 'a, ici')
    vi.mocked(documentsAPI.putDocument)
      .mockRejectedValueOnce(conflict([BASE[0], reply('B', 'b1', { nextNode: 'C' }), BASE[2]], 9))
      .mockRejectedValueOnce(conflict([BASE[0], reply('B', 'b2', { nextNode: 'C' }), BASE[2]], 11))
    await state().saveDialogue()
    state().undo()
    expect(lines()).toEqual({ A: 'a0', B: 'b2', C: 'c0' })
  })

  it('une collision annulée rend le texte de l’autre version', async () => {
    type('A', 'a, ici')
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(
      conflict([reply('A', 'a, ailleurs', { nextNode: 'B' }), BASE[1], BASE[2]], 9),
    )
    await state().saveDialogue()
    state().undo()
    expect(lines().A).toBe('a, ailleurs')
  })
})

describe('ce qui n’est pas une autre version', () => {
  it('un envoi reçu dont la réponse s’est perdue : ni fusion annoncée, ni version gardée', async () => {
    type('A', 'a, ici')
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(
      Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }),
    )
    await expect(state().saveDialogue()).rejects.toThrow()
    const lost = puts()[0]
    type('A', 'a, ici, et la suite')
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(
      conflict(lost.document.nodes as Reply[], 4, { saveId: lost.saveId }),
    )

    await state().saveDialogue()

    expect(announced()).toBeUndefined()
    expect(puts()[2]).toMatchObject({ revision: 4 })
    expect(puts()[2].versionOrigin).toBeUndefined()
    expect(sentLines(puts()[2]).A).toBe('a, ici, et la suite')
  })
})

describe('page ouverte en http par une adresse IP', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('sans `crypto.randomUUID`, la scène s’écrit et s’enregistre', async () => {
    const { crypto } = globalThis
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) })
    const added = state().createEmptyNode(at(1500))
    state().addNode(added)
    expect(state().addChoice(added.id)).not.toBeNull()
    type('A', 'a, au téléphone')

    await state().saveDialogue()

    expect(sentLines(puts()[0])).toMatchObject({ A: 'a, au téléphone', [added.id]: '' })
    expect(state()).toMatchObject({ syncStatus: 'synced', hasUnsavedChanges: false })
  })
})

describe('page ou scène quittée pendant l’envoi', () => {
  it('départ de la page : la révision devinée ne vaut que si l’envoi en vol l’a écrite', async () => {
    type('A', 'a, i')
    let refuse!: (error: unknown) => void
    vi.mocked(documentsAPI.putDocument).mockImplementationOnce(() => new Promise((_, reject) => { refuse = reject }))
    const first = state().saveDialogue()
    type('A', 'a, ici')
    const elsewhere = [BASE[0], reply('B', 'b, ailleurs', { nextNode: 'C' }), BASE[2]]
    // Un autre a écrit la révision 4 que l'envoi en vol visait : le serveur refuse les deux.
    vi.mocked(documentsAPI.putDocumentKeepalive).mockRejectedValueOnce(conflict(elsewhere, 4, { saveId: 'ailleurs' }))
    const leaving = state().saveDialogue({ keepalive: true })
    const [, body] = vi.mocked(documentsAPI.putDocumentKeepalive).mock.calls[0]
    expect(body).toMatchObject({ revision: 4, afterSaveId: puts()[0].saveId })

    refuse(conflict(elsewhere, 4, { saveId: 'ailleurs' }))
    await Promise.all([first, leaving])

    // Un seul des deux réunit les versions, et sa relance ne devine plus rien.
    const resent = [...vi.mocked(documentsAPI.putDocumentKeepalive).mock.calls.slice(1).map(([, b]) => b)]
    expect(resent).toHaveLength(1)
    expect(resent[0]).toMatchObject({ revision: 4, versionOrigin: 'merge' })
    expect(resent[0].afterSaveId).toBeUndefined()
    expect(sentLines(resent[0])).toEqual({ A: 'a, ici', B: 'b, ailleurs', C: 'c0' })
    expect(lines()).toEqual({ A: 'a, ici', B: 'b, ailleurs', C: 'c0' })
  })

  it('dépassé pendant qu’il relit la disposition : il se retire, l’enregistrement de départ réunit seul', async () => {
    type('A', 'a, i')
    const elsewhere = [BASE[0], reply('B', 'b, ailleurs', { nextNode: 'C' }), BASE[2]]
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(conflict(elsewhere, 9))
    let answerLayout!: (layout: { layout: Reply; revision: number }) => void
    vi.mocked(documentsAPI.getLayout).mockImplementationOnce(() => new Promise((resolve) => { answerLayout = resolve }))
    const first = state().saveDialogue()
    await vi.waitFor(() => expect(documentsAPI.getLayout).toHaveBeenCalledTimes(2))
    type('A', 'a, ici')
    vi.mocked(documentsAPI.putDocumentKeepalive)
      .mockRejectedValueOnce(conflict(elsewhere, 9))
      .mockResolvedValueOnce({ revision: 10 })
    await state().saveDialogue({ keepalive: true })
    answerLayout({ layout: { nodesLR: POSITIONS }, revision: 1 })
    await first

    expect(puts()).toHaveLength(1)
    expect(state().remoteChanges).toHaveLength(1)
    expect(state()).toMatchObject({ documentRevision: 10, hasUnsavedChanges: false })
    expect(lines()).toEqual({ A: 'a, ici', B: 'b, ailleurs', C: 'c0' })
  })

  it('autre scène ouverte : la fusion part, le graphe affiché n’en voit rien', async () => {
    type('A', 'a, ici')
    let refuse!: (error: unknown) => void
    vi.mocked(documentsAPI.putDocument).mockImplementationOnce(() => new Promise((_, reject) => { refuse = reject }))
    const saving = state().saveDialogue()
    await open('autre')
    const shown = state().nodes
    refuse(conflict([reply('A', 'a, ailleurs', { nextNode: 'B' }), reply('B', 'b, ailleurs', { nextNode: 'C' }), BASE[2]], 9))
    await saving

    const [target, body] = vi.mocked(documentsAPI.putDocument).mock.calls[1]
    expect(target).toBe('scene')
    expect(body).toMatchObject({ revision: 9, versionOrigin: 'conflict' })
    expect(sentLines(body)).toEqual({ A: 'a, ici', B: 'b, ailleurs', C: 'c0' })
    expect(announceServerVersion).toHaveBeenCalledExactlyOnceWith(
      { origin: 'conflict', merge: expect.objectContaining({ collided: ['A'] }) },
      { documentId: 'scene', title: 'Atelier', isOpen: false },
    )
    expect(state().nodes).toBe(shown)
    expect(state()).toMatchObject({ documentRevision: 3, remoteChanges: [], pendingVersionOrigins: {} })
  })
})

describe('scène récupérée d’une sauvegarde pendant qu’elle restait ouverte', () => {
  /** État de la sauvegarde : la réplique C n'y est pas encore, B y a son ancien texte. */
  const archived = [reply('A', 'a, ancien', { nextNode: 'B' }), reply('B', 'b, ancien')]
  const recovered = () => conflict(archived, 9_000, { title: 'Ancien titre', recoveredRevision: 9_000 })

  it('l’onglet envoie sa scène entière : rien de ce que la sauvegarde n’a pas n’est retiré', async () => {
    type('A', 'a, ici')
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(recovered())
    const shown = nodeOf('C')

    await state().saveDialogue()

    expect(puts()[1]).toMatchObject({
      revision: 9_000,
      versionOrigin: 'recovery',
      recoveredFromRevision: 3,
      document: { title: 'Atelier' },
    })
    expect(sentLines(puts()[1])).toEqual({ A: 'a, ici', B: 'b0', C: 'c0' })
    expect(nodeOf('C')).toBe(shown)
    expect(announceServerVersion).toHaveBeenCalledExactlyOnceWith(
      { origin: 'recovery', recovery: { from: 3, isWorkedOn: false } },
      { documentId: 'scene', title: 'Atelier', isOpen: true },
    )
    expect(state()).toMatchObject({ documentRevision: 10, hasUnsavedChanges: false, pendingVersionOrigins: {} })
  })

  it('un titre jamais retouché ici repart aussi : le document porte celui de l’onglet', async () => {
    type('A', 'a, ici')
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(recovered())
    await state().saveDialogue()
    state().setDocumentTitle('Ici')
    await state().saveDialogue()
    expect(puts().map(({ document }) => document.title)).toEqual(['Atelier', 'Atelier', 'Ici'])
  })

  it('scène quittée avant la réponse : la même règle, sans toucher au graphe affiché', async () => {
    type('A', 'a, ici')
    let refuse!: (error: unknown) => void
    vi.mocked(documentsAPI.putDocument).mockImplementationOnce(() => new Promise((_, reject) => { refuse = reject }))
    const saving = state().saveDialogue()
    await open('autre')
    const shown = state().nodes
    refuse(recovered())
    await saving

    expect(puts()[1]).toMatchObject({ revision: 9_000, versionOrigin: 'recovery' })
    expect(sentLines(puts()[1])).toEqual({ A: 'a, ici', B: 'b0', C: 'c0' })
    expect(state().nodes).toBe(shown)
  })

  it('un second conflit se réunit : il part de l’état récupéré', async () => {
    type('A', 'a, ici')
    vi.mocked(documentsAPI.putDocument)
      .mockRejectedValueOnce(recovered())
      .mockRejectedValueOnce(
        conflict([archived[0], reply('B', 'b, ailleurs')], 9_001, { title: 'Ancien titre', recoveredRevision: 9_000 }),
      )
    await state().saveDialogue()
    expect(puts()[2]).toMatchObject({ revision: 9_001, versionOrigin: 'recovery' })
    expect(sentLines(puts()[2])).toEqual({ A: 'a, ici', B: 'b0', C: 'c0' })
    expect(announced()?.collided).toEqual(['B'])
  })

  it('un onglet moins avancé a déjà remis sa scène : celle d’ici reste entière quand même', async () => {
    type('A', 'a, ici')
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(
      conflict([reply('A', 'a, au téléphone')], 9_001, { recoveredRevision: 9_000, recoveredFromRevision: 2 }),
    )
    await state().saveDialogue()

    expect(puts()[1]).toMatchObject({ revision: 9_001, versionOrigin: 'recovery', recoveredFromRevision: 3 })
    expect(sentLines(puts()[1])).toEqual({ A: 'a, ici', B: 'b0', C: 'c0' })
    expect(lines()).toEqual({ A: 'a, ici', B: 'b0', C: 'c0' })
    expect(announceServerVersion).toHaveBeenCalledExactlyOnceWith(
      { origin: 'recovery', recovery: { from: 3, isWorkedOn: true } },
      expect.anything(),
    )
  })

  it('un onglet plus avancé a remis la sienne : la saisie d’ici s’y réunit', async () => {
    type('A', 'a, ici')
    const theirs = [BASE[0], reply('B', 'b, du jour', { nextNode: 'C' }), reply('C', 'c0', { nextNode: 'D' }), reply('D', 'd, du jour')]
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(
      conflict(theirs, 9_001, { recoveredRevision: 9_000, recoveredFromRevision: 6 }),
    )
    await state().saveDialogue()

    expect(puts()[1]).toMatchObject({ revision: 9_001, versionOrigin: 'merge' })
    expect(puts()[1]).not.toHaveProperty('recoveredFromRevision')
    expect(sentLines(puts()[1])).toEqual({ A: 'a, ici', B: 'b, du jour', C: 'c0', D: 'd, du jour' })
  })

  it('récupération plus ancienne que l’onglet : une autre version ordinaire, à réunir', async () => {
    type('A', 'a, ici')
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(
      conflict([BASE[0], reply('B', 'b, ailleurs', { nextNode: 'C' }), BASE[2]], 9, { recoveredRevision: 3 }),
    )
    await state().saveDialogue()
    expect(puts()[1]).toMatchObject({ revision: 9, versionOrigin: 'merge' })
    expect(sentLines(puts()[1])).toEqual({ A: 'a, ici', B: 'b, ailleurs', C: 'c0' })
  })
})

describe('conflit sur la seule disposition', () => {
  it('réunit les positions par carte et relance à la révision du serveur', async () => {
    state()._pushUndoSnapshot()
    state().updateNodePosition('A', at(40))
    vi.mocked(documentsAPI.putLayout)
      .mockRejectedValueOnce(
        Object.assign(new Error('Conflit'), {
          response: { status: 409, data: { layout: { nodes: {}, nodesLR: { ...POSITIONS, C: at(1200) } }, revision: 7 } },
        }),
      )
      .mockResolvedValueOnce({ revision: 8 })

    await state().saveDialogue()

    const [, body] = vi.mocked(documentsAPI.putLayout).mock.calls[1]
    expect(body.revision).toBe(7)
    expect(body.layout.nodesLR).toEqual({ A: at(40), B: at(500), C: at(1200) })
    expect(nodeOf('C').position).toEqual(at(1200))
    expect(state().layoutRevision).toBe(8)
    expect(announced()).toBeUndefined()
    // Une carte bougée ailleurs reste où elle est quand on annule son propre geste.
    state().undo()
    expect([nodeOf('A').position, nodeOf('C').position]).toEqual([at(0), at(1200)])
  })
})
