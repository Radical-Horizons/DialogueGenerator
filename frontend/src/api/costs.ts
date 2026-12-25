/**
 * Client API pour les endpoints de cost governance.
 */
import apiClient from './client'
import type { BudgetResponse } from '../types/costs'

export type {
  BudgetResponse,
  UpdateBudgetRequest,
} from '../types/costs'

/**
 * Récupère le budget actuel.
 */
export async function getBudget(): Promise<BudgetResponse> {
  const response = await apiClient.get('/api/v1/costs/budget')
  return response.data
}

/**
 * Met à jour le quota budget.
 */
export async function updateBudget(quota: number): Promise<BudgetResponse> {
  const response = await apiClient.put('/api/v1/costs/budget', { quota })
  return response.data
}
