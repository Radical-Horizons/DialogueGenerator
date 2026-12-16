/**
 * Libellés et ouverture de l'emplacement à écrire (story 20.11 lot B), partagés par le Script et
 * le Graphe.
 */
import { useGraphStore } from '../../../store/graphStore'
import {
  slotChildPosition,
  useWriteSlotStore,
  type WriteSlotGeneration,
  type WriteSlotTarget,
} from '../../../store/writeSlotStore'
import { TEXT_CARD_WIDTH } from '../../../utils/textCardLayout'
import { TEST_RESULT_EDGE_CONFIG, type TestOutcomeHandle } from '../../../utils/graphEdgeBuilders'
import { bringCardSpanToWriteTier, bringCardToWriteTier } from '../../graph/enterTextCard'

const ERROR_REASONS: Record<string, string> = {
  api_error: 'ERREUR DU FOURNISSEUR',
  network: 'CONNEXION PERDUE',
  request: 'REQUÊTE REFUSÉE',
  validation: 'RÉPONSE INVALIDE',
  internal: 'ERREUR DU SERVEUR',
  target: 'CIBLE CHANGÉE',
  full: 'OPTIONS AU COMPLET',
}

/** « ÉCHEC · DÉLAI DÉPASSÉ APRÈS 60 S » : la raison en capitales mono. */
export function errorReason(error: NonNullable<WriteSlotGeneration['error']>): string {
  if (error.code === 'timeout') return `DÉLAI DÉPASSÉ APRÈS ${Math.max(1, Math.round(error.elapsedMs / 1000))} S`
  return ERROR_REASONS[error.code] ?? 'ÉCHEC DE LA GÉNÉRATION'
}

/** « SUITE · RÉP. 01 », « RÉUSSITE · RÉP. 01 ». */
export function cardSlotLabel(target: Pick<WriteSlotTarget, 'choiceIndex' | 'outcome'>): string {
  if (target.choiceIndex === null) return 'SUITE'
  const num = String(target.choiceIndex + 1).padStart(2, '0')
  const outcome = TEST_RESULT_EDGE_CONFIG.find(({ handleId }) => handleId === target.outcome)
  return `${outcome ? outcome.shortLabel : 'SUITE'} · RÉP. ${num}`
}

/**
 * « À ÉCRIRE » d'une réponse sans test ou d'une ligne d'issue : l'emplacement s'ouvre à droite de
 * la carte, seule sélectionnée, vue au palier « écrire ».
 */
export function openCardWriteSlot(nodeId: string, choiceIndex: number, outcome: TestOutcomeHandle | null): void {
  const node = useGraphStore.getState().nodes.find((n) => n.id === nodeId)
  const speaker = typeof node?.data?.speaker === 'string' ? node.data.speaker : ''
  useWriteSlotStore.getState().openGraphSlot({ parentNodeId: nodeId, choiceIndex, outcome, speaker })
  useGraphStore.getState().setSelectedNode(nodeId)
  if (!node) {
    bringCardToWriteTier(nodeId)
    return
  }
  // L'emplacement est dans la colonne suivante : la carte et lui, ensemble dans la vue.
  const { left } = cardSlotOffset(node.position, [{ parentNodeId: nodeId, choiceIndex, outcome, speaker }])
  const from = Math.min(0, left)
  const to = Math.max(TEXT_CARD_WIDTH, left + CARD_SLOT_WIDTH_PX)
  bringCardSpanToWriteTier(nodeId, from, to - from)
}

/** Largeur de l'emplacement dans le Graphe (board `Graphe` : carte pointillée de 300 px). */
export const CARD_SLOT_WIDTH_PX = 300

/** Écart entre la carte et l'emplacement, dans le repère du graphe. */
export const CARD_SLOT_GAP_PX = 34

/**
 * Place du bloc, relative à la carte : là où la suite de la première réponse sera posée (comme la
 * carte fantôme du board), sinon juste à droite de la carte.
 */
export function cardSlotOffset(
  parentPosition: { x: number; y: number } | null,
  targets: WriteSlotTarget[],
): { left: number; top: number } {
  const first = [...targets].sort((a, b) => (a.choiceIndex ?? -1) - (b.choiceIndex ?? -1))[0]
  const child = first ? slotChildPosition(first) : undefined
  if (!child || !parentPosition) return { left: TEXT_CARD_WIDTH + CARD_SLOT_GAP_PX, top: 0 }
  return { left: child.x - parentPosition.x, top: child.y - parentPosition.y }
}
