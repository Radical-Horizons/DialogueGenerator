/**
 * Relire la scène (story 20.14 lot B) : estimation sans appel LLM, puis une passe de relecture.
 * Notes ancrées en positions UTF-16 du texte brut ; le serveur ne touche pas au document.
 */
import type { ContextSelection } from '../types/api'
import apiClient from './client'
import type { GraphCallSettings } from '../types/graph'

const BASE = '/api/v1/unity-dialogues/graph/scene-review'

export type SceneReviewField = 'line' | 'choice'
export type SceneReviewKind = 'quality' | 'language' | 'slop'

export interface SceneReviewRequest extends GraphCallSettings {
  dialogue_id: string
  dialogue_nodes: Array<Record<string, unknown>>
  context_selections?: ContextSelection
  npc_speaker_id?: string | null
  player_character_id?: string | null
  narrative_tags?: string[] | null
  author_profile?: string | null
  llm_model_identifier?: string | null
}

export interface SceneReviewEstimate {
  prompt_tokens: number
  completion_tokens: number
  estimated_cost_usd: number
  estimated_cost_eur: number
  model_id: string
}

/** Passage d'un champ : `text.slice(start, end) === excerpt` (positions UTF-16). */
export interface SceneReviewPassage {
  node_id: string
  field: SceneReviewField
  choice_id: string | null
  start: number
  end: number
  excerpt: string
}

export interface SceneReviewNote extends SceneReviewPassage {
  id: string
  kind: SceneReviewKind
  title: string
  comment: string
  related: SceneReviewPassage[]
}

export interface SceneReviewResponse {
  notes: SceneReviewNote[]
  reviewed_at: string
  call_id: string | null
  cost_usd: number
  cost_eur: number
  model_id: string
}

export async function estimateSceneReview(request: SceneReviewRequest): Promise<SceneReviewEstimate> {
  const response = await apiClient.post<SceneReviewEstimate>(`${BASE}/estimate`, request)
  return response.data
}

export async function reviewScene(request: SceneReviewRequest): Promise<SceneReviewResponse> {
  // Un seul appel LLM sur toute la scène : plus long qu'une suite.
  const response = await apiClient.post<SceneReviewResponse>(BASE, request, { timeout: 180000 })
  return response.data
}
