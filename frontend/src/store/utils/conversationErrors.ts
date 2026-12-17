/**
 * Erreurs des conversations avec l'IA, lues sur `error.code` (story 20.21, partagé en 20.22 par
 * la Discussion d'une réplique et « Demander ») : un tour en échec se range dans une seule de ces
 * issues, que chaque store applique à son état (question remise dans le champ dans tous les cas).
 */
import { getBudget } from '../../api/costs'
import { isBudgetReached, isQuotaExceededError } from '../../utils/budgetReached'

export interface ServerError {
  status?: number
  code?: string
  message?: string
}

/** Statut, code et message d'une erreur Axios de l'API (`{ error: { code, message } }`). */
export function serverError(error: unknown): ServerError {
  const response = (error as { response?: { status?: number; data?: { error?: { code?: unknown; message?: unknown } } } })
    ?.response
  const data = response?.data?.error
  return {
    status: response?.status,
    code: typeof data?.code === 'string' ? data.code : undefined,
    message: typeof data?.message === 'string' ? data.message : undefined,
  }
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
  const info = serverError(error)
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
