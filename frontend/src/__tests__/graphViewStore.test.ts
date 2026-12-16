/**
 * Tests unitaires pour graphViewStore — contrôleur de vue du graphe.
 * Vérifie chaque commande : focus, fitView, edge-label-edit, context menu,
 * prompt viewer, AI generation, flush protocol, dialogue deleted.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { readStoredSceneLens, SCENE_LENS_STORAGE_KEY, useGraphViewStore } from '../store/graphViewStore'

function reset() {
  useGraphViewStore.setState({
    reactFlowInstance: null,
    focusQueue: [],
    pendingFitView: false,
    pendingFitViewNodeIds: null,
    edgeLabelEditRequest: null,
    contextMenuRequest: null,
    promptViewerNodeId: null,
    writeSlotRequest: null,
    flushRequested: false,
    flushCompleted: false,
    saveRequested: false,
    dialogueDeleted: null,
    visibilityEvalState: { flags: {}, reputation: {} },
    previewCatalogById: undefined,
    playViewRequests: 0,
  })
}

describe('graphViewStore', () => {
  beforeEach(() => reset())

  describe('focusNode / focusQueue / clearFocus', () => {
    it('enqueue plusieurs focus sans écraser (FIFO)', () => {
      expect(useGraphViewStore.getState().focusQueue).toEqual([])
      useGraphViewStore.getState().focusNode('a')
      useGraphViewStore.getState().focusNode('b')
      expect(useGraphViewStore.getState().focusQueue).toEqual(['a', 'b'])
      useGraphViewStore.getState().dequeueFocus()
      expect(useGraphViewStore.getState().focusQueue).toEqual(['b'])
      useGraphViewStore.getState().clearFocus()
      expect(useGraphViewStore.getState().focusQueue).toEqual([])
    })
  })

  describe('requestFitView / clearFitView', () => {
    it('toggles pendingFitView flag', () => {
      expect(useGraphViewStore.getState().pendingFitView).toBe(false)
      useGraphViewStore.getState().requestFitView()
      expect(useGraphViewStore.getState().pendingFitView).toBe(true)
      useGraphViewStore.getState().clearFitView()
      expect(useGraphViewStore.getState().pendingFitView).toBe(false)
    })
  })

  describe('requestFitViewOnNodeIds (FR41)', () => {
    it('déduplique et ignore les ids vides', () => {
      useGraphViewStore.getState().requestFitViewOnNodeIds(['a', 'a', '', 'b'])
      expect(useGraphViewStore.getState().pendingFitViewNodeIds).toEqual(['a', 'b'])
      useGraphViewStore.getState().clearFitViewNodeIdsRequest()
      expect(useGraphViewStore.getState().pendingFitViewNodeIds).toBeNull()
    })
  })

  describe('requestEdgeLabelEdit / clearEdgeLabelEdit', () => {
    it('sets and clears edgeLabelEditRequest', () => {
      expect(useGraphViewStore.getState().edgeLabelEditRequest).toBeNull()
      useGraphViewStore.getState().requestEdgeLabelEdit('edge-abc')
      expect(useGraphViewStore.getState().edgeLabelEditRequest).toEqual({ edgeId: 'edge-abc' })
      useGraphViewStore.getState().clearEdgeLabelEdit()
      expect(useGraphViewStore.getState().edgeLabelEditRequest).toBeNull()
    })
  })

  describe('openContextMenu / closeContextMenu', () => {
    it('sets and clears contextMenuRequest with coordinates', () => {
      expect(useGraphViewStore.getState().contextMenuRequest).toBeNull()
      useGraphViewStore.getState().openContextMenu('node-7', 120, 340)
      expect(useGraphViewStore.getState().contextMenuRequest).toEqual({
        nodeId: 'node-7',
        x: 120,
        y: 340,
      })
      useGraphViewStore.getState().closeContextMenu()
      expect(useGraphViewStore.getState().contextMenuRequest).toBeNull()
    })
  })

  describe('openPromptViewer / closePromptViewer', () => {
    it('sets and clears promptViewerNodeId', () => {
      expect(useGraphViewStore.getState().promptViewerNodeId).toBeNull()
      useGraphViewStore.getState().openPromptViewer('node-99')
      expect(useGraphViewStore.getState().promptViewerNodeId).toBe('node-99')
      useGraphViewStore.getState().closePromptViewer()
      expect(useGraphViewStore.getState().promptViewerNodeId).toBeNull()
    })
  })

  describe('requestWriteSlot / clearWriteSlotRequest (20.11 lot D)', () => {
    it('sans réponse : première cible ouverte ; une issue sans réponse est ignorée', () => {
      useGraphViewStore.getState().requestWriteSlot('node-gen')
      expect(useGraphViewStore.getState().writeSlotRequest).toEqual({ nodeId: 'node-gen', choiceIndex: null, outcome: null })
      useGraphViewStore.getState().requestWriteSlot('node-gen', 2, 'failure')
      expect(useGraphViewStore.getState().writeSlotRequest).toEqual({ nodeId: 'node-gen', choiceIndex: 2, outcome: 'failure' })
      useGraphViewStore.getState().clearWriteSlotRequest()
      expect(useGraphViewStore.getState().writeSlotRequest).toBeNull()
    })
  })

  describe('registerReactFlowInstance', () => {
    it('stores the instance', () => {
      const fakeInstance = { fitView: () => {} } as unknown as import('reactflow').ReactFlowInstance
      expect(useGraphViewStore.getState().reactFlowInstance).toBeNull()
      useGraphViewStore.getState().registerReactFlowInstance(fakeInstance)
      expect(useGraphViewStore.getState().reactFlowInstance).toBe(fakeInstance)
    })
  })

  describe('flush protocol', () => {
    it('follows the sequence: requestFlush → confirmFlush → requestSave → clearSaveRequest', () => {
      const s = () => useGraphViewStore.getState()

      expect(s().flushRequested).toBe(false)
      expect(s().flushCompleted).toBe(false)
      expect(s().saveRequested).toBe(false)

      s().requestFlush()
      expect(s().flushRequested).toBe(true)
      expect(s().flushCompleted).toBe(false)

      s().confirmFlush()
      expect(s().flushRequested).toBe(false)
      expect(s().flushCompleted).toBe(true)

      s().requestSave()
      expect(s().saveRequested).toBe(true)

      s().clearSaveRequest()
      expect(s().saveRequested).toBe(false)
    })

    it('resetFlush clears all flush flags', () => {
      const s = () => useGraphViewStore.getState()
      s().requestFlush()
      s().requestSave()
      s().resetFlush()
      expect(s().flushRequested).toBe(false)
      expect(s().flushCompleted).toBe(false)
      expect(s().saveRequested).toBe(false)
    })

    it('registerFlushListener compte les formulaires montés ; la désinscription est idempotente (20.9 lot C)', () => {
      const s = () => useGraphViewStore.getState()
      const before = s().flushListeners
      const offA = s().registerFlushListener()
      const offB = s().registerFlushListener()
      expect(s().flushListeners).toBe(before + 2)
      offA()
      offA()
      expect(s().flushListeners).toBe(before + 1)
      offB()
      expect(s().flushListeners).toBe(before)
    })
  })

  describe('notifyDialogueDeleted / clearDialogueDeleted', () => {
    it('sets and clears dialogueDeleted filename', () => {
      expect(useGraphViewStore.getState().dialogueDeleted).toBeNull()
      useGraphViewStore.getState().notifyDialogueDeleted('test.json')
      expect(useGraphViewStore.getState().dialogueDeleted).toBe('test.json')
      useGraphViewStore.getState().clearDialogueDeleted()
      expect(useGraphViewStore.getState().dialogueDeleted).toBeNull()
    })
  })

  describe('vue Jouer (story 20.24, lot C)', () => {
    it('chaque demande d’ouvrir la vue Jouer incrémente le compteur', () => {
      useGraphViewStore.getState().requestPlayView()
      useGraphViewStore.getState().requestPlayView()
      expect(useGraphViewStore.getState().playViewRequests).toBe(2)
    })
  })

  describe('lentille de la scène (story 20.9 lot B)', () => {
    beforeEach(() => {
      window.localStorage.removeItem(SCENE_LENS_STORAGE_KEY)
      useGraphViewStore.setState({ sceneLens: 'texte' })
    })

    it('setSceneLens et toggleSceneLens : écrits et gardés pour le rechargement', () => {
      useGraphViewStore.getState().toggleSceneLens()
      expect(useGraphViewStore.getState().sceneLens).toBe('technique')
      expect(readStoredSceneLens()).toBe('technique')
      useGraphViewStore.getState().setSceneLens('texte')
      expect(window.localStorage.getItem(SCENE_LENS_STORAGE_KEY)).toBe('texte')
    })

    it('stockage refusé ou valeur inconnue : TEXTE, la bascule marche quand même', () => {
      window.localStorage.setItem(SCENE_LENS_STORAGE_KEY, 'autre')
      expect(readStoredSceneLens()).toBe('texte')
      const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('refusé')
      })
      const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('refusé')
      })
      try {
        expect(readStoredSceneLens()).toBe('texte')
        useGraphViewStore.getState().toggleSceneLens()
        expect(useGraphViewStore.getState().sceneLens).toBe('technique')
      } finally {
        get.mockRestore()
        set.mockRestore()
      }
    })
  })
})
