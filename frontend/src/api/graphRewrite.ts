/**
 * Réécrire une sélection (story 20.13, A5) : estimation sans appel LLM, puis trois
 * remplacements de la plage. Le serveur ne touche pas au document : le front pose.
 */
import apiClient from './client'
import type { RewriteSpanEstimate, RewriteSpanRequest, RewriteSpanResponse } from '../types/graph'

const BASE = '/api/v1/unity-dialogues/graph/rewrite-span'

export async function estimateRewriteSpan(request: RewriteSpanRequest): Promise<RewriteSpanEstimate> {
  const response = await apiClient.post<RewriteSpanEstimate>(`${BASE}/estimate`, request)
  return response.data
}

export async function rewriteSpan(request: RewriteSpanRequest): Promise<RewriteSpanResponse> {
  // Un seul appel LLM : le délai de `generate-node` d'un nœud suffit.
  const response = await apiClient.post<RewriteSpanResponse>(BASE, request, { timeout: 120000 })
  return response.data
}
