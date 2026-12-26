/**
 * Lot par emplacement d'une scène (story 20.12) : aperçu sans appel LLM, lancement, suivi,
 * interruption et abandon, sur `…/graph/scene-lots`.
 *
 * Les montants sont rendus en euros par le serveur (taux d'`estimate-cost`) : le front n'en
 * convertit aucun.
 */
import apiClient from './client'
import type { GenerateNodeResponse, GraphGenerationSettings, UnityDialogueNodeSnapshot } from '../types/graph'
import type { BatchGenerateParentSpec } from './batchNodeGeneration'

const BASE = '/api/v1/unity-dialogues/graph/scene-lots'

export type SceneLotScope = 'choice' | 'node' | 'level' | 'scene'

export type SceneLotStatus =
  | 'queued'
  | 'running'
  | 'completed'
  | 'cancelled'
  | 'interrupted'
  | 'abandoned'
  | 'error'

export interface SceneLotFilters {
  skip_empty_responses: boolean
  skip_unreached: boolean
  /** Niveau maximal du parent (portées `level` et `scene`) ; `null` = coupé. */
  max_depth: number | null
}

/** Suite désignée par sa réponse, pas par sa position. */
export interface SceneLotSlotRef {
  parent_node_id: string
  choice_key: string
  outcome_rank: number | null
}

/** Ce que le front fournit pour générer : la scène et une requête par parent. */
export type SceneLotGeneration = GraphGenerationSettings & {
  dialogue_nodes: UnityDialogueNodeSnapshot[]
  parents: BatchGenerateParentSpec[]
  /** Suites en génération hors du lot, ou reçues et pas encore posées : exclues. */
  busy_slots?: SceneLotSlotRef[]
  llm_model_identifier?: string
  narrative_tags?: string[]
  author_profile?: string
  max_choices?: number | null
  choices_mode?: 'free' | 'capped'
}

export type SceneLotPreviewRequest = SceneLotGeneration & {
  scope: SceneLotScope
  parent_node_id?: string | null
  choice_index?: number | null
  filters: SceneLotFilters
}

export interface SceneSlotPayload {
  /** `parent|réponse|issue` = `scriptSlotKey`. */
  key: string
  parent_node_id: string
  choice_index: number
  outcome?: string | null
  outcome_rank?: number | null
  level?: number | null
  empty_response?: boolean
  /** Clé de la réponse au lancement (`choiceKeyOf`) : c'est elle qui désigne la réponse à l'arrivée. */
  choice_key?: string
}

export interface SceneLotScopeCounts {
  scope: SceneLotScope
  slot_count: number
  raw_count: number
  removed_empty: number
  removed_unreached: number
  removed_both: number
  removed_depth: number
  /** Retirées parce qu'une génération isolée les écrit déjà. */
  removed_busy?: number
}

export interface SceneLotParentEstimate {
  parent_node_id: string
  slot_count: number
  prompt_tokens_per_slot: number
  completion_tokens_per_slot: number
}

export interface SceneLotPreviewResponse {
  counts: SceneLotScopeCounts
  scopes: SceneLotScopeCounts[]
  slots: SceneSlotPayload[]
  parents: SceneLotParentEstimate[]
  prompt_tokens: number
  completion_tokens: number
  estimated_cost_usd: number
  estimated_cost_eur: number
  model_id: string
}

export type SceneLotCreateRequest = SceneLotGeneration & {
  dialogue_id: string
  slot_keys: string[]
  resume_job_id?: string
}

export interface SceneLotSlotResult {
  key: string
  status: 'ok' | 'error' | 'skipped'
  response?: GenerateNodeResponse | null
  call_id?: string | null
  cost_usd?: number
  spent_tokens?: number
  error?: string | null
  finished_at?: string
  /** Déjà traité par le front (posé, déjà là, cible partie) : ne se repose jamais. */
  applied?: boolean
}

export interface SceneLotJob {
  job_id: string
  dialogue_id: string
  status: SceneLotStatus
  current: number
  total: number
  /** Clé de l'emplacement en cours (vide entre deux). */
  detail: string
  cancelled: boolean
  /** Un appel du lot tourne encore (interrompu compris) : ni reprise ni abandon. */
  busy?: boolean
  error?: string | null
  model_id?: string | null
  created_at: string
  /** Heure de l'arrêt (interruption, redémarrage, fin, erreur) ; `null` pendant le lot. */
  stopped_at?: string | null
  slots: SceneSlotPayload[]
  results: Record<string, SceneLotSlotResult>
  prompt_tokens: number
  completion_tokens: number
  estimated_cost_eur: number
  /** Tokens réels des appels déjà faits, échecs relancés compris. */
  spent_tokens: number
  spent_cost_eur: number
}

/** Comptes, retraits, emplacements et coût estimé d'une portée ; aucun appel LLM. */
export async function previewSceneLot(body: SceneLotPreviewRequest): Promise<SceneLotPreviewResponse> {
  const response = await apiClient.post<SceneLotPreviewResponse>(`${BASE}/preview`, body, {
    timeout: 60000,
  })
  return response.data
}

/** 202 : lot créé (ou repris par `resume_job_id`). 409 `SCENE_LOT_EXISTS`, 422, 429 : rien lancé. */
export async function startSceneLot(body: SceneLotCreateRequest): Promise<SceneLotJob> {
  const response = await apiClient.post<SceneLotJob>(BASE, body, { timeout: 60000 })
  return response.data
}

export async function getSceneLot(jobId: string): Promise<SceneLotJob> {
  const response = await apiClient.get<SceneLotJob>(`${BASE}/${encodeURIComponent(jobId)}`)
  return response.data
}

/** Lot de ce dialogue : l'ouvert, sinon le dernier ; `null` s'il n'y en a pas. */
export async function getSceneLotForDialogue(dialogueId: string): Promise<SceneLotJob | null> {
  const response = await apiClient.get<{ job: SceneLotJob | null }>(BASE, {
    params: { dialogue_id: dialogueId },
  })
  return response.data.job ?? null
}

export async function cancelSceneLot(jobId: string): Promise<SceneLotJob> {
  const response = await apiClient.post<SceneLotJob>(`${BASE}/${encodeURIComponent(jobId)}/cancel`)
  return response.data
}

/** Note les résultats traités par le front : ils ne seront plus reposés (rejet, undo, rechargement). */
export async function acknowledgeSceneLotResults(jobId: string, keys: string[]): Promise<SceneLotJob> {
  const response = await apiClient.post<SceneLotJob>(`${BASE}/${encodeURIComponent(jobId)}/applied`, { keys })
  return response.data
}

export async function abandonSceneLot(jobId: string): Promise<SceneLotJob> {
  const response = await apiClient.post<SceneLotJob>(`${BASE}/${encodeURIComponent(jobId)}/abandon`)
  return response.data
}
