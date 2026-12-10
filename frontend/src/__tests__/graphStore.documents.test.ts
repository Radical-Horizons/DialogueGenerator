/**
 * Tests store SoT document + layout, load/save via API documents.
 * Story 16.4 Task 1.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useGraphStore } from '../store/graphStore'
import * as documentsAPI from '../api/documents'
import * as graphJournal from '../utils/graphJournal'

vi.mock('../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn(),
  putDocument: vi.fn(),
  putLayout: vi.fn(),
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

const sampleLayout = {
  nodes: { START: { x: 100, y: 200 }, END: { x: 100, y: 350 } },
}

/** document dans le store est typé large ; les tests ciblent la forme Unity avec `nodes`. */
type DocumentNodesRef = {
  nodes?: Array<Record<string, unknown> & { id: string }>
}

describe('graphStore - document SoT load/save', () => {
  beforeEach(() => {
    vi.mocked(documentsAPI.getDocument).mockReset()
    vi.mocked(documentsAPI.getLayout).mockReset()
    vi.mocked(documentsAPI.putDocument).mockReset()
    vi.mocked(documentsAPI.putLayout).mockReset()
    vi.mocked(graphJournal.writeJournalEntry).mockReset().mockResolvedValue(undefined)
    vi.mocked(graphJournal.acknowledgeJournal).mockReset().mockResolvedValue(undefined)
    useGraphStore.getState().resetGraph()
  })

  describe('loadDialogueByDocumentId', () => {
    it('sets document, layout, revisions and projects nodes/edges', async () => {
      vi.mocked(documentsAPI.getDocument).mockResolvedValue({
        document: sampleDocument,
        schemaVersion: '1.1.0',
        revision: 2,
      })
      vi.mocked(documentsAPI.getLayout).mockResolvedValue({
        layout: sampleLayout,
        revision: 1,
      })
      const { loadDialogueByDocumentId } = useGraphStore.getState()
      await loadDialogueByDocumentId('test-doc')
      const state = useGraphStore.getState()
      expect(state.document).toEqual(sampleDocument)
      expect(state.layout).toEqual(sampleLayout)
      expect(state.documentRevision).toBe(2)
      expect(state.layoutRevision).toBe(1)
      expect(state.documentId).toBe('test-doc')
      expect(state.nodes.length).toBeGreaterThanOrEqual(2)
      expect(state.edges.some((e) => e.source === 'START' && e.target === 'END')).toBe(true)
    })

    it('restaure intentionalCycleIds depuis le layout au chargement (FR41)', async () => {
      vi.mocked(documentsAPI.getDocument).mockResolvedValue({
        document: sampleDocument,
        schemaVersion: '1.1.0',
        revision: 1,
      })
      vi.mocked(documentsAPI.getLayout).mockResolvedValue({
        layout: { ...sampleLayout, intentionalCycleIds: ['persisted_cycle'] },
        revision: 1,
      })
      await useGraphStore.getState().loadDialogueByDocumentId('test-doc-cycle')
      expect(useGraphStore.getState().intentionalCycles).toEqual(['persisted_cycle'])
    })

    it('uses readable auto-layout when no saved layout exists', async () => {
      vi.mocked(documentsAPI.getDocument).mockResolvedValue({
        document: sampleDocument,
        schemaVersion: '1.1.0',
        revision: 1,
      })
      vi.mocked(documentsAPI.getLayout).mockRejectedValue({
        response: { status: 404 },
      })
      const { loadDialogueByDocumentId } = useGraphStore.getState()
      await loadDialogueByDocumentId('test-doc')
      const state = useGraphStore.getState()
      expect(state.document).toEqual(sampleDocument)
      const layoutNodes = state.layout?.nodes as Record<string, { x: number; y: number }>
      expect(layoutNodes.START).toEqual({ x: 0, y: 0 })
      expect(layoutNodes.END).not.toEqual({ x: 0, y: 150 })
      expect(layoutNodes.END.y).toBeGreaterThan(150)
      expect(state.layoutRevision).toBe(1)
      expect(state.nodes.length).toBeGreaterThanOrEqual(2)
    })

    it('préserve les positions Y du layout fichier pour 5 branches plates (pas de redistribution au load)', async () => {
      const docWithFiveChoices = {
        schemaVersion: '1.1.0',
        nodes: [
          {
            id: 'START',
            speaker: 'NPC',
            line: 'Choose',
            choices: Array.from({ length: 5 }, (_, index) => ({
              choiceId: `choice-${index}`,
              text: `Option ${index + 1}`,
              targetNode: `NODE_${index}`,
            })),
          },
          ...Array.from({ length: 5 }, (_, index) => ({
            id: `NODE_${index}`,
            speaker: 'NPC',
            line: `Child ${index + 1}`,
          })),
        ],
      }
      const flatLayout = {
        nodes: {
          START: { x: 0, y: 0 },
          NODE_0: { x: 0, y: 320 },
          NODE_1: { x: 220, y: 320 },
          NODE_2: { x: 440, y: 320 },
          NODE_3: { x: 660, y: 320 },
          NODE_4: { x: 880, y: 320 },
        },
      }
      vi.mocked(documentsAPI.getDocument).mockResolvedValue({
        document: docWithFiveChoices,
        schemaVersion: '1.1.0',
        revision: 1,
      })
      vi.mocked(documentsAPI.getLayout).mockResolvedValue({
        layout: flatLayout,
        revision: 1,
      })

      const { loadDialogueByDocumentId } = useGraphStore.getState()
      await loadDialogueByDocumentId('doc-five-choices')

      const state = useGraphStore.getState()
      const childYValues = Array.from(
        { length: 5 },
        (_, index) => state.nodes.find((node) => node.id === `NODE_${index}`)!.position.y,
      )
      const persistedYValues = Array.from(
        { length: 5 },
        (_, index) =>
          (
            (state.layout?.nodes as Record<string, { x: number; y: number }>)?.[
              `NODE_${index}`
            ] as {
              x: number
              y: number
            }
          ).y,
      )

      expect(childYValues.every((y) => y === 320)).toBe(true)
      expect(persistedYValues.every((y) => y === 320)).toBe(true)
    })

    it('ne déclenche pas putDocument/putLayout au seul chargement (pas de save implicite)', async () => {
      vi.mocked(documentsAPI.getDocument).mockResolvedValue({
        document: sampleDocument,
        schemaVersion: '1.1.0',
        revision: 1,
      })
      vi.mocked(documentsAPI.getLayout).mockResolvedValue({
        layout: sampleLayout,
        revision: 1,
      })
      const { loadDialogueByDocumentId } = useGraphStore.getState()
      await loadDialogueByDocumentId('test-doc')
      expect(documentsAPI.putDocument).not.toHaveBeenCalled()
      expect(documentsAPI.putLayout).not.toHaveBeenCalled()
      expect(useGraphStore.getState().hasUnsavedChanges).toBe(false)
    })
  })

  describe('applyUnityDocumentNodes (1ʳᵉ génération / panneau droit)', () => {
    it('propage les edits Unity vers document+graphe et conserve les modifications au save', async () => {
      vi.mocked(documentsAPI.getDocument).mockResolvedValue({
        document: sampleDocument,
        schemaVersion: '1.1.0',
        revision: 1,
      })
      vi.mocked(documentsAPI.getLayout).mockResolvedValue({
        layout: sampleLayout,
        revision: 1,
      })
      vi.mocked(documentsAPI.putDocument).mockResolvedValue({ revision: 2 })
      vi.mocked(documentsAPI.putLayout).mockResolvedValue({ revision: 2 })

      const { loadDialogueByDocumentId, applyUnityDocumentNodes, saveDialogue } =
        useGraphStore.getState()
      await loadDialogueByDocumentId('test-doc')

      const startBefore = useGraphStore.getState().nodes.find((n) => n.id === 'START')
      expect(startBefore?.position).toEqual({ x: 100, y: 200 })

      applyUnityDocumentNodes([
        { id: 'START', speaker: 'NPC', line: 'Texte édité panneau droit', nextNode: 'END' },
        { id: 'END', line: '' },
      ])

      const afterEdit = useGraphStore.getState()
      expect(afterEdit.hasUnsavedChanges).toBe(true)
      expect((afterEdit.document as DocumentNodesRef).nodes?.[0]?.line).toBe(
        'Texte édité panneau droit',
      )
      const startAfter = afterEdit.nodes.find((n) => n.id === 'START')
      expect(startAfter?.data?.line).toBe('Texte édité panneau droit')
      expect(startAfter?.position).toEqual({ x: 100, y: 200 })

      await saveDialogue()
      expect(documentsAPI.putDocument).toHaveBeenCalledWith(
        'test-doc',
        expect.objectContaining({
          document: expect.objectContaining({
            nodes: expect.arrayContaining([
              expect.objectContaining({
                id: 'START',
                line: 'Texte édité panneau droit',
              }),
            ]),
          }),
        }),
      )
    })
  })

  describe('saveDialogue with document SoT', () => {
    it('calls putDocument and putLayout when document is set', async () => {
      vi.mocked(documentsAPI.getDocument).mockResolvedValue({
        document: sampleDocument,
        schemaVersion: '1.1.0',
        revision: 1,
      })
      vi.mocked(documentsAPI.getLayout).mockResolvedValue({
        layout: sampleLayout,
        revision: 1,
      })
      vi.mocked(documentsAPI.putDocument).mockResolvedValue({ revision: 2 })
      vi.mocked(documentsAPI.putLayout).mockResolvedValue({ revision: 2 })
      const { loadDialogueByDocumentId, saveDialogue } = useGraphStore.getState()
      await loadDialogueByDocumentId('test-doc')
      await saveDialogue()
      expect(documentsAPI.putDocument).toHaveBeenCalledWith(
        'test-doc',
        expect.objectContaining({
          document: expect.objectContaining({
            schemaVersion: '1.1.0',
            nodes: expect.any(Array),
          }),
          revision: 1,
          validationMode: 'draft',
        }),
      )
      expect(documentsAPI.putLayout).toHaveBeenCalledWith(
        'test-doc',
        expect.objectContaining({
          layout: expect.objectContaining({ nodes: expect.any(Object) }),
          revision: 1,
        }),
      )
    })

    it('garde le titre du document (renommé depuis Éditer) quand le graphe enregistre', async () => {
      vi.mocked(documentsAPI.getDocument).mockResolvedValue({
        document: { ...sampleDocument, title: 'La carte acceptée' },
        schemaVersion: '1.1.0',
        revision: 1,
      })
      vi.mocked(documentsAPI.getLayout).mockResolvedValue({ layout: sampleLayout, revision: 1 })
      vi.mocked(documentsAPI.putDocument).mockResolvedValue({ revision: 2 })
      vi.mocked(documentsAPI.putLayout).mockResolvedValue({ revision: 2 })
      const { loadDialogueByDocumentId, saveDialogue } = useGraphStore.getState()
      await loadDialogueByDocumentId('test-doc')
      await saveDialogue()
      expect(vi.mocked(documentsAPI.putDocument).mock.calls[0][1].document.title).toBe(
        'La carte acceptée',
      )
    })

    it('reconstruit le layout sauvegardé depuis les positions courantes, même si state.layout est stale', async () => {
      vi.mocked(documentsAPI.getDocument).mockResolvedValue({
        document: sampleDocument,
        schemaVersion: '1.1.0',
        revision: 1,
      })
      vi.mocked(documentsAPI.getLayout).mockResolvedValue({
        layout: sampleLayout,
        revision: 1,
      })
      vi.mocked(documentsAPI.putDocument).mockResolvedValue({ revision: 2 })
      vi.mocked(documentsAPI.putLayout).mockResolvedValue({ revision: 2 })
      const { loadDialogueByDocumentId, saveDialogue } = useGraphStore.getState()
      await loadDialogueByDocumentId('test-doc')
      const stateBeforeSave = useGraphStore.getState()
      const startPosition = stateBeforeSave.nodes.find((node) => node.id === 'START')!.position
      useGraphStore.setState({
        layout: {
          ...sampleLayout,
          nodes: {
            ...sampleLayout.nodes,
            START: { x: 999, y: 999 },
          },
        },
      })

      await saveDialogue()
      // saveDialogue reconstruit le document depuis le graphe (graphToDocument), pas state.document figé.
      expect(documentsAPI.putDocument).toHaveBeenCalledWith(
        'test-doc',
        expect.objectContaining({
          revision: 1,
          document: expect.objectContaining({
            schemaVersion: '1.1.0',
            nodes: expect.arrayContaining([
              expect.objectContaining({
                id: 'START',
                speaker: 'NPC',
                line: 'Hello',
              }),
              expect.objectContaining({ id: 'END', line: '' }),
            ]),
          }),
        }),
      )
      expect(documentsAPI.putLayout).toHaveBeenCalledWith(
        'test-doc',
        expect.objectContaining({
          layout: expect.objectContaining({
            nodes: expect.objectContaining({
              START: startPosition,
            }),
          }),
          revision: 1,
        }),
      )
    })

    it('updates revisions and clears hasUnsavedChanges on success', async () => {
      vi.mocked(documentsAPI.getDocument).mockResolvedValue({
        document: sampleDocument,
        schemaVersion: '1.1.0',
        revision: 7,
      })
      vi.mocked(documentsAPI.getLayout).mockResolvedValue({
        layout: sampleLayout,
        revision: 9,
      })
      vi.mocked(documentsAPI.putDocument).mockResolvedValue({ revision: 8 })
      vi.mocked(documentsAPI.putLayout).mockResolvedValue({ revision: 10 })

      const { loadDialogueByDocumentId, saveDialogue, updateNode } = useGraphStore.getState()
      await loadDialogueByDocumentId('test-doc')

      // Mark unsaved changes
      updateNode('START', { data: { line: 'Dirty', speaker: 'NPC' } })
      expect(useGraphStore.getState().hasUnsavedChanges).toBe(true)

      await saveDialogue()

      const state = useGraphStore.getState()
      expect(documentsAPI.putDocument).toHaveBeenCalledTimes(1)
      expect(documentsAPI.putLayout).toHaveBeenCalledTimes(1)
      expect(state.documentRevision).toBe(8)
      expect(state.layoutRevision).toBe(10)
      expect(state.hasUnsavedChanges).toBe(false)
      expect(state.lastSaveError).toBeNull()
      expect(state.syncStatus).toBe('synced')
      expect(typeof state.lastSavedAt).toBe('number')
      expect(graphJournal.writeJournalEntry).toHaveBeenCalledTimes(1)
      const written = vi.mocked(graphJournal.writeJournalEntry).mock.calls[0][0]
      expect(written).toMatchObject({ documentId: 'test-doc', baseRevision: 7 })
      expect(graphJournal.acknowledgeJournal).toHaveBeenCalledWith('test-doc', written.seq)
    })

    it('conserve la nouvelle révision document si le layout échoue puis retry sans conflit stale', async () => {
      vi.mocked(documentsAPI.getDocument).mockResolvedValue({
        document: sampleDocument,
        schemaVersion: '1.1.0',
        revision: 1,
      })
      vi.mocked(documentsAPI.getLayout).mockResolvedValue({
        layout: sampleLayout,
        revision: 1,
      })
      vi.mocked(documentsAPI.putDocument)
        .mockResolvedValueOnce({ revision: 2 })
        .mockResolvedValueOnce({ revision: 3 })
      vi.mocked(documentsAPI.putLayout)
        .mockRejectedValueOnce(new Error('layout unavailable'))
        .mockResolvedValueOnce({ revision: 2 })
      await useGraphStore.getState().loadDialogueByDocumentId('test-doc')
      useGraphStore.getState().updateNode('START', {
        data: { line: 'Dirty', speaker: 'NPC' },
      })

      await expect(useGraphStore.getState().saveDialogue()).rejects.toThrow('layout unavailable')
      expect(useGraphStore.getState().documentRevision).toBe(2)
      expect(useGraphStore.getState().layoutRevision).toBe(1)
      expect(useGraphStore.getState().hasUnsavedChanges).toBe(true)

      await useGraphStore.getState().saveDialogue()

      expect(documentsAPI.putDocument).toHaveBeenLastCalledWith(
        'test-doc',
        expect.objectContaining({ revision: 2 }),
      )
      expect(useGraphStore.getState().documentRevision).toBe(3)
      expect(useGraphStore.getState().layoutRevision).toBe(2)
      expect(useGraphStore.getState().hasUnsavedChanges).toBe(false)
    })

    it('sérialise deux sauvegardes pour conserver la révision et le dernier état', async () => {
      vi.mocked(documentsAPI.getDocument).mockResolvedValue({
        document: sampleDocument,
        schemaVersion: '1.1.0',
        revision: 1,
      })
      vi.mocked(documentsAPI.getLayout).mockResolvedValue({
        layout: sampleLayout,
        revision: 1,
      })
      let resolveFirstDocumentSave!: (value: { revision: number }) => void
      vi.mocked(documentsAPI.putDocument)
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveFirstDocumentSave = resolve
            }),
        )
        .mockResolvedValueOnce({ revision: 3 })
      vi.mocked(documentsAPI.putLayout)
        .mockResolvedValueOnce({ revision: 2 })
        .mockResolvedValueOnce({ revision: 3 })

      await useGraphStore.getState().loadDialogueByDocumentId('test-doc')
      const firstSave = useGraphStore.getState().saveDialogue()
      await Promise.resolve()
      useGraphStore.getState().updateNode('START', {
        data: { line: 'Accepted', speaker: 'NPC' },
      })
      const secondSave = useGraphStore.getState().saveDialogue()

      expect(documentsAPI.putDocument).toHaveBeenCalledTimes(1)
      resolveFirstDocumentSave({ revision: 2 })
      await firstSave
      await secondSave

      expect(documentsAPI.putDocument).toHaveBeenNthCalledWith(
        2,
        'test-doc',
        expect.objectContaining({
          revision: 2,
          document: expect.objectContaining({
            nodes: expect.arrayContaining([
              expect.objectContaining({ id: 'START', line: 'Accepted' }),
            ]),
          }),
        }),
      )
      expect(useGraphStore.getState().documentRevision).toBe(3)
      expect(useGraphStore.getState().layoutRevision).toBe(3)
    })

    it('conserve le dirty flag lorsqu’une édition arrive pendant la sauvegarde', async () => {
      vi.mocked(documentsAPI.getDocument).mockResolvedValue({
        document: sampleDocument,
        schemaVersion: '1.1.0',
        revision: 1,
      })
      vi.mocked(documentsAPI.getLayout).mockResolvedValue({
        layout: sampleLayout,
        revision: 1,
      })
      let resolveDocumentSave!: (value: { revision: number }) => void
      vi.mocked(documentsAPI.putDocument).mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveDocumentSave = resolve
          }),
      )
      vi.mocked(documentsAPI.putLayout).mockResolvedValue({ revision: 2 })

      await useGraphStore.getState().loadDialogueByDocumentId('test-doc')
      useGraphStore.getState().updateNode('START', {
        data: { line: 'First edit', speaker: 'NPC' },
      })
      const savePromise = useGraphStore.getState().saveDialogue()
      useGraphStore.getState().updateNode('START', {
        data: { line: 'Edit during save', speaker: 'NPC' },
      })

      resolveDocumentSave({ revision: 2 })
      await savePromise

      expect(useGraphStore.getState().hasUnsavedChanges).toBe(true)
    })

    it('textes écrits pendant l’envoi : le retour du PUT ne remet pas la copie envoyée, « + Réponse » les garde (18.7)', async () => {
      vi.mocked(documentsAPI.getDocument).mockResolvedValue({
        document: sampleDocument,
        schemaVersion: '1.1.0',
        revision: 1,
      })
      vi.mocked(documentsAPI.getLayout).mockResolvedValue({ layout: sampleLayout, revision: 1 })
      let resolveDocumentSave!: (value: { revision: number }) => void
      let resolveLayoutSave!: (value: { revision: number }) => void
      vi.mocked(documentsAPI.putDocument).mockImplementation(
        () => new Promise((resolve) => { resolveDocumentSave = resolve }),
      )
      vi.mocked(documentsAPI.putLayout).mockImplementation(
        () => new Promise((resolve) => { resolveLayoutSave = resolve }),
      )
      const store = () => useGraphStore.getState()
      const write = (patch: Record<string, unknown>) =>
        store().updateNode('START', {
          data: { ...store().nodes.find((n) => n.id === 'START')!.data, ...patch },
        })
      const started = () =>
        (store().document as { nodes: Array<Record<string, unknown>> }).nodes.find((n) => n.id === 'START')!

      await store().loadDialogueByDocumentId('test-doc')
      write({ line: 'Envoyée' })
      const savePromise = store().saveDialogue()
      write({ speaker: 'Korga' })
      resolveDocumentSave({ revision: 2 })
      await vi.waitFor(() => expect(documentsAPI.putLayout).toHaveBeenCalled())
      expect(started()).toMatchObject({ line: 'Envoyée', speaker: 'Korga' })

      write({ title: 'Le pacte' })
      resolveLayoutSave({ revision: 2 })
      await savePromise
      expect(started()).toMatchObject({ line: 'Envoyée', speaker: 'Korga', title: 'Le pacte' })

      store().addChoice('START')
      expect(store().nodes.find((n) => n.id === 'START')!.data).toMatchObject({
        line: 'Envoyée',
        speaker: 'Korga',
        title: 'Le pacte',
      })
      expect(store().hasUnsavedChanges).toBe(true)
    })

    it('ignore un échec tardif après navigation et nettoie isSaving via le nouveau chargement', async () => {
      vi.mocked(documentsAPI.getDocument).mockResolvedValue({
        document: sampleDocument,
        schemaVersion: '1.1.0',
        revision: 1,
      })
      vi.mocked(documentsAPI.getLayout).mockResolvedValue({
        layout: sampleLayout,
        revision: 1,
      })
      let rejectSave!: (reason: unknown) => void
      vi.mocked(documentsAPI.putDocument).mockImplementation(
        () =>
          new Promise((_resolve, reject) => {
            rejectSave = reject
          }),
      )
      await useGraphStore.getState().loadDialogueByDocumentId('old-doc')
      const savePromise = useGraphStore.getState().saveDialogue()

      useGraphStore.getState().incrementLoadSeq()
      useGraphStore.setState((current) => ({
        documentId: 'new-doc',
        dialogueMetadata: {
          ...current.dialogueMetadata,
          filename: 'new-doc',
        },
        lastSaveError: null,
        syncStatus: 'synced',
      }))
      rejectSave(new Error('late failure'))

      await expect(savePromise).rejects.toThrow('late failure')
      const state = useGraphStore.getState()
      expect(state.documentId).toBe('new-doc')
      expect(state.isSaving).toBe(false)
      expect(state.lastSaveError).toBeNull()
      expect(state.syncStatus).toBe('synced')
    })

    it('persiste intentionalCycleIds dans le layout sidecar (FR41)', async () => {
      vi.mocked(documentsAPI.getDocument).mockResolvedValue({
        document: sampleDocument,
        schemaVersion: '1.1.0',
        revision: 1,
      })
      vi.mocked(documentsAPI.getLayout).mockResolvedValue({
        layout: sampleLayout,
        revision: 1,
      })
      vi.mocked(documentsAPI.putDocument).mockResolvedValue({ revision: 2 })
      vi.mocked(documentsAPI.putLayout).mockResolvedValue({ revision: 2 })
      const { loadDialogueByDocumentId, saveDialogue } = useGraphStore.getState()
      await loadDialogueByDocumentId('test-doc')
      useGraphStore.setState({ intentionalCycles: ['cycle_a', 'cycle_b'] })
      await saveDialogue()
      expect(documentsAPI.putLayout).toHaveBeenCalledWith(
        'test-doc',
        expect.objectContaining({
          layout: expect.objectContaining({
            intentionalCycleIds: ['cycle_a', 'cycle_b'],
          }),
        }),
      )
    })

    it.each([401, 403, 409, 422])(
      'propage strictement une erreur %s sans tenter le layout',
      async (status) => {
        vi.mocked(documentsAPI.getDocument).mockResolvedValue({
          document: sampleDocument,
          schemaVersion: '1.1.0',
          revision: 1,
        })
        vi.mocked(documentsAPI.getLayout).mockResolvedValue({
          layout: sampleLayout,
          revision: 1,
        })
        vi.mocked(documentsAPI.putDocument).mockRejectedValue({
          response: { status },
          message: `HTTP ${status}`,
        })
        await useGraphStore.getState().loadDialogueByDocumentId('test-doc')
        useGraphStore.getState().updateNode('START', {
          data: { line: 'Dirty', speaker: 'NPC' },
        })

        await expect(useGraphStore.getState().saveDialogue()).rejects.toBeDefined()

        expect(documentsAPI.putLayout).not.toHaveBeenCalled()
        expect(useGraphStore.getState().hasUnsavedChanges).toBe(true)
        expect(useGraphStore.getState().syncStatus).toBe('error')
      },
    )
    it.each([
      ['coupure réseau (pas de réponse HTTP)', { code: 'ERR_NETWORK', message: 'Network Error' }, 'offline'],
      ['erreur serveur 500', { response: { status: 500 }, message: 'HTTP 500' }, 'error'],
    ])('story 18.8 — %s → syncStatus %s, saisie gardée', async (_name, rejection, expected) => {
      vi.mocked(documentsAPI.getDocument).mockResolvedValue({
        document: sampleDocument,
        schemaVersion: '1.1.0',
        revision: 1,
      })
      vi.mocked(documentsAPI.getLayout).mockResolvedValue({ layout: sampleLayout, revision: 1 })
      vi.mocked(documentsAPI.putDocument).mockRejectedValue(rejection)
      await useGraphStore.getState().loadDialogueByDocumentId('test-doc')
      useGraphStore.getState().updateNode('START', { data: { line: 'Hors ligne', speaker: 'NPC' } })

      await expect(useGraphStore.getState().saveDialogue()).rejects.toBeDefined()

      const state = useGraphStore.getState()
      expect(state.syncStatus).toBe(expected)
      expect(state.hasUnsavedChanges).toBe(true)
      expect(state.nodes.find((n) => n.id === 'START')?.data.line).toBe('Hors ligne')
    })

    it('story 18.8 — une relance hors ligne reste hors ligne pendant l’envoi, puis repasse synced', async () => {
      vi.mocked(documentsAPI.getDocument).mockResolvedValue({
        document: sampleDocument,
        schemaVersion: '1.1.0',
        revision: 1,
      })
      vi.mocked(documentsAPI.getLayout).mockResolvedValue({ layout: sampleLayout, revision: 1 })
      vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(new TypeError('Failed to fetch'))
      await useGraphStore.getState().loadDialogueByDocumentId('test-doc')
      useGraphStore.getState().updateNode('START', { data: { line: 'Relance', speaker: 'NPC' } })
      await expect(useGraphStore.getState().saveDialogue()).rejects.toBeDefined()
      expect(useGraphStore.getState().syncStatus).toBe('offline')

      let resolvePut: (value: { revision: number }) => void = () => {}
      vi.mocked(documentsAPI.putDocument).mockImplementationOnce(
        () => new Promise((resolve) => { resolvePut = resolve }),
      )
      vi.mocked(documentsAPI.putLayout).mockResolvedValue({ revision: 2 })
      const retry = useGraphStore.getState().saveDialogue()
      await vi.waitFor(() => expect(useGraphStore.getState().isSaving).toBe(true))
      expect(useGraphStore.getState().syncStatus).toBe('offline')
      resolvePut({ revision: 2 })
      await retry
      expect(useGraphStore.getState().syncStatus).toBe('synced')
    })
  })

  describe('Task 2.2 - edit via document then re-project', () => {
    it('syncMissingDisplayNames in document SoT writes displayName to document', async () => {
      vi.mocked(documentsAPI.getDocument).mockResolvedValue({
        document: sampleDocument,
        schemaVersion: '1.1.0',
        revision: 1,
      })
      vi.mocked(documentsAPI.getLayout).mockResolvedValue({
        layout: sampleLayout,
        revision: 1,
      })
      const { loadDialogueByDocumentId, syncMissingDisplayNames } = useGraphStore.getState()
      await loadDialogueByDocumentId('test-doc')

      const updated = syncMissingDisplayNames(['START'])
      expect(updated).toEqual(['START'])

      const state = useGraphStore.getState()
      const startUnity = (state.document as DocumentNodesRef | null)?.nodes?.find(
        (n) => n.id === 'START',
      )
      expect(startUnity?.displayName).toBe('Hello')
      expect(state.nodes.find((n) => n.id === 'START')?.data?.displayName).toBe('Hello')
    })

    it('updateNode in document SoT updates document then re-projects (line/speaker)', async () => {
      vi.mocked(documentsAPI.getDocument).mockResolvedValue({
        document: sampleDocument,
        schemaVersion: '1.1.0',
        revision: 1,
      })
      vi.mocked(documentsAPI.getLayout).mockResolvedValue({
        layout: sampleLayout,
        revision: 1,
      })
      const { loadDialogueByDocumentId, updateNode } = useGraphStore.getState()
      await loadDialogueByDocumentId('test-doc')
      const startNodeBefore = useGraphStore.getState().nodes.find((n) => n.id === 'START')
      expect(startNodeBefore?.data?.line).toBe('Hello')

      updateNode('START', { data: { line: 'Hello world', speaker: 'NPC' } })

      const state = useGraphStore.getState()
      const startUnity = (state.document as DocumentNodesRef | null)?.nodes?.find(
        (n) => n.id === 'START',
      )
      expect(startUnity?.line).toBe('Hello world')
      expect(startUnity?.speaker).toBe('NPC')
      const startNode = state.nodes.find((n) => n.id === 'START')
      expect(startNode?.data?.line).toBe('Hello world')
      expect(startNode?.id).toBe('START')
    })

    it('updateNode in document SoT preserves stable ids (no panel reset)', async () => {
      const docWithChoice = {
        schemaVersion: '1.1.0',
        nodes: [
          {
            id: 'START',
            speaker: 'X',
            line: 'Hi',
            choices: [{ choiceId: 'opt', text: 'Go', targetNode: 'END' }],
          },
          { id: 'END', line: '' },
        ],
      }
      vi.mocked(documentsAPI.getDocument).mockResolvedValue({
        document: docWithChoice,
        schemaVersion: '1.1.0',
        revision: 1,
      })
      vi.mocked(documentsAPI.getLayout).mockResolvedValue({
        layout: { nodes: { START: { x: 0, y: 0 }, END: { x: 0, y: 150 } } },
        revision: 1,
      })
      const { loadDialogueByDocumentId, updateNode } = useGraphStore.getState()
      await loadDialogueByDocumentId('doc-edit')
      const edgeIdBefore = useGraphStore
        .getState()
        .edges.find(
          (e) => e.source === 'START' && e.target === 'END' && e.data?.choiceId === 'opt',
        )?.id

      updateNode('START', {
        data: {
          line: 'Updated line',
          speaker: 'X',
          choices: [{ choiceId: 'opt', text: 'Go', targetNode: 'END' }],
        },
      })

      const state = useGraphStore.getState()
      expect(
        (state.document as DocumentNodesRef | null)?.nodes?.find((n) => n.id === 'START')?.line,
      ).toBe('Updated line')
      const edgeAfter = state.edges.find(
        (e) => e.source === 'START' && e.target === 'END' && e.data?.choiceId === 'opt',
      )
      expect(edgeAfter?.id).toBe(edgeIdBefore)
      expect(edgeAfter?.sourceHandle).toBe('choice:opt')
    })

    it('updateNode on TestNode in document SoT patches document choice then re-projects', async () => {
      const docWithTest = {
        schemaVersion: '1.1.0',
        nodes: [
          {
            id: 'START',
            speaker: 'X',
            line: 'Try',
            choices: [
              {
                choiceId: 'skill',
                text: 'Roll',
                test: { formula: '1d20' },
                testSuccessNode: 'END',
                testFailureNode: 'END',
              },
            ],
          },
          { id: 'END', line: '' },
        ],
      }
      vi.mocked(documentsAPI.getDocument).mockResolvedValue({
        document: docWithTest,
        schemaVersion: '1.1.0',
        revision: 1,
      })
      vi.mocked(documentsAPI.getLayout).mockResolvedValue({
        layout: { nodes: { START: { x: 0, y: 0 }, END: { x: 0, y: 150 } } },
        revision: 1,
      })
      const { loadDialogueByDocumentId, updateNode } = useGraphStore.getState()
      await loadDialogueByDocumentId('doc-test')
      const testNodeId = useGraphStore.getState().nodes.find((n) => n.type === 'testNode')?.id
      expect(testNodeId).toBe('test-node-START-choice-0')

      updateNode(testNodeId!, { data: { test: { formula: '2d20' } } })

      const state = useGraphStore.getState()
      const startNode = (state.document as DocumentNodesRef | null)?.nodes?.find(
        (n) => n.id === 'START',
      )
      const choice = (startNode?.choices as { test?: { formula?: string } }[])?.[0]
      expect(choice?.test).toEqual({ formula: '2d20' })
      const testNode = state.nodes.find((n) => n.id === 'test-node-START-choice-0')
      expect(testNode?.data?.test).toEqual({ formula: '2d20' })
    })
  })

  describe('Task 3.2 - no panel reset after edit (AC 4)', () => {
    it('editing line/speaker in document SoT keeps selectedNodeId and node ids stable', async () => {
      vi.mocked(documentsAPI.getDocument).mockResolvedValue({
        document: sampleDocument,
        schemaVersion: '1.1.0',
        revision: 1,
      })
      vi.mocked(documentsAPI.getLayout).mockResolvedValue({
        layout: sampleLayout,
        revision: 1,
      })
      const { loadDialogueByDocumentId, setSelectedNode, updateNode } = useGraphStore.getState()
      await loadDialogueByDocumentId('test-doc')
      setSelectedNode('START')
      const idsBefore = useGraphStore.getState().nodes.map((n) => n.id)

      updateNode('START', { data: { line: 'Edited line', speaker: 'NPC' } })

      const state = useGraphStore.getState()
      expect(state.selectedNodeId).toBe('START')
      expect(state.nodes.map((n) => n.id).sort()).toEqual(idsBefore.sort())
      expect(state.nodes.find((n) => n.id === 'START')?.data?.line).toBe('Edited line')
    })
  })

  describe('projection stable IDs (Task 2.1)', () => {
    it('loads document with choiceId and projects stable handle/test/edge ids', async () => {
      const docWithChoiceId = {
        schemaVersion: '1.1.0',
        nodes: [
          {
            id: 'START',
            speaker: 'NPC',
            line: 'Hello',
            choices: [
              { choiceId: 'accept', text: 'Accept', targetNode: 'END' },
              { choiceId: 'refuse', text: 'Refuse', targetNode: 'END' },
            ],
          },
          { id: 'END', line: '' },
        ],
      }
      vi.mocked(documentsAPI.getDocument).mockResolvedValue({
        document: docWithChoiceId,
        schemaVersion: '1.1.0',
        revision: 1,
      })
      vi.mocked(documentsAPI.getLayout).mockResolvedValue({
        layout: { nodes: { START: { x: 0, y: 0 }, END: { x: 0, y: 150 } } },
        revision: 1,
      })
      const { loadDialogueByDocumentId } = useGraphStore.getState()
      await loadDialogueByDocumentId('doc-choiceid')
      const state = useGraphStore.getState()
      const choiceEdge = state.edges.find(
        (e) => e.source === 'START' && e.target === 'END' && e.data?.choiceId === 'accept',
      )
      expect(choiceEdge?.sourceHandle).toBe('choice:accept')
      expect(choiceEdge?.id).toBe('e:START:choice:accept')
    })

    it('rethrows missing_choice_id 422 without wrapping the Axios error', async () => {
      const apiError = {
        response: {
          status: 422,
          data: {
            error: {
              code: 'missing_choice_id',
              message: "Ce dialogue doit être migré avec l'outil de migration choiceId.",
            },
          },
        },
      }
      vi.mocked(documentsAPI.getDocument).mockRejectedValue(apiError)
      vi.mocked(documentsAPI.getLayout).mockResolvedValue({ layout: {}, revision: 1 })

      await expect(useGraphStore.getState().loadDialogueByDocumentId('legacy')).rejects.toBe(
        apiError,
      )
      expect(useGraphStore.getState().isLoading).toBe(false)
    })
  })
})
