/**
 * Client API pour les endpoints de cost governance.
 */
import apiClient from './client'
import type { AccountBudgetResponse, BudgetResponse } from '../types/costs'

export type { BudgetResponse } from '../types/costs'

/**
 * Récupère le budget actuel.
 */
export async function getBudget(): Promise<BudgetResponse> {
  const response = await apiClient.get('/api/v1/costs/budget')
  return response.data
}

/** Budget du mois de chaque compte actif. Réservé à l'administrateur. */
export async function listAccountBudgets(): Promise<AccountBudgetResponse[]> {
  const response = await apiClient.get('/api/v1/costs/budgets')
  return response.data
}

/** Change le quota de l'administrateur connecté ; `null` : suivre celui de l'équipe. */
export async function updateBudget(quota: number | null): Promise<BudgetResponse> {
  const response = await apiClient.put('/api/v1/costs/budget', { quota })
  return response.data
}

/** Change le quota des comptes sans quota propre ; rend le budget de l'administrateur. */
export async function updateTeamQuota(quota: number): Promise<BudgetResponse> {
  const response = await apiClient.put('/api/v1/costs/team-quota', { quota })
  return response.data
}

/** Change le quota d'un compte ; `null` : suivre celui de l'équipe. Réservé à l'administrateur. */
export async function updateAccountBudget(username: string, quota: number | null): Promise<BudgetResponse> {
  const response = await apiClient.put('/api/v1/costs/budget', { quota, username })
  return response.data
}
