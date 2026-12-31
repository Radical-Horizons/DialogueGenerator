/** Types partagés pour les endpoints `/api/v1/costs/*`. */

export interface BudgetResponse {
  quota: number
  amount: number
  percentage: number
  remaining: number
  /** Faux : le compte suit le quota de l'équipe. */
  own_quota: boolean
  /** Quota mensuel des comptes sans quota propre. */
  team_quota: number
}

/** Budget d'un compte actif, vu par l'administrateur. */
export interface AccountBudgetResponse extends BudgetResponse {
  username: string
}
