/**
 * Client API pour les endpoints de suivi d'utilisation LLM.
 */
import { API_TIMEOUTS } from '../constants'
import apiClient from './client'

/** Issue d'un appel ; `interrupted` : arrêt demandé par l'auteur, tout autre arrêt est un échec. */
export type UsageOutcome = 'success' | 'failure' | 'interrupted'

export type UsageSort = 'date_desc' | 'date_asc' | 'duration_desc' | 'duration_asc'

/**
 * Réplique écrite par un appel. `present` : identifiants et titres ; `forbidden` : scène non partagée,
 * titres seuls (`node_title` nul si la réplique n'en a pas) ; `missing` : réplique ou scène supprimée,
 * option non gardée.
 */
export interface UsageReply {
  state: 'present' | 'missing' | 'forbidden'
  dialogue_id: string | null
  node_id: string | null
  scene_title: string | null
  node_title: string | null
}

export interface LLMUsageRecord {
  request_id: string
  timestamp: string
  model_name: string
  prompt_tokens: number
  completion_tokens: number
  total_tokens: number
  estimated_cost: number
  duration_ms: number
  success: boolean
  endpoint: string
  k_variants: number
  error_message?: string | null
  /** Type d'action, `null` s'il est inconnu ; `action_label` est le libellé affiché. */
  action: string | null
  action_label: string
  account_label: string
  outcome: UsageOutcome
  /** `null` : l'appel n'a écrit aucune réplique. */
  reply: UsageReply | null
}

export interface NodeCostEntry {
  node_id?: string | null
  timestamp: string
  model_name: string
  prompt_tokens: number
  completion_tokens: number
  cost_eur: number
  success: boolean
  deleted: boolean
  /** Faux pour un appel rattaché au nœud qui ne l’a pas écrit (réécriture, relecture, option non gardée). */
  node_generation?: boolean
  /** Provider initial en échec si fallback (Story 1.16). */
  fallback_from?: string | null
  /** Raison de l’échec du provider initial (Story 1.16). */
  fallback_reason?: string | null
}

export interface DialogueCostResponse {
  dialogue_id: string
  total_cost_eur: number
  node_count: number
  avg_cost_per_node_eur: number
  breakdown: NodeCostEntry[]
}

export interface DialogueCostSummaryEntry {
  dialogue_id: string
  total_cost_eur: number
  node_count: number
  avg_cost_per_node_eur: number
}

export interface AllDialoguesCostResponse {
  dialogues: DialogueCostSummaryEntry[]
  total_dialogues: number
}

export interface LLMUsageHistoryResponse {
  records: LLMUsageRecord[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

/** Durées des appels réussis d'un type d'action ou d'un modèle. */
export interface UsageDurationGroup {
  key: string | null
  label: string
  /** Échecs et interruptions compris. */
  calls_count: number
  median_duration_ms: number | null
  /** `null` sous 20 appels réussis. */
  p95_duration_ms: number | null
}

/** Chiffres des appels d'un jour ou d'une période. */
export interface UsagePeriodFigures {
  calls_count: number
  success_count: number
  /** Hors arrêts de l'auteur. */
  error_count: number
  interrupted_count: number
  median_duration_ms: number | null
  total_cost: number
}

/** Appels partis un même jour de l'auteur (`date` : AAAA-MM-JJ). */
export interface UsageDay extends UsagePeriodFigures {
  date: string
  cost_by_model: { model: string; cost: number }[]
}

/** Même nombre de jours, juste avant, avec les mêmes filtres. */
export interface UsagePreviousPeriod extends UsagePeriodFigures {
  start_date: string
  end_date: string
  p95_duration_ms: number | null
}

export interface LLMUsageStatistics {
  total_tokens: number
  total_prompt_tokens: number
  total_completion_tokens: number
  total_cost: number
  calls_count: number
  success_count: number
  /** Hors arrêts de l'auteur. */
  error_count: number
  interrupted_count: number
  success_rate: number
  median_duration_ms: number | null
  p95_duration_ms: number | null
  by_action: UsageDurationGroup[]
  by_model: UsageDurationGroup[]
  /** Modèles et comptes de la période, quel que soit le filtre. */
  models: string[]
  accounts: { value: string; label: string }[]
  /** Jours qui ont un appel seulement, du plus ancien au plus récent. */
  days: UsageDay[]
  /** `null` : période vide, ou trop ancienne pour qu'un calendrier la précède. */
  previous: UsagePreviousPeriod | null
  start_date?: string | null
  end_date?: string | null
  model_name?: string | null
}

/** Entrée de log de génération (Story 1.15). */
export interface GenerationLogEntry {
  request_id: string
  timestamp: string
  node_id?: string | null
  model_name: string
  prompt_tokens: number
  completion_tokens: number
  total_tokens: number
  estimated_cost: number
  cost_eur: number
  duration_ms: number
  success: boolean
  error_message?: string | null
  prompt?: string | null
  response?: string | null
  fallback_from?: string | null
  fallback_reason?: string | null
  template_id?: string | null
  template_name?: string | null
}

/** Réponse GET /dialogue/{id}/generation-logs (Story 1.15). */
export interface GenerationLogsResponse {
  entries: GenerationLogEntry[]
  total_count: number
  total_cost_eur: number
}

export interface GetGenerationLogsParams {
  start_date?: string | null
  end_date?: string | null
  model_name?: string | null
}

/** Filtres de l'écran Usage et coûts ; une chaîne vide ne filtre pas. */
export interface UsageFilters {
  startDate: string
  endDate: string
  model: string
  account: string
}

/** Les trois lectures comptent leurs jours à l'heure du poste, comme les dates affichées. */
function usageParams(filters: UsageFilters): URLSearchParams {
  const params = new URLSearchParams({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' })
  if (filters.startDate) params.append('start_date', filters.startDate)
  if (filters.endDate) params.append('end_date', filters.endDate)
  if (filters.model) params.append('model', filters.model)
  if (filters.account) params.append('account', filters.account)
  return params
}

/** Une page des appels de la période, triés avant d'être paginés. */
export async function getUsageHistory(
  filters: UsageFilters,
  { sort, page, pageSize }: { sort: UsageSort; page: number; pageSize: number },
): Promise<LLMUsageHistoryResponse> {
  const params = usageParams(filters)
  params.append('sort', sort)
  params.append('page', page.toString())
  params.append('page_size', pageSize.toString())
  const response = await apiClient.get(`/api/v1/llm-usage/history?${params.toString()}`)
  return response.data
}

/**
 * Récupère le breakdown des coûts LLM pour un dialogue spécifique.
 */
export async function getDialogueCosts(dialogueId: string): Promise<DialogueCostResponse> {
  const response = await apiClient.get(`/api/v1/llm-usage/dialogue/${encodeURIComponent(dialogueId)}/costs`)
  return response.data
}

/**
 * Récupère tous les dialogues avec leurs coûts agrégés, triés par coût décroissant (AC#3).
 */
export async function getAllDialoguesCosts(): Promise<AllDialoguesCostResponse> {
  const response = await apiClient.get('/api/v1/llm-usage/dialogues/costs')
  return response.data
}

/**
 * Marque un nœud comme supprimé dans l'historique des coûts (AC#5).
 *
 * Le `dialogueId` borne la marque à ce dialogue : les identifiants de nœud
 * (`NODE_START`…) se répètent d'un dialogue à l'autre. Rend les appels marqués.
 */
export async function markNodeDeleted(nodeId: string, dialogueId: string): Promise<string[]> {
  const response = await apiClient.post<{ call_ids?: string[] }>(
    `/api/v1/llm-usage/nodes/${encodeURIComponent(nodeId)}/mark-deleted`,
    null,
    { params: { dialogue_id: dialogueId } },
  )
  return response.data?.call_ids ?? []
}

/** Rejet annulé : les appels rendus par `markNodeDeleted` redeviennent actifs. */
export async function restoreNodeCalls(nodeId: string, dialogueId: string, callIds: string[]): Promise<void> {
  await apiClient.post(
    `/api/v1/llm-usage/nodes/${encodeURIComponent(nodeId)}/restore-calls`,
    { call_ids: callIds },
    { params: { dialogue_id: dialogueId } },
  )
}

/** Chiffres et durées des appels que liste `getUsageHistory` avec les mêmes filtres. */
export async function getUsageStatistics(filters: UsageFilters): Promise<LLMUsageStatistics> {
  const response = await apiClient.get(`/api/v1/llm-usage/statistics?${usageParams(filters).toString()}`)
  return response.data
}

/** Fichier CSV des appels que comptent `getUsageStatistics` et `getUsageHistory` avec les mêmes filtres. */
export async function exportUsage(filters: UsageFilters): Promise<Blob> {
  const response = await apiClient.get<Blob>(`/api/v1/llm-usage/export?${usageParams(filters).toString()}`, {
    responseType: 'blob',
    timeout: API_TIMEOUTS.USAGE_EXPORT,
  })
  return response.data
}

/**
 * Récupère les logs de génération pour un dialogue (Story 1.15).
 * Filtres optionnels : start_date, end_date, model_name (provider).
 */
export async function getGenerationLogs(
  dialogueId: string,
  params?: GetGenerationLogsParams
): Promise<GenerationLogsResponse> {
  const search = new URLSearchParams()
  if (params?.start_date) search.append('start_date', params.start_date)
  if (params?.end_date) search.append('end_date', params.end_date)
  if (params?.model_name) search.append('model_name', params.model_name)
  const qs = search.toString()
  const url = `/api/v1/llm-usage/dialogue/${encodeURIComponent(dialogueId)}/generation-logs${qs ? `?${qs}` : ''}`
  const response = await apiClient.get(url)
  return response.data
}

/** Rapport de pertinence contexte GDD pour un nœud (Story 3.6). */
export interface ContextRelevanceReport {
  /** False si aucune analyse persistée pour ce nœud (réponse 200, pas de 404). */
  record_present?: boolean
  dialogue_id: string
  node_id: string
  request_id?: string | null
  score_percent: number
  breakdown_by_type: Record<string, number>
  reflected_types: string[]
  weak_types: string[]
  low_context_warning: boolean
  low_threshold_percent: number
  method: string
  computation_ms: number
  computed_at: string
  suggestions_hints: string[]
}

export interface ContextRelevanceHistoryEntry {
  request_id: string
  node_id?: string | null
  timestamp: string
  score_percent: number
  low_context_warning: boolean
  breakdown_by_type: Record<string, number>
}

export interface ContextRelevanceHistoryResponse {
  dialogue_id: string
  entries: ContextRelevanceHistoryEntry[]
  total_count: number
}

export async function getNodeContextRelevance(
  dialogueId: string,
  nodeId: string
): Promise<ContextRelevanceReport> {
  const url = `/api/v1/llm-usage/dialogue/${encodeURIComponent(dialogueId)}/nodes/${encodeURIComponent(nodeId)}/context-relevance`
  const response = await apiClient.get(url)
  return response.data
}

/** Section GDD analysée pour un nœud (Story 3.7). */
export interface ContextSectionUsageItem {
  section_key: string
  section_title: string
  excerpt: string
  overlap_percent: number
  status: string
}

export interface ContextSectionUsageEntityGroup {
  entity_type: string
  entity_label: string
  sections: ContextSectionUsageItem[]
}

export interface ContextSectionUsageFlatItem {
  entity_type: string
  entity_label: string
  section_key: string
  section_title: string
  excerpt: string
  overlap_percent: number
  status: string
}

export interface ContextSectionUsageReport {
  /** False si aucune analyse persistée pour ce nœud (réponse 200). */
  record_present?: boolean
  dialogue_id: string
  node_id: string
  request_id?: string | null
  method: string
  computation_ms: number
  computed_at: string
  reflected_threshold_percent: number
  entity_groups: ContextSectionUsageEntityGroup[]
  weak_sections: ContextSectionUsageFlatItem[]
  reflected_sections: ContextSectionUsageFlatItem[]
  weak_section_count: number
  reflected_section_count: number
  generated_plain_preview: string
  parser_note?: string | null
}

export async function getNodeContextSectionUsage(
  dialogueId: string,
  nodeId: string
): Promise<ContextSectionUsageReport> {
  const url = `/api/v1/llm-usage/dialogue/${encodeURIComponent(dialogueId)}/nodes/${encodeURIComponent(nodeId)}/context-usage`
  const response = await apiClient.get(url)
  return response.data
}

export async function getContextRelevanceHistory(
  dialogueId: string
): Promise<ContextRelevanceHistoryResponse> {
  const url = `/api/v1/llm-usage/dialogue/${encodeURIComponent(dialogueId)}/context-relevance-history`
  const response = await apiClient.get(url)
  return response.data
}


/** Option gardée parmi les options d'une réplique générée (story 20.11 lot C). */
export interface OptionKeptRequest {
  dialogue_id: string
  node_id: string
  /** Rang de l'option gardée, à partir de 1. */
  option_rank: number
  option_count: number
}

export interface OptionKeptResponse {
  call_id: string
  option_rank: number
  option_count: number
}

/** Inscrit au suivi d'usage le rang de l'option gardée (propriétaire de l'appel seulement). */
export async function postOptionKept(callId: string, body: OptionKeptRequest): Promise<OptionKeptResponse> {
  const response = await apiClient.post<OptionKeptResponse>(
    `/api/v1/llm-usage/calls/${encodeURIComponent(callId)}/option-kept`,
    body,
  )
  return response.data
}
