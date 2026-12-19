/**
 * Réglages de génération des scènes (story 20.27 lot C) : règles du jeu, prompt système, nombre
 * de réponses, longueur maximale et notes d'intention (story 20.23), écrits dans Réglages › Modèles et budget et lus par toutes
 * les générations de la scène (première réplique, suite, test, lot, régénération, estimation).
 *
 * Rangés dans la préférence du compte `generation.scene_generation`, avec une copie locale.
 */
import type { GraphGenerationSettings } from '../types/graph'
import { defaultGameRules } from './defaultGameRules'
import { USER_SETTING_STORAGE_KEYS } from '../hooks/useUserSettingsSync'

export const SCENE_GENERATION_STORAGE_KEY = USER_SETTING_STORAGE_KEYS.sceneGeneration

/** Plafond de réponses du schéma Unity (8 choix par nœud). */
export const MAX_CHOICES_CAP = 8
/** Bornes de `max_completion_tokens` côté serveur (`Defaults.MAX_COMPLETION_TOKENS`). */
export const MIN_COMPLETION_TOKENS = 100
export const MAX_COMPLETION_TOKENS = 128000

export type SceneChoices = { mode: 'free' } | { mode: 'capped'; max: number }

export interface SceneGenerationSettings {
  /** Texte rendu dans `<game_rules>` ; vide = aucune règle envoyée. */
  gameRules: string
  /** `null` = prompt système du serveur. */
  systemPrompt: string | null
  choices: SceneChoices
  /** `null` = AUTO (défaut du client LLM). */
  maxCompletionTokens: number | null
  /** Le modèle déclare son intention avant chaque réplique (story 20.23) ; coupé par défaut. */
  intentNotes: boolean
}

/** Forme rangée dans la préférence du compte et dans la copie locale. */
export interface StoredSceneGenerationSettings {
  game_rules: string
  system_prompt: string | null
  choices: { mode: 'free' } | { mode: 'capped'; max: number }
  max_completion_tokens: number | null
  intent_notes: boolean
}

export function defaultSceneGenerationSettings(): SceneGenerationSettings {
  return {
    gameRules: defaultGameRules,
    systemPrompt: null,
    choices: { mode: 'free' },
    maxCompletionTokens: null,
    intentNotes: false,
  }
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value)
}

function readChoices(raw: unknown): SceneChoices {
  if (typeof raw !== 'object' || raw === null) return { mode: 'free' }
  const { mode, max } = raw as { mode?: unknown; max?: unknown }
  if (mode === 'capped' && isInteger(max) && max >= 0 && max <= MAX_CHOICES_CAP) {
    return { mode: 'capped', max }
  }
  return { mode: 'free' }
}

/** Lecture tolérante : toute valeur absente ou hors bornes reprend son défaut. */
export function parseSceneGenerationSettings(raw: unknown): SceneGenerationSettings {
  const defaults = defaultSceneGenerationSettings()
  if (typeof raw !== 'object' || raw === null) return defaults
  const stored = raw as Partial<Record<keyof StoredSceneGenerationSettings, unknown>>
  const tokens = stored.max_completion_tokens
  return {
    gameRules: typeof stored.game_rules === 'string' ? stored.game_rules : defaults.gameRules,
    systemPrompt:
      typeof stored.system_prompt === 'string' && stored.system_prompt.trim()
        ? stored.system_prompt
        : null,
    choices: readChoices(stored.choices),
    maxCompletionTokens:
      isInteger(tokens) && tokens >= MIN_COMPLETION_TOKENS && tokens <= MAX_COMPLETION_TOKENS
        ? tokens
        : null,
    intentNotes: stored.intent_notes === true,
  }
}

export function toStoredSceneGenerationSettings(
  settings: SceneGenerationSettings,
): StoredSceneGenerationSettings {
  return {
    game_rules: settings.gameRules,
    system_prompt: settings.systemPrompt?.trim() ? settings.systemPrompt : null,
    choices: settings.choices,
    max_completion_tokens: settings.maxCompletionTokens,
    intent_notes: settings.intentNotes,
  }
}

export function loadLocalSceneGenerationSettings(): SceneGenerationSettings {
  try {
    const raw = localStorage.getItem(SCENE_GENERATION_STORAGE_KEY)
    return raw === null ? defaultSceneGenerationSettings() : parseSceneGenerationSettings(JSON.parse(raw))
  } catch {
    return defaultSceneGenerationSettings()
  }
}

export function saveLocalSceneGenerationSettings(settings: SceneGenerationSettings): void {
  try {
    localStorage.setItem(
      SCENE_GENERATION_STORAGE_KEY,
      JSON.stringify(toStoredSceneGenerationSettings(settings)),
    )
  } catch {
    // Stockage refusé : la préférence du compte reste la copie de référence.
  }
}

/** Plafond de réponses que le panneau IA propose au départ (`null` = libre). */
export function initialMaxChoices(settings: SceneGenerationSettings): number | null {
  return settings.choices.mode === 'capped' ? settings.choices.max : null
}

/**
 * Champs d'une requête du graphe ; un champ vide ou AUTO n'est pas envoyé. `intent_notes` part
 * toujours : coupé dans les Réglages, il l'emporte sur le défaut du serveur.
 */
export function sceneGenerationRequestFields(
  settings: SceneGenerationSettings,
): GraphGenerationSettings {
  return {
    ...(settings.gameRules.trim() ? { game_rules: settings.gameRules } : {}),
    ...(settings.systemPrompt?.trim() ? { system_prompt_override: settings.systemPrompt } : {}),
    ...(settings.choices.mode === 'capped'
      ? { max_choices: settings.choices.max, choices_mode: 'capped' as const }
      : { choices_mode: 'free' as const }),
    ...(settings.maxCompletionTokens !== null
      ? { max_completion_tokens: settings.maxCompletionTokens }
      : {}),
    intent_notes: settings.intentNotes,
  }
}

export type FieldCheck<T> = { ok: true; value: T } | { ok: false; error: string }

/** Plafond saisi : entier de 0 à 8. */
export function checkMaxChoices(text: string): FieldCheck<number> {
  const value = Number(text.trim())
  if (!text.trim() || !Number.isInteger(value) || value < 0 || value > MAX_CHOICES_CAP) {
    return { ok: false, error: `Entre 0 et ${MAX_CHOICES_CAP} réponses.` }
  }
  return { ok: true, value }
}

/** Longueur saisie : vide = AUTO, sinon entier de 100 à 128 000. */
export function checkMaxCompletionTokens(text: string): FieldCheck<number | null> {
  const trimmed = text.trim().replace(/\s/g, '')
  if (!trimmed) return { ok: true, value: null }
  const value = Number(trimmed)
  if (!Number.isInteger(value) || value < MIN_COMPLETION_TOKENS || value > MAX_COMPLETION_TOKENS) {
    return {
      ok: false,
      error: `Entre ${MIN_COMPLETION_TOKENS} et ${MAX_COMPLETION_TOKENS.toLocaleString('fr-FR')} tokens, ou vide pour AUTO.`,
    }
  }
  return { ok: true, value }
}
