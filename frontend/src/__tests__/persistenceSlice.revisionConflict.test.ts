/**
 * Autosave fiable : un 409 de révision ne doit pas bloquer les sauvegardes suivantes. La saisie est
 * réunie à la version du serveur et repart de sa révision (fusion : `persistenceSlice.merge.test.ts`).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useGraphStore } from '../store/graphStore'
import { toastManager } from '../store/toastStore'
import * as documentsAPI from '../api/documents'

vi.mock('../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn(),
  putDocument: vi.fn(),
  putLayout: vi.fn(),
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

const sampleDocument = {
  schemaVersion: '1.1.0',
  nodes: [
    { id: 'START', speaker: 'NPC', line: 'Hello', nextNode: 'END' },
    { id: 'END', line: '' },
  ],
}

function revisionConflict(revision: number) {
  return { response: { status: 409, data: { revision, document: sampleDocument } }, message: 'HTTP 409' }
}

function layoutConflict(revision: number) {
  return { response: { status: 409, data: { revision, layout: CARDS_LAYOUT } }, message: 'HTTP 409' }
}

/** Cartes déjà rangées : l'ouverture n'enregistre aucune première disposition. */
const CARDS_LAYOUT = { nodesLR: { START: { x: 0, y: 0 }, END: { x: 520, y: 0 } } }

async function loadDirtyDialogue() {
  vi.mocked(documentsAPI.getDocument).mockResolvedValue({
    document: sampleDocument,
    schemaVersion: '1.1.0',
    revision: 3,
  })
  vi.mocked(documentsAPI.getLayout).mockResolvedValue({
    layout: CARDS_LAYOUT,
    revision: 2,
  })
  await useGraphStore.getState().loadDialogueByDocumentId('doc')
  useGraphStore.getState().updateNode('START', { data: { line: 'Modifié', speaker: 'NPC' } })
  // Une carte déplacée : sans elle, la disposition que le serveur tient ne repartirait pas.
  useGraphStore.getState().updateNodePosition('END', { x: 560, y: 40 })
}

describe('saveDialogue — conflit de révision', () => {
  beforeEach(() => {
    vi.mocked(documentsAPI.getDocument).mockReset()
    vi.mocked(documentsAPI.getLayout).mockReset()
    vi.mocked(documentsAPI.putDocument).mockReset()
    vi.mocked(documentsAPI.putLayout).mockReset()
    vi.mocked(documentsAPI.putDocumentKeepalive).mockReset().mockResolvedValue(null)
    vi.mocked(documentsAPI.putLayoutKeepalive).mockReset().mockResolvedValue(null)
    useGraphStore.getState().resetGraph()
  })

  it('409 sur le document : reprend la révision document du serveur et relance une fois', async () => {
    await loadDirtyDialogue()
    vi.mocked(documentsAPI.putDocument)
      .mockRejectedValueOnce(revisionConflict(9))
      .mockResolvedValueOnce({ revision: 10 })
    vi.mocked(documentsAPI.putLayout).mockResolvedValue({ revision: 3 })

    const show = vi.spyOn(toastManager, 'show')

    await useGraphStore.getState().saveDialogue()

    const docCalls = vi.mocked(documentsAPI.putDocument).mock.calls
    expect(docCalls).toHaveLength(2)
    expect(docCalls[1][1].revision).toBe(9)
    expect(vi.mocked(documentsAPI.putLayout).mock.calls[0][1].revision).toBe(2)
    const state = useGraphStore.getState()
    expect(state.documentRevision).toBe(10)
    expect(state.layoutRevision).toBe(3)
    expect(state.hasUnsavedChanges).toBe(false)
    expect(state.syncStatus).toBe('synced')
    // Même texte au serveur : rien n'a été réuni, rien à annoncer.
    expect(show).not.toHaveBeenCalled()
    expect(docCalls[1][1].versionOrigin).toBeUndefined()
  })

  it("409 document : le renvoi garde le titre du serveur (renommé dans Édition), pas le titre périmé du graphe", async () => {
    vi.mocked(documentsAPI.getDocument).mockResolvedValue({
      document: { ...sampleDocument, title: 'Ancien titre' },
      schemaVersion: '1.1.0',
      revision: 3,
    })
    vi.mocked(documentsAPI.getLayout).mockResolvedValue({ layout: CARDS_LAYOUT, revision: 2 })
    await useGraphStore.getState().loadDialogueByDocumentId('doc')
    useGraphStore.getState().updateNode('START', { data: { line: 'Modifié', speaker: 'NPC' } })
    vi.mocked(documentsAPI.putDocument)
      .mockRejectedValueOnce({
        response: {
          status: 409,
          data: { revision: 9, document: { ...sampleDocument, title: 'Titre renommé dans Édition' } },
        },
        message: 'HTTP 409',
      })
      .mockResolvedValueOnce({ revision: 10 })
    vi.mocked(documentsAPI.putLayout).mockResolvedValue({ revision: 3 })

    await useGraphStore.getState().saveDialogue()

    const resent = vi.mocked(documentsAPI.putDocument).mock.calls[1][1]
    expect(resent.document.title).toBe('Titre renommé dans Édition')
    expect((resent.document.nodes as Array<{ line?: string }>)[0].line).toBe('Modifié')
    expect((useGraphStore.getState().document as Record<string, unknown>).title).toBe(
      'Titre renommé dans Édition',
    )
  })

  const localFlag = { flagId: 'LOCAL', type: 'bool' as const, initialValue: false }
  const serverFlag = { flagId: 'SERVEUR', type: 'bool' as const, initialValue: true }

  async function saveThroughConflict(
    serverFlags: unknown[] | undefined,
    edit: () => void = () => {},
  ) {
    vi.mocked(documentsAPI.getDocument).mockResolvedValue({
      document: { ...sampleDocument, dialogueFlags: [localFlag] },
      schemaVersion: '1.1.0',
      revision: 3,
    })
    vi.mocked(documentsAPI.getLayout).mockResolvedValue({ layout: CARDS_LAYOUT, revision: 2 })
    await useGraphStore.getState().loadDialogueByDocumentId('doc')
    useGraphStore.getState().updateNode('START', { data: { line: 'Modifié', speaker: 'NPC' } })
    edit()
    vi.mocked(documentsAPI.putDocument)
      .mockRejectedValueOnce({
        response: {
          status: 409,
          data: {
            revision: 9,
            document: { ...sampleDocument, ...(serverFlags ? { dialogueFlags: serverFlags } : {}) },
          },
        },
        message: 'HTTP 409',
      })
      .mockResolvedValueOnce({ revision: 10 })
    vi.mocked(documentsAPI.putLayout).mockResolvedValue({ revision: 3 })

    await useGraphStore.getState().saveDialogue()

    return vi.mocked(documentsAPI.putDocument).mock.calls[1][1].document
  }

  it('409 sans flags touchés : le renvoi garde ceux du serveur et le graphe les adopte', async () => {
    const resent = await saveThroughConflict([localFlag, serverFlag])

    expect(resent.dialogueFlags).toEqual([localFlag, serverFlag])
    const state = useGraphStore.getState()
    expect(state.dialogueFlagBindings).toEqual([localFlag, serverFlag])
    expect((state.document as Record<string, unknown>).dialogueFlags).toEqual([
      localFlag,
      serverFlag,
    ])
  })

  it('409 sans flags touchés, retirés côté serveur : le renvoi ne les ressuscite pas', async () => {
    const resent = await saveThroughConflict(undefined)

    expect(resent).not.toHaveProperty('dialogueFlags')
    expect(useGraphStore.getState().dialogueFlagBindings).toEqual([])
  })

  it('409 avec un flag modifié ici, retiré là-bas : il reste, avec celui ajouté là-bas', async () => {
    const edited = { ...localFlag, initialValue: true }
    const resent = await saveThroughConflict([serverFlag], () =>
      useGraphStore.getState().upsertDialogueFlagBinding(edited),
    )

    expect(resent.dialogueFlags).toEqual([edited, serverFlag])
    expect(useGraphStore.getState().dialogueFlagBindings).toEqual([edited, serverFlag])
    expect(useGraphStore.getState().hasUnsavedChanges).toBe(false)
  })

  it('409 sur le layout : reprend la révision layout du serveur et relance une fois', async () => {
    await loadDirtyDialogue()
    vi.mocked(documentsAPI.putDocument).mockResolvedValue({ revision: 4 })
    vi.mocked(documentsAPI.putLayout)
      .mockRejectedValueOnce(layoutConflict(7))
      .mockResolvedValueOnce({ revision: 8 })

    await useGraphStore.getState().saveDialogue()

    const layoutCalls = vi.mocked(documentsAPI.putLayout).mock.calls
    expect(layoutCalls).toHaveLength(2)
    expect(layoutCalls[1][1].revision).toBe(7)
    const state = useGraphStore.getState()
    expect(state.documentRevision).toBe(4)
    expect(state.layoutRevision).toBe(8)
    expect(state.hasUnsavedChanges).toBe(false)
  })

  it('409 document sans fin : après six essais l’erreur remonte, l’autosave repartira de cette révision', async () => {
    await loadDirtyDialogue()
    vi.mocked(documentsAPI.putDocument).mockRejectedValue(revisionConflict(12))

    await expect(useGraphStore.getState().saveDialogue()).rejects.toBeDefined()

    const state = useGraphStore.getState()
    expect(state.documentRevision).toBe(12)
    expect(state.layoutRevision).toBe(2)
    expect(state.hasUnsavedChanges).toBe(true)
    expect(documentsAPI.putDocument).toHaveBeenCalledTimes(6)
  })

  it('409 pendant une rafale : le renvoi à la révision serveur emporte la frappe faite entre-temps (20.10)', async () => {
    await loadDirtyDialogue()
    const type = (line: string) =>
      useGraphStore.getState().updateNode('START', { data: { line, speaker: 'NPC' } })
    type('')
    let conflict!: (reason: unknown) => void
    vi.mocked(documentsAPI.putDocument)
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            conflict = reject
          }),
      )
      .mockResolvedValueOnce({ revision: 10 })
    vi.mocked(documentsAPI.putLayout).mockResolvedValue({ revision: 3 })

    const saving = useGraphStore.getState().saveDialogue()
    await vi.waitFor(() => expect(documentsAPI.putDocument).toHaveBeenCalledTimes(1))
    type('abc')
    type('abcdef')
    conflict(revisionConflict(9))
    await saving

    const lineOf = (call: number) =>
      (vi.mocked(documentsAPI.putDocument).mock.calls[call][1].document.nodes as Array<{ id: string; line?: string }>)
        .find((node) => node.id === 'START')?.line
    const calls = vi.mocked(documentsAPI.putDocument).mock.calls
    expect(calls).toHaveLength(2)
    expect(calls[1][1].revision).toBe(9)
    expect(lineOf(1)).toBe('abcdef')
    const state = useGraphStore.getState()
    expect(state.nodes.find((n) => n.id === 'START')?.data.line).toBe('abcdef')
    expect(state.hasUnsavedChanges).toBe(false)
    expect(state.syncStatus).toBe('synced')
    expect(state.documentRevision).toBe(10)
  })

  it("l'autosave enregistre en mode brouillon : une saisie incomplète ne bloque pas toute la persistance", async () => {
    await loadDirtyDialogue()
    vi.mocked(documentsAPI.putDocument).mockResolvedValue({ revision: 4 })
    vi.mocked(documentsAPI.putLayout).mockResolvedValue({ revision: 3 })

    await useGraphStore.getState().saveDialogue()

    expect(vi.mocked(documentsAPI.putDocument).mock.calls[0][1].validationMode).toBe('draft')
  })

  it('en quittant la page, le layout part aussi en keepalive, sans attendre la réponse du document', async () => {
    await loadDirtyDialogue()
    let resolveDocument: (value: { revision: number }) => void = () => {}
    vi.mocked(documentsAPI.putDocumentKeepalive).mockReturnValue(
      new Promise((resolve) => {
        resolveDocument = resolve
      }),
    )
    vi.mocked(documentsAPI.putLayoutKeepalive).mockResolvedValue({ revision: 3 })

    const saving = useGraphStore.getState().saveDialogue({ keepalive: true })

    expect(documentsAPI.putLayoutKeepalive).toHaveBeenCalledTimes(1)
    resolveDocument({ revision: 4 })
    await saving
    expect(documentsAPI.putLayout).not.toHaveBeenCalled()
    expect(useGraphStore.getState().layoutRevision).toBe(3)
  })
})
