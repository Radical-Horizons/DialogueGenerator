/**
 * Gestes de génération du graphe (story 20.11 lot D) : « Générer une réplique », CTRL+G, « Générer » d'un
 * menu de carte ou de lâcher. Ils ouvrent l'emplacement à écrire de la carte.
 */
import { useSceneLotStore } from '../../store/sceneLotStore'
import { useSceneSearchStore } from '../../store/sceneSearchStore'
import { useEffect, useRef } from 'react'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore, type WriteSlotRequest } from '../../store/graphViewStore'
import { useEditJournalStore } from '../../store/editJournalStore'
import { useWriteSlotStore } from '../../store/writeSlotStore'
import { freeOutcomesOf, isGroupTarget } from '../../store/writeSlot/targets'
import { openDialogueId } from '../../store/utils/dialogueOrigin'
import { selectIsGuest } from '../../store/authSelectors'
import { useAuthStore } from '../../store/authStore'
import { useSceneReadOnly } from '../../hooks/useSceneReadOnly'
import { getParentChoiceForTestNode } from '../../utils/testNodeSync'
import { normalizeDialogueFilenameKey } from '../../utils/formatDialogueTitle'
import { isScenePhoneNow } from '../../hooks/useSceneBinderLayout'
import { nothingToWriteMessage, openCardWriteSlot, openFirstOpenSlot } from '../scene/slot/slotModel'
import type { UseToastFn } from '../../store/toastStore'

type SlotRequest = Pick<WriteSlotRequest, 'nodeId'> & Partial<Pick<WriteSlotRequest, 'choiceIndex' | 'outcome'>>

/** Une barre de test vise la réponse testée de sa carte (« 4 ISSUES »). */
function normalized(request: SlotRequest): WriteSlotRequest {
  const { nodes } = useGraphStore.getState()
  const node = nodes.find((n) => n.id === request.nodeId)
  if (node?.type === 'testNode') {
    const parent = getParentChoiceForTestNode(request.nodeId, nodes)
    if (parent) return { nodeId: parent.dialogueNodeId, choiceIndex: parent.choiceIndex, outcome: null }
  }
  return { nodeId: request.nodeId, choiceIndex: request.choiceIndex ?? null, outcome: request.outcome ?? null }
}

/**
 * Ouvre l'emplacement demandé dans le Graphe de la scène ; faux s'il n'y a rien à écrire. Au
 * téléphone, le graphe se lit (story 20.18 lot A) : aucun emplacement de carte ni bascule vers lui,
 * l'appelant le dit (`refusedSlotMessage`) et le Script garde ses propres emplacements.
 */
export function serveWriteSlotRequest(request: SlotRequest): boolean {
  if (isScenePhoneNow()) return false
  const { nodeId, choiceIndex, outcome } = normalized(request)
  const { nodes } = useGraphStore.getState()
  if (!nodes.some((node) => node.id === nodeId)) return false
  // Barre de test dont les 4 issues sont écrites : le groupe n'aurait rien à lancer.
  if (
    choiceIndex !== null &&
    isGroupTarget(nodes, { parentNodeId: nodeId, choiceIndex, outcome }) &&
    freeOutcomesOf(nodes, nodeId, choiceIndex).length === 0
  ) {
    return false
  }
  const opened = choiceIndex === null ? openFirstOpenSlot(nodeId) : (openCardWriteSlot(nodeId, choiceIndex, outcome), true)
  if (opened) useGraphViewStore.getState().requestRevealGraph()
  return opened
}

function refusedSlotMessage(request: SlotRequest): string {
  if (isScenePhoneNow()) return 'Le graphe se lit seulement sur téléphone. Écrire depuis le Script.'
  const { nodeId, choiceIndex } = normalized(request)
  return nothingToWriteMessage(nodeId, choiceIndex)
}

/** Même dialogue, que l'un soit nommé par son fichier (`x.json`) et l'autre par son id. */
function sameDialogue(a: string, b: string): boolean {
  return normalizeDialogueFilenameKey(a) === normalizeDialogueFilenameKey(b)
}

/**
 * Sert les demandes d'emplacement, reprend les jobs gardés une fois le dialogue chargé, et signale
 * chaque résultat posé (`onArrival`).
 */
export function useSceneWriteSlots({
  filename,
  loading,
  toast,
  onArrival,
}: {
  filename: string | null
  loading: boolean
  toast: UseToastFn
  onArrival: () => void
}): void {
  const request = useGraphViewStore((s) => s.writeSlotRequest)
  const readOnly = useSceneReadOnly()
  useEffect(() => {
    if (!request) return
    useGraphViewStore.getState().clearWriteSlotRequest()
    if (readOnly) return
    if (!serveWriteSlotRequest(request)) toast(refusedSlotMessage(request), 'info')
  }, [request, readOnly, toast])

  const isGuest = useAuthStore(selectIsGuest)
  const dialogueId = useGraphStore((s) => openDialogueId(s))
  useEffect(() => {
    if (loading || !dialogueId) return
    // Au montage, le store peut encore porter la scène quittée : attendre celle demandée.
    if (filename && !sameDialogue(filename, dialogueId)) return
    // Journal, jobs, lots et recherches sont réservés aux comptes : rien ne se lit en invité, et ce que
    // tenait le compte qui vient de se déconnecter ne part plus.
    if (isGuest) {
      useEditJournalStore.getState().stopWriting()
      return
    }
    // Journal d'édition (story 20.17) : versions, options et provenance d'un document enregistré.
    if (useGraphStore.getState().documentId === dialogueId) {
      void useEditJournalStore.getState().load(dialogueId, { canWrite: !readOnly })
    }
    useWriteSlotStore.getState().resumeJobs(dialogueId)
    // Lot de la scène (story 20.12 lot B) : son suivi reprend ; ses résultats en attente ne sont
    // posés qu'en écriture (lecture seule : l'avancement seul, dans la barre d'état).
    void useSceneLotStore.getState().resumeForDialogue(dialogueId, { readOnly })
    // Recherche de fiches (story 15.4) arrivée pendant que la scène était fermée.
    useSceneSearchStore.getState().poseReceived(dialogueId)
  }, [loading, dialogueId, filename, readOnly, isGuest])

  const arrivals = useWriteSlotStore((s) => s.arrivals)
  const seenArrivals = useRef(arrivals)
  useEffect(() => {
    if (arrivals === seenArrivals.current) return
    seenArrivals.current = arrivals
    onArrival()
  }, [arrivals, onArrival])
}
