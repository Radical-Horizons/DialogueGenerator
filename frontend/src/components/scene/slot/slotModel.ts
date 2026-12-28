/**
 * Libellés et ouverture de l'emplacement à écrire (story 20.11 lot B), partagés par le Script et
 * le Graphe.
 */
import { useGraphStore } from '../../../store/graphStore'
import type { WriteSlotGeneration, WriteSlotTarget } from '../../../store/writeSlot/model'
import { choicesOf, firstOpenTarget, slotChildPosition } from '../../../store/writeSlot/targets'
import { useWriteSlotStore } from '../../../store/writeSlotStore'
import { isIntendedEnd } from '../../../utils/graphChoiceLabels'
import { TEXT_CARD_WIDTH, textCardWidth } from '../../../utils/textCardLayout'
import { TEST_RESULT_EDGE_CONFIG, type TestOutcomeHandle } from '../../../utils/graphEdgeBuilders'
import { bringCardSpanToWriteTier, bringCardToWriteTier } from '../../graph/enterTextCard'

const ERROR_REASONS: Record<string, string> = {
  api_error: 'ERREUR DU FOURNISSEUR',
  network: 'CONNEXION PERDUE',
  request: 'REQUÊTE REFUSÉE',
  validation: 'RÉPONSE INVALIDE',
  internal: 'ERREUR DU SERVEUR',
}

/** « ÉCHEC · DÉLAI DÉPASSÉ APRÈS 60 S » : la raison en capitales mono. */
export function errorReason(error: NonNullable<WriteSlotGeneration['error']>): string {
  if (error.code === 'timeout') return `DÉLAI DÉPASSÉ APRÈS ${Math.max(1, Math.round(error.elapsedMs / 1000))} S`
  return ERROR_REASONS[error.code] ?? 'ÉCHEC DE LA GÉNÉRATION'
}

/** « SUITE · RÉP. 01 », « RÉUSSITE · RÉP. 01 », « 4 ISSUES · RÉP. 01 » (`group`). */
export function cardSlotLabel(target: Pick<WriteSlotTarget, 'choiceIndex' | 'outcome'>, group = false): string {
  if (target.choiceIndex === null) return 'SUITE'
  const num = String(target.choiceIndex + 1).padStart(2, '0')
  if (group) return `4 ISSUES · RÉP. ${num}`
  const outcome = TEST_RESULT_EDGE_CONFIG.find(({ handleId }) => handleId === target.outcome)
  return `${outcome ? outcome.shortLabel : 'SUITE'} · RÉP. ${num}`
}

/**
 * Pourquoi « Générer nœud » n'ouvre rien : ni réponse ouverte, ni issue vide, ni suite libre.
 * `choiceIndex` : la demande vise cette réponse (barre de test), d'autres peuvent rester ouvertes.
 */
export function nothingToWriteMessage(nodeId: string, choiceIndex: number | null): string {
  const { nodes } = useGraphStore.getState()
  const choices = choicesOf(nodes, nodeId)
  if (!choices || (choices.length > 0 && choices.every(isIntendedEnd))) return 'Cette réplique termine la scène.'
  if (choices.length === 0) return 'Cette réplique a déjà une suite.'
  if (choiceIndex !== null && firstOpenTarget(nodes, nodeId)) return 'Cette réponse a déjà une suite.'
  return 'Toutes les réponses ont déjà une suite.'
}

/**
 * « Générer nœud », CTRL+G, « Générer » du menu de carte (lot D) : l'emplacement de la carte sur sa
 * première cible ouverte ; faux s'il n'y en a aucune.
 */
export function openFirstOpenSlot(nodeId: string): boolean {
  const target = firstOpenTarget(useGraphStore.getState().nodes, nodeId)
  if (!target) return false
  openCardWriteSlot(nodeId, target.choiceIndex, target.outcome)
  return true
}

/**
 * « À ÉCRIRE » d'une réponse sans test, d'une ligne d'issue ou de « 4 ISSUES » (issue nulle d'une
 * réponse testée : emplacement de groupe) : l'emplacement s'ouvre à droite de la carte, seule
 * sélectionnée, vue au palier « écrire ».
 */
export function openCardWriteSlot(nodeId: string, choiceIndex: number | null, outcome: TestOutcomeHandle | null): void {
  const node = useGraphStore.getState().nodes.find((n) => n.id === nodeId)
  const speaker = typeof node?.data?.speaker === 'string' ? node.data.speaker : ''
  useWriteSlotStore.getState().openGraphSlot({ parentNodeId: nodeId, choiceIndex, outcome, speaker })
  useGraphStore.getState().setSelectedNode(nodeId)
  bringCardSlotIntoView(nodeId, choiceIndex, outcome)
}

/** La carte et son emplacement, ensemble dans la vue au palier « écrire ». */
function bringCardSlotIntoView(nodeId: string, choiceIndex: number | null, outcome: TestOutcomeHandle | null): void {
  const node = useGraphStore.getState().nodes.find((n) => n.id === nodeId)
  if (!node) {
    bringCardToWriteTier(nodeId)
    return
  }
  const speaker = typeof node.data?.speaker === 'string' ? node.data.speaker : ''
  // L'emplacement est dans la colonne suivante : la carte et lui, ensemble dans la vue.
  const width = textCardWidth(node)
  const { left } = cardSlotOffset(node.position, [{ parentNodeId: nodeId, choiceIndex, outcome, speaker }], width)
  const from = Math.min(0, left)
  const to = Math.max(width, left + CARD_SLOT_WIDTH_PX)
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
  /** Largeur de la carte (`textCardWidth`) : une carte à test est plus large. */
  parentWidth: number = TEXT_CARD_WIDTH,
): { left: number; top: number } {
  const first = [...targets].sort((a, b) => (a.choiceIndex ?? -1) - (b.choiceIndex ?? -1))[0]
  const child = first ? slotChildPosition(useGraphStore.getState(), first) : undefined
  if (!child || !parentPosition) return { left: parentWidth + CARD_SLOT_GAP_PX, top: 0 }
  return { left: child.x - parentPosition.x, top: child.y - parentPosition.y }
}
