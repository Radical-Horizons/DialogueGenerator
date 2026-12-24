/**
 * Gestes de génération du graphe (story 20.11 lot D) : « Générer nœud », CTRL+G, « Générer » d'un
 * menu de carte ou de lâcher, « Générer la suite » de l'onglet Éditer. Dans la scène, ils ouvrent
 * l'emplacement à écrire de la carte ; depuis la section Graphe de `/`, ils mènent à la vue Graphe
 * de la même scène, où la demande est servie une fois le dialogue chargé.
 */
import { useSceneLotStore } from '../../store/sceneLotStore'
import { useSceneSearchStore } from '../../store/sceneSearchStore'
import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore, type WriteSlotRequest } from '../../store/graphViewStore'
import { useEditJournalStore } from '../../store/editJournalStore'
import { freeOutcomesOf, isGroupTarget, useWriteSlotStore, type PendingSlotRequest } from '../../store/writeSlotStore'
import { openDialogueId } from '../../store/utils/dialogueOrigin'
import { useSceneReadOnly } from '../../hooks/useSceneReadOnly'
import { getParentChoiceForTestNode } from '../../utils/testNodeSync'
import { normalizeDialogueFilenameKey } from '../../utils/formatDialogueTitle'
import { buildSceneHref } from '../scene/shell/sceneRoute'
import { isScenePhoneNow } from '../scene/shell/useSceneBinderLayout'
import { bringCardSlotIntoView, NOTHING_TO_WRITE_MESSAGE, openCardWriteSlot, openFirstOpenSlot } from '../scene/slot/slotModel'
import type { UseToastFn } from '../shared'

/** Après l'ajustement de la vue au chargement (`GraphCanvas` : double image, puis 150 ms). */
const PENDING_SLOT_REVEAL_DELAY_MS = 250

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
 * l'appelant dit qu'il n'y a rien à écrire ici et le Script garde ses propres emplacements.
 */
export function serveWriteSlotRequest(request: SlotRequest): boolean {
  if (isScenePhoneNow()) return false
  const { nodeId, choiceIndex, outcome } = normalized(request)
  if (!useGraphStore.getState().nodes.some((node) => node.id === nodeId)) return false
  // Barre de test dont les 4 issues sont écrites : le groupe n'aurait rien à lancer.
  if (choiceIndex !== null && isGroupTarget({ parentNodeId: nodeId, choiceIndex, outcome }) && freeOutcomesOf(nodeId, choiceIndex).length === 0) {
    return false
  }
  const opened = choiceIndex === null ? openFirstOpenSlot(nodeId) : (openCardWriteSlot(nodeId, choiceIndex, outcome), true)
  if (opened) useGraphViewStore.getState().requestRevealGraph()
  return opened
}

function pendingFor(filename: string, request: WriteSlotRequest): PendingSlotRequest {
  const { nodeId, choiceIndex, outcome } = normalized(request)
  return { filename, nodeId, ...(choiceIndex === null ? {} : { choiceIndex, outcome }) }
}

/** Même dialogue, que l'un soit nommé par son fichier (`x.json`) et l'autre par son id. */
function sameDialogue(a: string, b: string): boolean {
  return normalizeDialogueFilenameKey(a) === normalizeDialogueFilenameKey(b)
}

/**
 * Sert les demandes d'emplacement dans la scène, reprend les jobs gardés et la demande venue de
 * `/` une fois le dialogue chargé, et signale chaque résultat posé (`onArrival`). Hors scène sans
 * routeur, la demande mène à la scène par une navigation complète.
 */
export function useSceneWriteSlots({
  isScene,
  inRouter,
  filename,
  loading,
  toast,
  onArrival,
}: {
  isScene: boolean
  inRouter: boolean
  filename: string | null
  loading: boolean
  toast: UseToastFn
  onArrival: () => void
}): void {
  const request = useGraphViewStore((s) => s.writeSlotRequest)
  const readOnly = useSceneReadOnly()
  useEffect(() => {
    if (!request || (!isScene && inRouter)) return
    useGraphViewStore.getState().clearWriteSlotRequest()
    // Hors scène et hors routeur (tests isolés) : aucune scène où servir la demande.
    if (readOnly || !isScene) return
    if (!serveWriteSlotRequest(request)) toast(NOTHING_TO_WRITE_MESSAGE, 'info')
  }, [request, isScene, inRouter, readOnly, toast])

  const dialogueId = useGraphStore((s) => openDialogueId(s))
  useEffect(() => {
    if (!isScene || loading || !dialogueId) return
    // Au montage, le store peut encore porter la scène quittée : attendre celle demandée.
    if (filename && !sameDialogue(filename, dialogueId)) return
    // Journal d'édition (story 20.17) : versions, options et provenance d'un document enregistré.
    if (useGraphStore.getState().documentId === dialogueId) {
      void useEditJournalStore.getState().load(dialogueId, { canWrite: !readOnly })
    }
    const store = useWriteSlotStore.getState()
    store.resumeJobs(dialogueId)
    // Lot de la scène (story 20.12 lot B) : son suivi reprend ; ses résultats en attente ne sont
    // posés qu'en écriture (lecture seule : l'avancement seul, dans la barre d'état).
    void useSceneLotStore.getState().resumeForDialogue(dialogueId, { readOnly })
    // Recherche de fiches (story 15.4) arrivée pendant que la scène était fermée.
    useSceneSearchStore.getState().poseReceived(dialogueId)
    const loaded = useGraphStore.getState().dialogueMetadata.filename || dialogueId
    const pending = store.takePendingSlot(loaded)
    if (!pending || readOnly) return
    if (!serveWriteSlotRequest(pending)) {
      toast(NOTHING_TO_WRITE_MESSAGE, 'info')
      return
    }
    // Juste chargées, les cartes ne sont pas encore mesurées et l'ajustement du chargement
    // (`GraphCanvas`, jusqu'à 150 ms) recadre ensuite sur tout le graphe : l'emplacement ouvert
    // revient dans la vue après lui, s'il est toujours ouvert.
    const opened = useWriteSlotStore.getState().graphSlot
    if (!opened) return
    // Sans nettoyage : la demande est déjà consommée, et un nouveau rendu ne doit pas l'annuler.
    window.setTimeout(() => {
      const current = useWriteSlotStore.getState().graphSlot
      if (current !== opened) return
      bringCardSlotIntoView(current.target.parentNodeId, current.target.choiceIndex, current.target.outcome)
    }, PENDING_SLOT_REVEAL_DELAY_MS)
  }, [isScene, loading, dialogueId, filename, readOnly, toast])

  const arrivals = useWriteSlotStore((s) => s.arrivals)
  const seenArrivals = useRef(arrivals)
  useEffect(() => {
    if (arrivals === seenArrivals.current) return
    seenArrivals.current = arrivals
    onArrival()
  }, [arrivals, onArrival])
}

/**
 * Section Graphe de `/`, dans un routeur : la demande devient une navigation vers la vue Graphe de
 * la scène, l'emplacement s'y ouvrant au chargement (même mécanisme que `ScenePlayRedirect`).
 */
export function SceneWriteSlotRedirect({ filename }: { filename: string | null }) {
  const navigate = useNavigate()
  const request = useGraphViewStore((s) => s.writeSlotRequest)
  const readOnly = useSceneReadOnly()
  useEffect(() => {
    if (!request) return
    useGraphViewStore.getState().clearWriteSlotRequest()
    if (readOnly || !filename) return
    useWriteSlotStore.getState().requestPendingSlot(pendingFor(filename, request))
    navigate(buildSceneHref(filename, 'graphe'))
  }, [request, readOnly, filename, navigate])
  return null
}
