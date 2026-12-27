import { useCallback, useEffect, useState } from 'react'
import { listAccountBudgets, type BudgetResponse } from '../../api/costs'

type BudgetsByUsername = Readonly<Record<string, BudgetResponse>>

/**
 * Budget du mois de chaque compte actif, relu quand la liste des actifs change (compte créé ou
 * réactivé). `failed` : la gestion des comptes reste utilisable sans eux.
 */
export function useAccountBudgets(activeUsernames: string) {
  const [budgets, setBudgets] = useState<BudgetsByUsername>({})
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!activeUsernames) return
    let alive = true
    listAccountBudgets()
      .then((accounts) => {
        if (!alive) return
        setBudgets(Object.fromEntries(accounts.map(({ username, ...budget }) => [username, budget])))
        setFailed(false)
      })
      .catch(() => {
        if (alive) setFailed(true)
      })
    return () => {
      alive = false
    }
  }, [activeUsernames])

  const setBudget = useCallback((username: string, budget: BudgetResponse) => {
    setBudgets((current) => ({ ...current, [username]: budget }))
  }, [])

  return { budgets, failed, setBudget }
}
