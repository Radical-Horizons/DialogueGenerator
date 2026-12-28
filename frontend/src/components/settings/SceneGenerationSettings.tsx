/**
 * Réglages › Modèles et budget › Génération des scènes (story 20.27 lot C) : règles du jeu,
 * prompt système, nombre de réponses, longueur maximale et notes d'intention de toutes les
 * générations du graphe.
 *
 * Tout s'enregistre seul : un texte 800 ms après la dernière frappe et au blur, un choix à son
 * changement ; une valeur invalide est dite sous son champ et rien n'est envoyé. L'état remonte
 * à la barre d'état de l'écran (`onSaveStateChange`).
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import * as configAPI from '../../api/config'
import { defaultGameRules } from '../../utils/defaultGameRules'
import { useSceneGenerationSettingsStore } from '../../store/sceneGenerationSettingsStore'
import { theme } from '../../theme'
import { getErrorMessage } from '../../types/errors'
import {
  redesignControl,
  redesignFont,
  redesignRadius,
  redesignSpacing,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import {
  checkMaxChoices,
  checkMaxCompletionTokens,
  MAX_CHOICES_CAP,
  type SceneGenerationSettings as Settings,
} from '../../utils/sceneGenerationSettings'
import type { SettingsSaveState } from '../../utils/settingsModel'
import { InactiveAction } from '../shared/InactiveAction'
import { settingsMonoLabel, settingsOutlineButton } from './settingsStyles'

export const SCENE_SETTINGS_SAVE_DELAY_MS = 800

type FieldName = 'maxChoices' | 'maxCompletionTokens'

interface Draft {
  gameRules: string
  systemPrompt: string
  choicesMode: 'free' | 'capped'
  maxChoices: string
  maxCompletionTokens: string
  intentNotes: boolean
}

function draftOf(settings: Settings): Draft {
  return {
    gameRules: settings.gameRules,
    systemPrompt: settings.systemPrompt ?? '',
    choicesMode: settings.choices.mode,
    maxChoices: settings.choices.mode === 'capped' ? String(settings.choices.max) : '3',
    maxCompletionTokens: settings.maxCompletionTokens === null ? '' : String(settings.maxCompletionTokens),
    intentNotes: settings.intentNotes,
  }
}

/**
 * Réglages à enregistrer et erreurs des champs invalides. Un nombre invalide garde la valeur
 * enregistrée (`fallback`) : il ne retient que lui, jamais les textes tapés à côté.
 */
function settingsOf(
  draft: Draft,
  fallback: Settings,
): { settings: Settings; errors: Partial<Record<FieldName, string>> } {
  const errors: Partial<Record<FieldName, string>> = {}
  let choices: Settings['choices'] = { mode: 'free' }
  if (draft.choicesMode === 'capped') {
    const cap = checkMaxChoices(draft.maxChoices)
    if (cap.ok) choices = { mode: 'capped', max: cap.value }
    else {
      errors.maxChoices = cap.error
      choices = fallback.choices
    }
  }
  const tokens = checkMaxCompletionTokens(draft.maxCompletionTokens)
  if (!tokens.ok) errors.maxCompletionTokens = tokens.error
  return {
    settings: {
      gameRules: draft.gameRules,
      systemPrompt: draft.systemPrompt.trim() ? draft.systemPrompt : null,
      choices,
      maxCompletionTokens: tokens.ok ? tokens.value : fallback.maxCompletionTokens,
      intentNotes: draft.intentNotes,
    },
    errors,
  }
}

function sameSettings(a: Settings, b: Settings): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

function errorReason(errors: Partial<Record<FieldName, string>>): string | null {
  return errors.maxChoices ?? errors.maxCompletionTokens ?? null
}

function RestoreButton({ isDefault, onRestore }: { isDefault: boolean; onRestore: () => void }) {
  return (
    <InactiveAction reason={isDefault ? 'Déjà la valeur par défaut.' : null}>
      <button
        type="button"
        onClick={onRestore}
        style={{ ...settingsOutlineButton, minHeight: 28, opacity: isDefault ? 0.5 : 1 }}
      >
        Rétablir
      </button>
    </InactiveAction>
  )
}

const labelStyle: React.CSSProperties = {
  display: 'block',
  marginBottom: redesignSpacing.sm,
  ...settingsMonoLabel,
}

const textareaStyle: React.CSSProperties = {
  width: '100%',
  minHeight: 96,
  padding: `${redesignSpacing.sm}px ${redesignSpacing.md}px`,
  border: `1px solid ${redesignControl.inputBorder}`,
  borderRadius: redesignRadius.control,
  backgroundColor: redesignSurface.base,
  color: redesignText.strong,
  fontFamily: 'inherit',
  fontSize: '13px',
  lineHeight: 1.5,
  boxSizing: 'border-box',
  resize: 'vertical',
}

const numberStyle = (invalid: boolean): React.CSSProperties => ({
  width: 120,
  minHeight: 32,
  padding: `${redesignSpacing.sm}px ${redesignSpacing.md}px`,
  fontFamily: redesignFont.mono,
  fontSize: '13px',
  border: `1px solid ${invalid ? theme.state.error.color : redesignControl.inputBorder}`,
  borderRadius: redesignRadius.control,
  backgroundColor: redesignSurface.base,
  color: redesignText.strong,
  boxSizing: 'border-box',
})

const hintStyle: React.CSSProperties = { marginTop: redesignSpacing.xs, fontSize: '12px', color: redesignText.muted }
const errorStyle: React.CSSProperties = { marginTop: redesignSpacing.xs, fontSize: '12px', color: theme.state.error.color }

export function SceneGenerationSettings({
  onSaveStateChange,
}: {
  onSaveStateChange?: (state: SettingsSaveState) => void
}) {
  const stored = useSceneGenerationSettingsStore((s) => s.settings)
  const [draft, setDraft] = useState<Draft>(() => draftOf(stored))
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({})
  const [serverPrompt, setServerPrompt] = useState<string | null>(null)

  // Lus par le minuteur, le blur et le démontage : toujours la dernière saisie.
  const draftRef = useRef(draft)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingRef = useRef<Settings | null>(null)
  const seqRef = useRef(0)
  // Dernière valeur acquittée par le serveur, et envois pas encore revenus.
  const savedRef = useRef<Settings>(stored)
  const inFlightRef = useRef(0)
  const callbacksRef = useRef({ onSaveStateChange })
  callbacksRef.current = { onSaveStateChange }

  useEffect(() => {
    let alive = true
    configAPI
      .getDefaultSystemPrompt()
      .then((response) => {
        if (alive) setServerPrompt(response.prompt)
      })
      .catch(() => {
        // Sans lui, le champ vide dit seulement « prompt du serveur ».
      })
    return () => {
      alive = false
    }
  }, [])

  const save = useCallback(async (settings: Settings) => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    pendingRef.current = null
    const seq = ++seqRef.current
    inFlightRef.current += 1
    callbacksRef.current.onSaveStateChange?.({ status: 'saving' })
    try {
      await useSceneGenerationSettingsStore.getState().save(settings)
      savedRef.current = settings
      if (seq !== seqRef.current) return
      // Un nombre encore invalide n'est pas enregistré : la barre d'état le dit toujours.
      const pendingError = errorReason(
        settingsOf(draftRef.current, useSceneGenerationSettingsStore.getState().settings).errors,
      )
      callbacksRef.current.onSaveStateChange?.(
        pendingError ? { status: 'error', reason: pendingError } : { status: 'saved', at: new Date() },
      )
    } catch (err: unknown) {
      if (seq !== seqRef.current) return
      callbacksRef.current.onSaveStateChange?.({ status: 'error', reason: getErrorMessage(err) })
    } finally {
      inFlightRef.current -= 1
    }
  }, [])

  // Préférence du compte arrivée après l'ouverture (ou depuis un autre onglet) : le formulaire
  // la suit tant qu'aucune frappe n'attend, sinon la prochaine frappe l'écraserait.
  useEffect(() => {
    if (pendingRef.current !== null) return
    if (sameSettings(settingsOf(draftRef.current, stored).settings, stored)) return
    const next = draftOf(stored)
    savedRef.current = stored
    draftRef.current = next
    setDraft(next)
    setErrors({})
  }, [stored])

  // Quitter l'écran avant les 800 ms n'abandonne pas la frappe.
  useEffect(
    () => () => {
      const pending = pendingRef.current
      if (timerRef.current !== null && pending !== null) void save(pending)
    },
    [save],
  )

  const apply = useCallback(
    (patch: Partial<Draft>, { immediate }: { immediate: boolean }) => {
      const next = { ...draftRef.current, ...patch }
      draftRef.current = next
      setDraft(next)
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }
      pendingRef.current = null
      const stored = useSceneGenerationSettingsStore.getState().settings
      const result = settingsOf(next, stored)
      setErrors(result.errors)
      const reason = errorReason(result.errors)
      if (reason) callbacksRef.current.onSaveStateChange?.({ status: 'error', reason })
      // Revenu à la valeur enregistrée, rien en route : rien à envoyer, c'est enregistré.
      if (sameSettings(result.settings, savedRef.current) && inFlightRef.current === 0) {
        if (!sameSettings(stored, result.settings)) {
          useSceneGenerationSettingsStore.getState().setLocal(result.settings)
        }
        if (!reason) callbacksRef.current.onSaveStateChange?.({ status: 'idle' })
        return
      }
      if (immediate) {
        void save(result.settings)
        return
      }
      pendingRef.current = result.settings
      if (!reason) callbacksRef.current.onSaveStateChange?.({ status: 'saving' })
      timerRef.current = setTimeout(() => {
        timerRef.current = null
        void save(result.settings)
      }, SCENE_SETTINGS_SAVE_DELAY_MS)
    },
    [save],
  )

  const flush = useCallback(() => {
    if (pendingRef.current !== null) void save(pendingRef.current)
  }, [save])

  const capped = draft.choicesMode === 'capped'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: redesignSpacing.lg, maxWidth: 640 }}>
      <div>
        <label htmlFor="scene-game-rules" style={labelStyle}>
          Règles du jeu
        </label>
        <textarea
          id="scene-game-rules"
          value={draft.gameRules}
          onChange={(e) => apply({ gameRules: e.target.value }, { immediate: false })}
          onBlur={flush}
          spellCheck={false}
          style={textareaStyle}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: redesignSpacing.sm, ...hintStyle }}>
          <span style={{ flex: 1 }}>Envoyées à chaque génération ; vides, aucune règle.</span>
          <RestoreButton
            isDefault={draft.gameRules === defaultGameRules}
            onRestore={() => apply({ gameRules: defaultGameRules }, { immediate: true })}
          />
        </div>
      </div>

      <div>
        <label htmlFor="scene-system-prompt" style={labelStyle}>
          Prompt système
        </label>
        <textarea
          id="scene-system-prompt"
          value={draft.systemPrompt}
          onChange={(e) => apply({ systemPrompt: e.target.value }, { immediate: false })}
          onBlur={flush}
          spellCheck={false}
          placeholder="Vide : celui du serveur."
          style={textareaStyle}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: redesignSpacing.sm, ...hintStyle }}>
          <span style={{ flex: 1 }}>Vide, les générations prennent celui du serveur.</span>
          <RestoreButton
            isDefault={!draft.systemPrompt}
            onRestore={() => apply({ systemPrompt: '' }, { immediate: true })}
          />
        </div>
        {serverPrompt && (
          <details style={{ marginTop: redesignSpacing.sm }}>
            <summary style={{ ...settingsMonoLabel, cursor: 'pointer' }}>Prompt du serveur</summary>
            <pre
              data-testid="scene-server-system-prompt"
              style={{
                margin: `${redesignSpacing.sm}px 0 0`,
                padding: redesignSpacing.md,
                maxHeight: 240,
                overflow: 'auto',
                whiteSpace: 'pre-wrap',
                fontFamily: redesignFont.mono,
                fontSize: '11px',
                color: redesignText.body,
                border: `1px solid ${redesignControl.border}`,
                borderRadius: redesignRadius.control,
              }}
            >
              {serverPrompt}
            </pre>
          </details>
        )}
      </div>

      <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
        <legend style={labelStyle}>Nombre de réponses</legend>
        <div style={{ display: 'flex', alignItems: 'center', gap: redesignSpacing.lg, flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: redesignSpacing.xs, fontSize: '13px', color: redesignText.row }}>
            <input
              type="radio"
              name="scene-choices-mode"
              checked={!capped}
              onChange={() => apply({ choicesMode: 'free' }, { immediate: true })}
            />
            Libre
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: redesignSpacing.xs, fontSize: '13px', color: redesignText.row }}>
            <input
              type="radio"
              name="scene-choices-mode"
              checked={capped}
              onChange={() => apply({ choicesMode: 'capped' }, { immediate: true })}
            />
            Plafonné à
          </label>
          <input
            type="number"
            min={0}
            max={MAX_CHOICES_CAP}
            aria-label="Plafond de réponses"
            value={draft.maxChoices}
            disabled={!capped}
            onChange={(e) => apply({ maxChoices: e.target.value }, { immediate: false })}
            onBlur={flush}
            aria-invalid={errors.maxChoices !== undefined}
            aria-describedby={errors.maxChoices ? 'scene-max-choices-error' : undefined}
            style={{ ...numberStyle(errors.maxChoices !== undefined), opacity: capped ? 1 : 0.5 }}
          />
        </div>
        {errors.maxChoices ? (
          <div id="scene-max-choices-error" role="alert" style={errorStyle}>
            {errors.maxChoices}
          </div>
        ) : (
          <div style={hintStyle}>
            Libre : l'IA choisit entre 2 et 8.
          </div>
        )}
      </fieldset>

      <div>
        <label htmlFor="scene-max-completion-tokens" style={labelStyle}>
          Longueur maximale (tokens)
        </label>
        <input
          id="scene-max-completion-tokens"
          type="text"
          inputMode="numeric"
          value={draft.maxCompletionTokens}
          placeholder="AUTO"
          onChange={(e) => apply({ maxCompletionTokens: e.target.value }, { immediate: false })}
          onBlur={flush}
          aria-invalid={errors.maxCompletionTokens !== undefined}
          aria-describedby={errors.maxCompletionTokens ? 'scene-max-tokens-error' : undefined}
          style={numberStyle(errors.maxCompletionTokens !== undefined)}
        />
        {errors.maxCompletionTokens ? (
          <div id="scene-max-tokens-error" role="alert" style={errorStyle}>
            {errors.maxCompletionTokens}
          </div>
        ) : (
          <div style={hintStyle}>Vide : AUTO. Raisonnement compris : une valeur trop basse coupe la réponse.</div>
        )}
      </div>

      <div>
        <label
          style={{ display: 'flex', alignItems: 'center', gap: redesignSpacing.sm, fontSize: '13px', color: redesignText.row }}
        >
          <input
            type="checkbox"
            checked={draft.intentNotes}
            onChange={(e) => apply({ intentNotes: e.target.checked }, { immediate: true })}
            aria-describedby="scene-intent-notes-hint"
          />
          Notes d'intention
        </label>
        <div id="scene-intent-notes-hint" style={hintStyle}>
          Avant chaque réplique, l'IA écrit ce qu'elle cherche à obtenir ; la note se lit dans « Pourquoi ? »,
          jamais dans la scène. Utile pour un long dialogue ou un modèle moins capable ; inutile pour quelques
          répliques.
        </div>
      </div>
    </div>
  )
}
