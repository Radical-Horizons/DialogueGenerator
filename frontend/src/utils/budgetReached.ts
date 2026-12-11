/**
 * Budget mensuel atteint (story 20.10) : quand le panneau de génération bloque, et la date de
 * reprise qu'il annonce.
 */
import type { BudgetResponse } from '../types/costs'

const MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
] as const

/** Un plafond positif entièrement consommé ; sans plafond (quota ≤ 0), rien n'est bloqué ici. */
export function isBudgetReached(budget: Pick<BudgetResponse, 'quota' | 'percentage'> | null | undefined): boolean {
  return !!budget && budget.quota > 0 && budget.percentage >= 100
}

/** Mois du premier jour du mois suivant, heure locale : les appels reprennent ce jour-là. */
export function nextBudgetResetMonth(now: Date): string {
  const reset = new Date(now.getFullYear(), now.getMonth() + 1, 1)
  return MONTHS[reset.getMonth()]
}

/** Corps d'une réponse 429 du middleware de coûts : `{ error: { code: 'QUOTA_EXCEEDED' } }`. */
export function isQuotaExceededError(error: unknown): boolean {
  const response = (error as { response?: { status?: number; data?: { error?: { code?: string } } } })?.response
  return response?.status === 429 && response.data?.error?.code === 'QUOTA_EXCEEDED'
}
