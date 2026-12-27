/** Types partagés pour les endpoints `/api/v1/costs/*`. */

export interface BudgetResponse {
  quota: number
  amount: number
  percentage: number
  remaining: number
}

/** Budget d'un compte actif, vu par l'administrateur. */
export interface AccountBudgetResponse extends BudgetResponse {
  username: string
}
