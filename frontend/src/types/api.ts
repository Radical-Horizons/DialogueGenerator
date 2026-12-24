/**
 * Types TypeScript pour l'API.
 */

import type { ChoiceEffect } from './choiceEffects'
import type { GddSearchSelection } from './sceneSearch'
import type { VisibilityConditionsBlock } from './visibilityConditions'

// WARNING: Types distincts pour éviter les faux amis
// RawPrompt = Le prompt brut réellement utilisé pour la génération
// Ces deux prompts peuvent différer et NE DOIVENT JAMAIS être confondus dans l'UI.

/**
 * Type pour le prompt brut réellement utilisé pour la génération.
 * Ce prompt provient de raw_prompt dans EstimateTokensResponse ou GenerateUnityDialogueResponse.
 * C'est le SEUL prompt qui doit être affiché comme "PROMPT BRUT" dans l'UI.
 */
export type RawPrompt = string

// Flags in-game
export interface InGameFlag {
  id: string
  value: boolean | number | string
  category?: string
  timestamp?: string
}

// Auth
export interface LoginRequest {
  username: string
  password: string
}

export interface TokenResponse {
  access_token: string
  token_type: string
  expires_in: number
}

export interface UserResponse {
  id: string
  username: string
  email?: string
  role: 'admin' | 'writer' | 'guest'
  is_active: boolean
  created_at?: string
  updated_at?: string
}

export interface UserCreateRequest {
  username: string
  email: string
  password: string
}

export interface UserUpdateRequest {
  role?: 'admin' | 'writer'
  is_active?: boolean
}

export interface AuditLogEntry {
  id: string
  created_at: string
  actor_user_id?: string | null
  actor_username: string
  action: string
  target_type: string
  target_id: string
  metadata: Record<string, unknown>
}

export interface AuditLogListResponse {
  items: AuditLogEntry[]
  total: number
  page: number
  page_size: number
}

export interface AuditLogListParams {
  page?: number
  page_size?: number
  user_id?: string
  username?: string
  action?: string
  start_date?: string
  end_date?: string
}

// Dialogue
export type ElementMode = 'full' | 'excerpt'

export interface ContextSelection {
  // Listes séparées par mode pour chaque type d'élément
  characters_full: string[]
  characters_excerpt: string[]
  locations_full: string[]
  locations_excerpt: string[]
  items_full: string[]
  items_excerpt: string[]
  species_full: string[]
  species_excerpt: string[]
  communities_full: string[]
  communities_excerpt: string[]
  dialogues_examples: string[]
  narrative_structures: string[]
  chapters: string[]
  scenes: string[]
  scene_protagonists?: Record<string, unknown>
  scene_location?: Record<string, unknown>
  generation_settings?: Record<string, unknown>
  /** Fiches de la recherche et fiches gardées ; clé absente sans l'une ni l'autre, jamais `null`. */
  gdd_search?: GddSearchSelection
}

/**
 * Base pour les requêtes de construction de prompt.
 */
export interface BasePromptRequest {
  user_instructions: string
  context_selections: ContextSelection
  npc_speaker_id?: string
  player_character_id?: string
  max_context_tokens: number
  system_prompt_override?: string
  author_profile?: string
  game_rules?: string
  max_choices?: number | null
  choices_mode: 'free' | 'capped'
  narrative_tags?: string[]
  vocabulary_config?: Record<string, string>
  include_narrative_guides?: boolean
  previous_dialogue_preview?: string
  in_game_flags?: InGameFlag[]
  /** Aligné backend ``BasePromptRequest.llm_model_identifier`` (estimate / preview). */
  llm_model_identifier?: string
  /** Plafond utilisé aussi pour estimer le coût avant génération. */
  max_completion_tokens?: number | null
}

export interface EstimateTokensRequest extends BasePromptRequest {
  field_configs?: Record<string, string[]>
  organization_mode?: string
}

/** Règles MVP optimisation contexte (FR21) — alignées Pydantic `ContextOptimizationRules`. */
export interface ContextOptimizationRules {
  pinned_entity_keys?: string[]
  strategy?: 'conservative' | 'aggressive'
  pre_generation_proxy_warning_threshold_percent?: number
}

export interface OptimizeContextRequest extends EstimateTokensRequest {
  optimization_rules?: ContextOptimizationRules
}

export interface OptimizeContextChange {
  entity_type: string
  entity_name: string
  from_mode: 'full' | 'excerpt'
  to_mode: 'full' | 'excerpt'
}

export interface OptimizeContextEffectReport {
  changes_by_entity_type: Record<string, number>
  pinned_entity_keys: string[]
  tokens_before_by_entity_type: Record<string, number>
  tokens_after_by_entity_type: Record<string, number>
}

/** Réponse POST /context/optimize — proxy pré-génération distinct du scoring post-génération (3.6). */
export interface OptimizeContextResponse {
  proposed_context_selections: ContextSelection
  selection_tokens_before: number
  selection_tokens_after: number
  tokens_saved: number
  changes: OptimizeContextChange[]
  effect_report: OptimizeContextEffectReport
  pre_generation_context_fidelity_proxy_percent: number
  warnings: string[]
  no_op: boolean
  /** Aligné AC#2 : false si le backend n’a pas pu ramener la sélection sous le plafond. */
  budget_respected: boolean
}

export interface ContextTokenBreakdownRow {
  entity_type: string
  mode: string
  token_count: number
}

/** Réponse POST /context/estimate-tokens — voir schéma Pydantic pour la sémantique exacte. */
export interface EstimateTokensResponse {
  /** Contexte GDD tel qu’avec troncature `max_context_tokens` de la requête (budget). */
  context_tokens: number
  /** Sélection complète mesurée avec plafond technique élevé (sans ce budget comme limite). */
  selection_tokens: number
  context_token_breakdown: ContextTokenBreakdownRow[]
  context_breakdown_note: string
  token_count: number
  /** Alias rétrocompatible OpenAPI (souvent égal à token_count). */
  total_estimated_tokens?: number | null
  raw_prompt: RawPrompt
  prompt_hash: string
  structured_prompt?: import('./prompt').PromptStructure | null
  completion_tokens?: number
  estimated_cost_eur?: number | null
}

export interface PrecomputedEntityRef {
  entity_type: 'characters' | 'locations' | 'items' | 'species' | 'communities'
  name: string
  mode?: ElementMode
}

export interface PrecomputedEntityTokensRequest {
  entities: PrecomputedEntityRef[]
  organization_mode?: string
  field_configs?: Record<string, string[]>
  include_prompt_overhead?: boolean
  user_instructions?: string
  include_narrative_guides?: boolean
  system_prompt_override?: string | null
  game_rules?: string | null
  author_profile?: string | null
  vocabulary_config?: Record<string, string> | null
}

export interface PrecomputedEntityTokenRow {
  entity_type: string
  name: string
  mode: string
  token_count: number
  cache_hit: boolean
  context_item?: Record<string, unknown> | null
}

export interface PrecomputedEntityTokensResponse {
  entities: PrecomputedEntityTokenRow[]
  selection_tokens_sum: number
  prompt_overhead_tokens?: number
  prompt_overhead_sections?: import('./prompt').PromptSection[]
}

export interface PreviewPromptRequest extends BasePromptRequest {
  field_configs?: Record<string, string[]>
  organization_mode?: string
}

export interface PreviewPromptResponse {
  raw_prompt: RawPrompt
  prompt_hash: string
  structured_prompt?: import('./prompt').PromptStructure | null
}

// Context
export interface CharacterResponse {

  name: string
  data: Record<string, unknown>
}

export interface CharacterListResponse {
  characters: CharacterResponse[]
  total: number
  page?: number
  page_size?: number
  total_pages?: number
}

export interface LocationResponse {
  name: string
  data: Record<string, unknown>
}

export interface LocationListResponse {
  locations: LocationResponse[]
  total: number
  page?: number
  page_size?: number
  total_pages?: number
}

export interface ItemResponse {
  name: string
  data: Record<string, unknown>
}

export interface ItemListResponse {
  items: ItemResponse[]
  total: number
  page?: number
  page_size?: number
  total_pages?: number
}

export interface SpeciesResponse {
  name: string
  data: Record<string, unknown>
}

export interface SpeciesListResponse {
  species: SpeciesResponse[]
  total: number
  page?: number
  page_size?: number
  total_pages?: number
}

export interface CommunityResponse {
  name: string
  data: Record<string, unknown>
}

export interface CommunityListResponse {
  communities: CommunityResponse[]
  total: number
  page?: number
  page_size?: number
  total_pages?: number
}

export interface NarrativeContextResponse {
  name: string
  category: 'narrative_structures' | 'chapters' | 'scenes'
  label: string
  data: Record<string, unknown>
}

export interface NarrativeContextListResponse {
  items: NarrativeContextResponse[]
  total: number
}

export interface RegionListResponse {
  regions: string[]
  total: number
}

export interface SubLocationListResponse {
  sub_locations: string[]
  total: number
  region_name: string
}

export interface LinkedElementsRequest {
  character_a?: string
  character_b?: string
  scene_region?: string
  sub_location?: string
}

export interface LinkedElementsResponse {
  linked_elements: string[]
  total: number
}

export type SuggestionEntityType = 'character' | 'location' | 'item' | 'species' | 'community'

export interface SuggestionItem {
  type: SuggestionEntityType
  name: string
}

export interface SuggestionsRequest {
  trigger_type: string
  trigger_name: string
  already_selected?: ContextSelection | null
  dialogue_type?: string | null
}

export interface SuggestionsResponse {
  suggestions: SuggestionItem[]
}

// Context Rules (Story 3.4)
export type EntityTypeStr = 'character' | 'location' | 'item' | 'species' | 'community'

export interface RuleCondition {
  entityType: EntityTypeStr
  entityName?: string | null
}

export interface ContextRule {
  id: string
  name: string
  enabled: boolean
  priority: number
  conditionOperator: 'AND' | 'OR'
  conditions: RuleCondition[]
  suggestedTypes: EntityTypeStr[]
  dialogueType?: string | null
  createdAt: string
  updatedAt: string
}

export interface CreateRuleRequest {
  name: string
  enabled?: boolean
  priority?: number | null
  conditionOperator?: 'AND' | 'OR'
  conditions: RuleCondition[]
  suggestedTypes: EntityTypeStr[]
  dialogueType?: string | null
}

export interface UpdateRuleRequest {
  name?: string | null
  enabled?: boolean | null
  priority?: number | null
  conditionOperator?: 'AND' | 'OR' | null
  conditions?: RuleCondition[] | null
  suggestedTypes?: EntityTypeStr[] | null
  dialogueType?: string | null
}

export interface RulesListResponse {
  rules: ContextRule[]
  total: number
}

export interface DialogueTypeRulesResponse {
  dialogueType: string
  source: 'specific' | 'fallback_global'
  rules: ContextRule[]
}

// Config
export interface LLMModelResponse {
  model_identifier: string
  display_name: string
  client_type: string
  max_tokens: number
}

export interface LLMModelsListResponse {
  models: LLMModelResponse[]
  total: number
}

export interface UnityDialoguesPathResponse {
  path: string
}

// InteractionContextPathResponse supprimé - système obsolète

// Unity Dialogue
/**
 * Effort de raisonnement (GPT-5.6 / GPT-6.x) — miroir du Literal backend défini dans
 * `api/schemas/dialogue.py`. Inclut `max`.
 */
export type ReasoningEffort = 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max'

export interface GenerateUnityDialogueRequest extends BasePromptRequest {
  llm_model_identifier: string
  max_completion_tokens?: number | null
  reasoning_effort?: ReasoningEffort | null
  top_p?: number | null
  field_configs?: Record<string, string[]>
  organization_mode?: string
  /** Aligné Pydantic ``reasoning_summary`` (ex. ``"auto"``). */
  reasoning_summary?: 'auto' | null
  /** Dialogue auquel rattacher le nœud créé (coût par nœud, conversations IA). */
  dialogue_id?: string | null
}

export interface ReasoningTrace {
  effort?: string
  summary?: string
  items?: Array<Record<string, unknown> | string>
  items_count?: number
}

export interface GenerateUnityDialogueResponse {
  json_content: string
  title?: string
  reasoning_trace?: ReasoningTrace | null
  raw_prompt: RawPrompt
  prompt_hash: string
  estimated_tokens: number
  warning?: string
  structured_prompt?: import('./prompt').PromptStructure | null
}

/** GET /api/v1/dialogues/generate/jobs/{job_id} — aligné sur ``GenerationJobStatus`` OpenAPI. */
export interface GenerationJobStatus {
  job_id: string
  status: 'queued' | 'running' | 'completed' | 'error' | 'cancelled'
  result: Record<string, unknown> | null
  error: string | null
  created_at: string
  updated_at: string
}

export interface ExportUnityDialogueRequest {
  json_content: string
  title: string
  filename?: string
}

export interface ExportUnityDialogueResponse {
  filename: string
  success: boolean
  /** @deprecated Non renvoyé par l'API — utiliser filename */
  file_path?: string | null
}

export interface BatchExportFailedItem {
  id: string
  errors: string[]
}

export interface BatchExportRequest {
  document_ids: string[]
  skip_validation?: boolean
}

export interface BatchExportResponse {
  exported: string[]
  failed: BatchExportFailedItem[]
  cancelled?: boolean
  success: boolean
}

export interface BatchExportPreviewRequest {
  document_ids: string[]
}

export interface BatchExportPreviewItem {
  document_id: string
  filename: string
  size_bytes: number
  node_count: number
  json_preview: string
  json_preview_truncated: boolean
}

export interface BatchExportPreviewResponse {
  items: BatchExportPreviewItem[]
  total_size_bytes: number
  dialogue_count: number
}

// Unity Dialogues Library
export interface DialogueMetadataResponse {
  document_id: string
  name: string
  owner_id?: string | null
  owner_username?: string | null
  last_modified_by?: string | null
  last_modified_by_username?: string | null
  created_at: string
  updated_at: string
  node_count: number
  /** `null` pour un invité. */
  total_cost_eur: number | null
  cost_per_node_eur: number | null
}

export interface UnityDialogueMetadata {
  filename: string
  file_path: string
  size_bytes: number
  modified_time: string
  /** Date de création (ISO) : index SQLite si indexé, sinon repli fichier. */
  created_at?: string
  title?: string
  /** Personnages (`speaker`) uniques du dialogue, pour la recherche (FR81). */
  speakers?: string[]
  /** Texte cherchable minuscule (répliques concaténées, borné) pour FR81. */
  search_text?: string
  /** Identifiant propriétaire (index SQLite) — filtre auteur FR82. */
  owner_id?: string
  /** Username du propriétaire résolu, si indexé. */
  owner_username?: string
  /** Coût LLM agrégé en euros ; absent si aucun usage connu. */
  total_cost_eur?: number | null
  /** Identifiant du dernier éditeur indexé. */
  last_modified_by?: string
  /** Username du dernier éditeur indexé. */
  last_modified_by_username?: string
  share_count?: number
  /** Présent côté UI / listes enrichies ; optionnel selon l’endpoint. */
  node_count?: number
  edge_count?: number
  /** Répliques écrites (nœuds dont `line` n'est pas vide) — « N RÉPLIQUES » du classeur. */
  reply_count?: number | null
  /** Réplique d'ouverture, 280 caractères au plus (Accueil, story 20.26). */
  excerpt?: string | null
  /** Nœuds `status: 'pending'` — « À VALIDER ». */
  pending_count?: number | null
  /** Suites à écrire, miroir de `scriptCounters().openSlots`. */
  open_slot_count?: number | null
  /** Réponses au texte vide, miroir de `scriptCounters().emptyResponses`. */
  empty_choice_count?: number | null
  /** Distribution lue dans la fiche de scène (PNJ puis PJ) ; `null` sans fiche. */
  cast?: SceneCastMember[] | null
  /** Locuteurs (et noms libres de la fiche) reconnus dans les fiches Personnages : nom tel qu'écrit → id. */
  speaker_entries?: Record<string, string> | null
  /** Lieu de la fiche de scène ; `null` sans fiche ni lieu (story 20.20). */
  place_name?: string | null
  /** Teinte choisie pour le lieu, telle qu'écrite : à valider par `placeTint` (inconnue ⇒ teinte du nom). */
  place_tint?: string | null
  /** Fiche GDD du lieu : illustration de la couverture à l'accueil (story 20.20 lot C). */
  place_entry_id?: string | null
  /** Fiche GDD Scène liée (Contexte › Scènes) : illustration propre de la scène (lot C). */
  scene_entry_id?: string | null
  capabilities?: {
    can_read: boolean
    can_edit: boolean
    can_delete: boolean
    is_owner: boolean
  }
}

export interface SceneCastMember {
  name: string
  role: 'npc' | 'pc'
  /** `notion_page_id` de la fiche GDD (portrait de l'accueil, story 20.20 lot B) ; `null` pour un nom libre. */
  entry_id?: string | null
}

export interface UnityDialogueListResponse {
  dialogues: UnityDialogueMetadata[]
  total: number
  /** Numéro de page courante (1-indexé) si la pagination serveur est active. */
  page?: number | null
  /** Taille de page appliquée si la pagination serveur est active. */
  page_size?: number | null
  /** Nombre total de pages si la pagination serveur est active. */
  total_pages?: number | null
}

export interface UnityDialogueReadResponse {
  filename: string
  json_content: string
  title?: string
  size_bytes: number
  modified_time: string
  capabilities?: UnityDialogueMetadata['capabilities']
}

export interface UnityDialoguePreviewRequest {
  json_content: string
}

export interface UnityDialoguePreviewResponse {
  preview_text: string
  node_count: number
}

// Unity Dialogue Node Types (for editor)
export interface UnityDialogueChoice {
  text: string
  targetNode: string
  traitRequirements?: Array<{
    trait: string
    minValue: number
  }>
  allowInfluenceForcing?: boolean
  influenceThreshold?: number
  influenceDelta?: number
  respectDelta?: number
  test?: string
  testCriticalFailureNode?: string
  testFailureNode?: string
  testSuccessNode?: string
  testCriticalSuccessNode?: string
  condition?: string
  visibilityConditions?: VisibilityConditionsBlock
  choiceEffects?: ChoiceEffect[]
  [key: string]: unknown
}

export interface UnityDialogueNode {
  id: string
  speaker?: string
  line?: string
  nextNode?: string
  visibilityConditions?: VisibilityConditionsBlock
  choices?: UnityDialogueChoice[]
  test?: string
  successNode?: string
  failureNode?: string
  isLongRest?: boolean
  startState?: number
  cutsceneMode?: boolean
  cutsceneImageId?: string
  cutsceneId?: string
  exitCutsceneMode?: boolean
  consequences?: {
    flag: string
    description?: string
  }
  [key: string]: unknown
}

// FR42 — types juge qualité (canoniques dans graph.ts).
export type {
  DialogueQualityCriterionDetail,
  DialogueQualityCriterionId,
  EvaluateDialogueQualityRequest,
  EvaluateDialogueQualityResponse,
} from './graph'
