/** Plafond de dépense vu des emplacements : dit en place une fois atteint, annoncé à 90 %. */
import { getBudget } from '../../api/costs'
import { isBudgetReached } from '../../utils/budgetReached'
import { formatCost, formatPercent } from '../../utils/formatCurrency'
import { toastManager } from '../toastStore'
import { announceBudgetReached } from './announcements'
import type { SlotRuntime } from './runtime'
import type { SlotStore } from './state'

/** Fenêtre où un second lancement (les 4 issues d'un groupe) ne répète pas l'avertissement. */
const BUDGET_WARNING_WINDOW_MS = 10_000

/**
 * Avertissement à 90 % du quota (gouvernance de coût) : lu après le départ du job, il ne retarde ni ne
 * bloque rien ; le plafond reste au 429.
 */
export function warnIfBudgetNear(runtime: SlotRuntime): void {
  const now = Date.now()
  if (now - runtime.budgetWarnedAt < BUDGET_WARNING_WINDOW_MS) return
  runtime.budgetWarnedAt = now
  void getBudget()
    .then((budget) => {
      if (budget.percentage < 90 || budget.percentage >= 100) return
      toastManager.show(
        `Budget atteint à ${formatPercent(budget.percentage)} — ${formatCost(budget.remaining, 'USD')} restants`,
        'warning',
        5000,
        undefined,
        { placement: 'scene' },
      )
    })
    .catch(() => {})
}

/** Plusieurs emplacements ouverts à la fois partagent la même lecture. */
export function refreshBudget(store: SlotStore, runtime: SlotRuntime): Promise<void> {
  runtime.budgetRequest ??= getBudget()
    .then((budget) => {
      const reached = isBudgetReached(budget)
      // Déjà connu (429, emplacement voisin) : déjà dit.
      if (reached && !store.getState().reachedBudget) announceBudgetReached()
      store.setState({ reachedBudget: reached ? budget : null })
    })
    .catch(() => {
      // Lecture impossible : le POST du job tranchera (429).
    })
    .finally(() => {
      runtime.budgetRequest = null
    })
  return runtime.budgetRequest
}
