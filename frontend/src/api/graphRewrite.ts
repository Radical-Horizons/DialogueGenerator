/**
 * Réécrire une sélection (story 20.13, A5) : estimation sans appel LLM, puis trois
 * remplacements de la plage. Le serveur ne touche pas au document : le front pose.
 */
import apiClient from './client'
import { API_TIMEOUTS } from '../constants'
import type { RewriteSpanEstimate, RewriteSpanRequest, RewriteSpanResponse } from '../types/graph'

const BASE = '/api/v1/unity-dialogues/graph/rewrite-span'

export async function estimateRewriteSpan(request: RewriteSpanRequest): Promise<RewriteSpanEstimate> {
  const response = await apiClient.post<RewriteSpanEstimate>(`${BASE}/estimate`, request)
  return response.data
}

export async function rewriteSpan(request: RewriteSpanRequest): Promise<RewriteSpanResponse> {
  const response = await apiClient.post<RewriteSpanResponse>(BASE, request, { timeout: API_TIMEOUTS.MODEL_ANSWER })
  return response.data
}
