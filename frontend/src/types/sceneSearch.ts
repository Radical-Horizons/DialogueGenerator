/**
 * Recherche dans le GDD d'une scène (story 15.4) : contrat de `POST /context/select-context` et
 * ce que la fiche de scène en garde.
 */
import type { SceneRef } from '../utils/sceneSheet'

export type SelectionReason =
  | 'hint_explicit'
  | 'mentioned_explicitly'
  | 'related_to_selection'
  | 'deduction'
  | 'system_rule'

export interface SectionFilters {
  include?: string[]
  exclude?: string[]
  reason?: string | null
  /** Passages envoyés d'une section, par chemin ; section absente : envoyée entière. */
  passages?: Record<string, string[]>
}

/** Section envoyée d'une fiche ; `added` : hors de l'extrait habituel. */
export interface SelectedSection {
  path: string
  title: string
  added: boolean
}

/** Fiche jointe à une génération (`context_selections.gdd_search`). */
export interface SentSelectedElement {
  id: string
  /** Nom de la fiche ; un homonyme est rangé sous son id. */
  name?: string | null
  mode: 'full' | 'excerpt'
  section_filters: SectionFilters | null
  justification: { reason: SelectionReason; proof?: string | null }
}

export interface SelectedElement extends SentSelectedElement {
  /** Pour l'affichage ; vide = toute la fiche. */
  sections: SelectedSection[]
  /** La recherche a pris quelque chose dans la fiche (PASSAGES ou SECTIONS), sinon champs habituels du mode. */
  sections_chosen: boolean
}

/** Fiche rangée dans la fiche de scène. */
export interface ChosenElement extends SelectedElement {
  /** Raison en français, figée quand l'auteur garde ou écarte la fiche (story 15.5). */
  reasonLabel?: string
}

/** Type de fiche → nom (ou id pour un homonyme) → fiche. */
export type ElementsByType<T> = Record<string, Record<string, T>>

export interface GddSearchSelection {
  selected_elements: ElementsByType<SentSelectedElement>
  /** Fiches envoyées en entier, par id ; l'emportent sur le mode et les sections. */
  full_ids?: string[]
  /** Faux : fiches gardées seules, sans recherche. Absent : une recherche. */
  searched?: boolean
}

export type SearchFallbackReason =
  | 'token_limit'
  | 'time_limit'
  | 'tools_unsupported'
  | 'llm_error'
  | 'no_submission'
  | 'cancelled'

export interface SelectContextRequest {
  user_instructions: string
  hints: Record<string, string[]>
  /** Mode d'une fiche imposée, par nom tel qu'écrit dans `hints` ; `full` : rien à y choisir. */
  hints_mode?: Record<string, 'full' | 'excerpt'>
  /** Fiches écartées par l'auteur, par id. */
  exclude?: string[]
  max_tokens_target: number
  search_id: string
  /** Le serveur refuse une scène en lecture seule. */
  dialogue_id: string
}

export interface SelectContextResponse {
  selected_elements: ElementsByType<SelectedElement>
  trace: { fallback_reason: SearchFallbackReason | null }
  cost_eur: number
}

/** Fiches choisies ou gardées que le GDD chargé ne rend plus comme au jour du choix ; type → ids. */
export interface ChosenFichesStatusResponse {
  /** Absentes du GDD : la génération les omet. */
  missing: Record<string, string[]>
  /** Aucune des sections choisies, ou aucun des passages, n'existe plus : l'extrait habituel part à la place. */
  sections_gone: Record<string, string[]>
}

/** Ce que la scène disait au lancement ; `sceneSearchFreshness` y compare la fiche du moment. */
export interface SceneSearchStart {
  npcs: SceneRef[]
  pc: SceneRef | null
  place: SceneRef | null
  tones: string[]
  brief: string
}

/** Noms des fiches ajoutées et parties depuis la recherche précédente. */
export interface SearchChanges {
  added: string[]
  removed: string[]
}

/** Recherche gardée dans la fiche de scène (`gddSearch`), jamais dans l'export. */
export interface SceneGddSearch {
  elements: ElementsByType<SelectedElement>
  /** Heure d'arrivée, ISO. */
  searchedAt: string
  /** Absent d'une copie : la recherche n'y a rien coûté. */
  costEur?: number
  start: SceneSearchStart
  /** Absent d'une première recherche. */
  changes?: SearchChanges
}
