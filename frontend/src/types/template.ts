/**
 * Types TypeScript pour les templates custom de génération (alignés sur api/schemas/template.py).
 */

import type { ContextSelection } from './api'
import type { ContextDroppingRules } from './graph'

export interface TemplateMetadata {
  created: string
  modified: string
}

/**
 * Configuration gardée par un template, à la forme historique : les réglages LLM
 * des anciens templates sont conservés, sans être lus par la scène.
 */
export interface TemplateConfiguration {
  characters: string[]
  locations: string[]
  region: string
  subLocation?: string | null
  sceneType: string
  instructions: string
  fieldConfigs?: Record<string, string[]> | null
  contextSelections?: ContextSelection
  selectedRegion?: string | null
  selectedSubLocations?: string[] | null
  topP?: number | null
  reasoningEffort?: string | null
  maxCompletionTokens?: number | null
  maxChoices?: number | null
  llmModel?: string | null
  llmProvider?: string | null
  temperature?: number | null
  /** Règles d'abandon de contexte propres au template ; absentes : celles du serveur. */
  contextDroppingRules?: ContextDroppingRules | null
}

export interface TemplateValidationResult {
  valid: boolean
  warnings: string[]
  obsoleteRefs: string[]
  /** Ancien libellé → nom canonique du GDD (alias ou nom approché). */
  resolvedRefs?: Record<string, string>
}

export type TemplateHistoryAction = 'created' | 'updated' | 'restored'

export interface TemplateHistoryEntry {
  at: string
  action: TemplateHistoryAction
}

export interface Template {
  id: string
  name: string
  description: string
  category: string
  icon: string
  metadata: TemplateMetadata
  configuration: TemplateConfiguration
  history?: TemplateHistoryEntry[]
  ownerId?: string | null
  /** Statut persisté : partagé avec l'équipe (défaut) ou brouillon privé. */
  visibility?: 'shared' | 'private'
  relation?: 'owned' | 'team' | 'legacy' | null
  ownerUsername?: string | null
  sharedByUsername?: string | null
}

export interface TemplateCreate {
  name: string
  description?: string
  category?: string
  icon?: string
  configuration: TemplateConfiguration
  visibility?: 'shared' | 'private'
}

/** Réponse POST 201 / PUT 200 : template persisté + warnings GDD. */
export interface TemplateWriteResponse extends Template {
  warnings: string[]
}

export interface TemplateUpdate {
  name?: string
  description?: string
  category?: string
  icon?: string
  configuration?: TemplateConfiguration
  visibility?: 'shared' | 'private'
}

export interface TemplateVersionSummary {
  id: string
  at: string
  name: string
  instructionsPreview: string
}

/** Fiche Alteir lecture seule (catalogue pré-built). */
export interface PrebuiltTemplate {
  id: string
  name: string
  description: string
  category: string
  icon: string
  gddSystem: string
  sceneTypeHint: string
  objectif: string
  casUsage: string
  examples: string[]
  addedAt: string
  configuration: TemplateConfiguration
}

export type ABTestThumb = 'up' | 'down' | null

export interface ABTestCriterionScore {
  criterionId: string
  label: string
  score: number
}

export interface ABTestGeneration {
  id: string
  templateId: string
  templateName: string
  index: number
  overallScore: number | null
  criteria: ABTestCriterionScore[]
  costEur: number
  durationMs: number
  thumb: ABTestThumb
  error: string | null
  document?: unknown | null
}

export interface ABTestSideTotals {
  meanOverall: number | null
  scoredCount: number
  totalCostEur: number
  totalDurationMs: number
  thumbsUp: number
  thumbsDown: number
}

/** `interrupted` : coupé par un arrêt du serveur, plus rien ne le poursuit. */
export type ABTestStatus = 'queued' | 'running' | 'completed' | 'failed' | 'interrupted'

export interface ABTestResult {
  testId: string
  status: ABTestStatus
  current: number
  total: number
  createdAt: string
  templateAId: string
  templateBId: string
  templateAName: string
  templateBName: string
  generationsPerTemplate: number
  maxDepth: number
  parentTestId: string | null
  winnerTemplateId: string | null
  scoreVarianceNote: string
  generations: ABTestGeneration[]
  totals: {
    templateA: ABTestSideTotals
    templateB: ABTestSideTotals
  }
  error: string | null
}

export interface ABTestHistoryItem {
  testId: string
  status: ABTestStatus
  createdAt: string
  templateAId: string
  templateBId: string
  templateAName: string
  templateBName: string
  winnerTemplateId: string | null
  parentTestId: string | null
  meanScoreA: number | null
  meanScoreB: number | null
}

export type ABTestWinnerMode = 'score' | 'score_thumbs' | 'score_cost'

export interface ABTestCreateRequest {
  templateAId: string
  templateBId: string
  generationsPerTemplate: number
  maxDepth?: number
  winnerMode?: ABTestWinnerMode
}

export interface ABTestCreateResponse {
  testId: string
  status: string
  current: number
  total: number
}

export type TemplateSuggestionSource = 'custom' | 'prebuilt'

export interface TemplateSuggestionRequest {
  instructions: string
  sceneType: string
  characters: string[]
  locations: string[]
}

export interface TemplateSuggestion {
  source: TemplateSuggestionSource
  id: string
  name: string
  description: string
  category: string
  icon: string
  score: number
  reasons: string[]
  configuration: TemplateConfiguration
  relation?: 'owned' | 'team' | 'legacy' | null
  sceneTypeHint?: string | null
  gddSystem?: string | null
  objectif?: string | null
  casUsage?: string | null
  examples?: string[] | null
  addedAt?: string | null
}
