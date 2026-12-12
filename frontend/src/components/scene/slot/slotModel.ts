/**
 * Libellés et ouverture de l'emplacement à écrire (story 20.11 lot B), partagés par le Script et
 * le Graphe.
 */
import { useGraphStore } from '../../../store/graphStore'
import { useWriteSlotStore, type WriteSlotGeneration, type WriteSlotTarget } from '../../../store/writeSlotStore'
import { TEST_RESULT_EDGE_CONFIG, type TestOutcomeHandle } from '../../../utils/graphEdgeBuilders'
import { bringCardToWriteTier } from '../../graph/enterTextCard'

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
  bringCardToWriteTier(nodeId)
}
