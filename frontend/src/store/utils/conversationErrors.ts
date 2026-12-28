/**
 * Erreurs d'une demande au modèle, lues sur `error.code` : les issues d'un tour de conversation
 * (Discussion d'une réplique, « Demander », recherche de fiches), que chaque store applique à son
 * état, et la phrase d'un échec, la même pour toute demande dont la réponse arrive d'un bloc.
 */
import { getBudget } from '../../api/costs'
import { readApiError } from '../../types/errors'
import { isBudgetReached, isQuotaExceededError } from '../../utils/budgetReached'

/**
 * Phrase d'une demande au modèle en échec. Le serveur dit la sienne (`describe_generation_error`) ;
 * le navigateur ne parle que s'il n'a rien reçu : la demande est peut-être partie, donc facturée.
 *
 * @param subject Ce que l'auteur attendait, au féminin : « la réécriture ».
 */
export function modelRequestError(error: unknown, subject: string): string {
  if (isQuotaExceededError(error)) return `Budget atteint : ${subject} n’est pas partie.`
  const { status, message } = readApiError(error)
  if (message) return message
  if (status) return `${subject[0].toUpperCase()}${subject.slice(1)} a échoué.`
  if ((error as { code?: string } | null)?.code === 'ECONNABORTED') {
    return 'Le modèle n’a pas répondu à temps. La demande a pu être facturée.'
  }
  return `Connexion perdue : ${subject} n’est pas arrivée. La demande a pu être facturée.`
}

/** Issue d'un tour refusé ou en échec. */
export type TurnFailure =
  /** 403 : plus le droit (rôle, partage retiré) ⇒ lecture seule. */
  | { kind: 'forbidden' }
  /** 404 `generation_trace_not_found` : la génération n'est plus rejouable. */
  | { kind: 'trace_lost'; message: string | undefined }
  /** 409 `conversation_full` : jamais un conflit de révision. */
  | { kind: 'full' }
  /** 429 `QUOTA_EXCEEDED` : plafond du budget mensuel (`quota` s'il est lisible). */
  | { kind: 'budget'; quota: number | null }
  /** Tout le reste (modèle, réseau, autre 429) : réessayable. */
  | { kind: 'model' }

/** Range l'erreur d'un tour ; lit le budget pour un 429 `QUOTA_EXCEEDED`. */
export async function classifyTurnFailure(error: unknown): Promise<TurnFailure> {
  const info = readApiError(error)
  if (info.status === 403) return { kind: 'forbidden' }
  if (info.status === 404 && info.code === 'generation_trace_not_found') {
    return { kind: 'trace_lost', message: info.message }
  }
  if (info.status === 409 && info.code === 'conversation_full') return { kind: 'full' }
  if (isQuotaExceededError(error)) {
    let quota: number | null = null
    try {
      const budget = await getBudget()
      if (isBudgetReached(budget)) quota = budget.quota
    } catch {
      // Le blocage suffit : le plafond n'est qu'un détail du message.
    }
    return { kind: 'budget', quota }
  }
  return { kind: 'model' }
}
