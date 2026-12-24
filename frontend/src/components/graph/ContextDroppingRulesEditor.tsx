/**
 * Éditeur de règles anti-context-dropping (Story 4.10 — FR45).
 *
 * Permet de configurer : profil de tolérance, informations obligatoires,
 * surcharges par type de dialogue.
 * Invité : les règles enregistrées se lisent, rien ne s'y change ni ne s'enregistre.
 */
import { useCallback, useEffect, useState } from 'react'
import * as graphAPI from '../../api/graph'
import { selectIsGuest } from '../../store/authSelectors'
import { useAuthStore } from '../../store/authStore'
import { getErrorMessage } from '../../types/errors'
import type { ContextDroppingRules, DialogueTypeRuleOverride } from '../../types/graph'
import { theme } from '../../theme'
import { DEFAULT_CONTEXT_DROPPING_RULES } from '../../utils/contextDroppingOverlay'
import { AccountRequiredNote } from '../shared/AccountRequiredNote'

export const CONTEXT_DROPPING_RULES_GUEST_TEXT = 'Lecture seule : modifier les règles demande un compte.'
const GUEST_NOTE_ID = 'context-dropping-rules-guest'

export interface ContextDroppingRulesEditorProps {
  onClose?: () => void
  /** true (défaut) : GET/PUT fichier global 4.10. false : valeur locale, jamais de PUT. */
  persist?: boolean
  value?: ContextDroppingRules
  onChange?: (rules: ContextDroppingRules) => void
}

export function ContextDroppingRulesEditor({
  onClose,
  persist = true,
  value,
  onChange,
}: ContextDroppingRulesEditorProps) {
  const isControlled = persist === false
  const isGuest = useAuthStore(selectIsGuest)
  // Mode contrôlé : une copie locale au formulaire appelant, qui décide lui-même de sa lecture seule.
  const readOnly = isGuest && !isControlled
  const [internalRules, setInternalRules] = useState<ContextDroppingRules>(
    value ?? DEFAULT_CONTEXT_DROPPING_RULES,
  )
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const rules = isControlled ? (value ?? DEFAULT_CONTEXT_DROPPING_RULES) : internalRules

  const setRules = (next: ContextDroppingRules) => {
    if (isControlled) {
      onChange?.(next)
    } else {
      setInternalRules(next)
    }
  }

  useEffect(() => {
    if (isControlled) {
      return
    }
    setLoading(true)
    setError(null)
    graphAPI
      .getContextDroppingRules()
      .then((r) => setInternalRules(r))
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false))
  }, [isControlled])

  const handleSave = useCallback(async () => {
    if (readOnly) return
    setSaving(true)
    setError(null)
    setSaved(false)
    try {
      const updated = await graphAPI.putContextDroppingRules(internalRules)
      setInternalRules(updated)
      setSaved(true)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }, [internalRules, readOnly])

  const fieldsDisabled = loading || readOnly

  // ── Helpers édition ───────────────────────────────────────────────────────

  const setProfile = (p: 'strict' | 'light') =>
    setRules({ ...rules, rules_profile: p })

  const setTolerance = (v: string) => {
    const parsed = parseFloat(v)
    setRules({
      ...rules,
      tolerance: isNaN(parsed) ? null : Math.min(1, Math.max(0, parsed)),
    })
  }

  const addMandatoryInfo = (label: string) => {
    const trimmed = label.trim()
    if (!trimmed) return
    setRules({ ...rules, mandatory_info: [...rules.mandatory_info, trimmed] })
  }

  const removeMandatoryInfo = (idx: number) =>
    setRules({ ...rules, mandatory_info: rules.mandatory_info.filter((_, i) => i !== idx) })

  const addTypeOverride = (dialogueType: string, override: DialogueTypeRuleOverride) => {
    const key = dialogueType.trim()
    if (!key) return
    setRules({
      ...rules,
      dialogue_type_overrides: { ...rules.dialogue_type_overrides, [key]: override },
    })
  }

  const removeTypeOverride = (dialogueType: string) => {
    const next = { ...rules.dialogue_type_overrides }
    delete next[dialogueType]
    setRules({ ...rules, dialogue_type_overrides: next })
  }

  // ── Rendu ─────────────────────────────────────────────────────────────────

  return (
    <div
      data-testid="context-dropping-rules-form"
      style={{
        background: theme.background.panel,
        border: `1px solid ${theme.border.primary}`,
        borderRadius: 8,
        padding: 16,
        minWidth: 340,
      }}
    >
      <h3 style={{ marginTop: 0, marginBottom: 12, fontSize: 14, color: theme.text.primary }}>
        Règles anti-context-dropping
      </h3>

      {readOnly && (
        <div style={{ marginBottom: 12 }}>
          <AccountRequiredNote id={GUEST_NOTE_ID}>{CONTEXT_DROPPING_RULES_GUEST_TEXT}</AccountRequiredNote>
        </div>
      )}

      {loading && (
        <p style={{ color: theme.text.secondary, fontSize: 12 }}>Chargement…</p>
      )}

      {error && (
        <p
          role="alert"
          style={{
            color: theme.state.error.color,
            background: theme.state.error.background,
            fontSize: 12,
            marginBottom: 8,
            padding: '4px 8px',
            borderRadius: 4,
          }}
        >
          Erreur : {error}
        </p>
      )}

      {saved && (
        <p
          style={{
            color: theme.state.success.color,
            background: theme.state.success.background,
            fontSize: 12,
            marginBottom: 8,
            padding: '4px 8px',
            borderRadius: 4,
          }}
        >
          Règles sauvegardées.
        </p>
      )}

      {/* ── Profil ─────────────────────────────────────────────────────────── */}
      <div style={{ marginBottom: 12 }}>
        <label
          htmlFor="cd-rules-profile"
          style={{ display: 'block', fontSize: 12, color: theme.text.secondary, marginBottom: 4 }}
        >
          Profil
        </label>
        <select
          id="cd-rules-profile"
          value={rules.rules_profile}
          onChange={(e) => setProfile(e.target.value as 'strict' | 'light')}
          aria-label="Profil"
          disabled={fieldsDisabled}
          style={{
            width: '100%',
            padding: '4px 8px',
            fontSize: 12,
            background: theme.input.background,
            color: theme.text.primary,
            border: `1px solid ${theme.input.border}`,
            borderRadius: 4,
          }}
        >
          <option value="strict">Strict (sensibilité maximale)</option>
          <option value="light">Léger (tolérance élevée)</option>
        </select>
      </div>

      {/* ── Tolérance ──────────────────────────────────────────────────────── */}
      <div style={{ marginBottom: 12 }}>
        <label
          htmlFor="cd-rules-tolerance"
          style={{ display: 'block', fontSize: 12, color: theme.text.secondary, marginBottom: 4 }}
        >
          Tolérance [0–1] (facultatif)
        </label>
        <input
          id="cd-rules-tolerance"
          type="number"
          min={0}
          max={1}
          step={0.05}
          value={rules.tolerance ?? ''}
          onChange={(e) => setTolerance(e.target.value)}
          aria-label="Tolérance"
          placeholder="Par défaut du profil"
          disabled={fieldsDisabled}
          style={{
            width: '100%',
            padding: '4px 8px',
            fontSize: 12,
            boxSizing: 'border-box',
            background: theme.input.background,
            color: theme.text.primary,
            border: `1px solid ${theme.input.border}`,
            borderRadius: 4,
          }}
        />
        <p style={{ fontSize: 11, color: theme.text.tertiary, margin: '6px 0 0' }}>
          La détection compare chaque mention multi-mots aux lignes et choix : un seul mot assez long
          suffit. Ce champ reste enregistré pour compatibilité mais ne modifie plus ce comportement.
        </p>
      </div>

      {/* ── Informations obligatoires ──────────────────────────────────────── */}
      <MandatoryInfoSection
        items={rules.mandatory_info}
        onAdd={addMandatoryInfo}
        onRemove={removeMandatoryInfo}
        disabled={fieldsDisabled}
      />

      {/* ── Règles par type de dialogue ────────────────────────────────────── */}
      <DialogueTypeOverridesSection
        overrides={rules.dialogue_type_overrides}
        onAdd={addTypeOverride}
        onRemove={removeTypeOverride}
        disabled={fieldsDisabled}
      />

      {!isControlled && (
      <div style={{ display: 'flex', gap: 8, marginTop: 16, justifyContent: 'flex-end' }}>
        <button
          onClick={onClose}
          disabled={saving}
          style={{ fontSize: 12, padding: '4px 12px', cursor: 'pointer' }}
        >
          Fermer
        </button>
        <button
          onClick={handleSave}
          disabled={fieldsDisabled || saving}
          aria-describedby={readOnly ? GUEST_NOTE_ID : undefined}
          style={{
            fontSize: 12,
            padding: '4px 12px',
            cursor: readOnly ? 'not-allowed' : 'pointer',
            opacity: readOnly ? 0.5 : 1,
            background: theme.button.primary.background,
            color: theme.button.primary.color,
            border: 'none',
            borderRadius: 4,
          }}
        >
          {saving ? 'Sauvegarde…' : 'Sauvegarder'}
        </button>
      </div>
      )}
    </div>
  )
}

// ── Sous-composant : règles par type de dialogue ──────────────────────────────

interface DialogueTypeOverridesSectionProps {
  overrides: Record<string, DialogueTypeRuleOverride>
  onAdd: (dialogueType: string, override: DialogueTypeRuleOverride) => void
  onRemove: (dialogueType: string) => void
  disabled: boolean
}

function DialogueTypeOverridesSection({
  overrides,
  onAdd,
  onRemove,
  disabled,
}: DialogueTypeOverridesSectionProps) {
  const [draftType, setDraftType] = useState('')
  const [draftProfile, setDraftProfile] = useState<'strict' | 'light'>('strict')
  const [draftTolerance, setDraftTolerance] = useState('')

  const handleAdd = () => {
    if (!draftType.trim()) return
    const override: DialogueTypeRuleOverride = { rules_profile: draftProfile }
    const t = parseFloat(draftTolerance)
    if (!isNaN(t)) override.tolerance = Math.min(1, Math.max(0, t))
    onAdd(draftType, override)
    setDraftType('')
    setDraftTolerance('')
  }

  const entries = Object.entries(overrides)

  return (
    <div style={{ marginBottom: 12 }}>
      <span style={{ display: 'block', fontSize: 12, color: theme.text.secondary, marginBottom: 4 }}>
        Règles par type de dialogue
      </span>

      {entries.length === 0 && (
        <p style={{ fontSize: 11, color: theme.text.tertiary, margin: '4px 0' }}>
          Aucune surcharge par type définie (règles globales appliquées).
        </p>
      )}

      <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 6px 0' }}>
        {entries.map(([typeKey, override]) => (
          <li
            key={typeKey}
            style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}
          >
            <span style={{ flex: 1, fontSize: 12, color: theme.text.primary }}>
              <strong>{typeKey}</strong>
              {' — '}
              {override.rules_profile ?? '(profil global)'}
              {override.tolerance != null ? ` · tol. ${override.tolerance}` : ''}
            </span>
            <button
              onClick={() => onRemove(typeKey)}
              disabled={disabled}
              aria-label={`Supprimer règle pour ${typeKey}`}
              style={{ fontSize: 10, padding: '2px 6px', cursor: 'pointer' }}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          type="text"
          value={draftType}
          onChange={(e) => setDraftType(e.target.value)}
          aria-label="Type de dialogue"
          placeholder="Type (ex. combat)"
          disabled={disabled}
          style={{
            flex: '1 1 100px',
            fontSize: 12,
            padding: '3px 8px',
            background: theme.input.background,
            color: theme.text.primary,
            border: `1px solid ${theme.input.border}`,
            borderRadius: 4,
          }}
        />
        <select
          value={draftProfile}
          onChange={(e) => setDraftProfile(e.target.value as 'strict' | 'light')}
          aria-label="Mode de détection pour ce type"
          disabled={disabled}
          style={{
            fontSize: 12,
            padding: '3px 6px',
            background: theme.input.background,
            color: theme.text.primary,
            border: `1px solid ${theme.input.border}`,
            borderRadius: 4,
          }}
        >
          <option value="strict">Strict</option>
          <option value="light">Léger</option>
        </select>
        <input
          type="number"
          min={0}
          max={1}
          step={0.05}
          value={draftTolerance}
          onChange={(e) => setDraftTolerance(e.target.value)}
          aria-label="Tolérance pour ce type"
          placeholder="Tol."
          disabled={disabled}
          style={{
            width: 60,
            fontSize: 12,
            padding: '3px 6px',
            background: theme.input.background,
            color: theme.text.primary,
            border: `1px solid ${theme.input.border}`,
            borderRadius: 4,
          }}
        />
        <button
          onClick={handleAdd}
          disabled={disabled || !draftType.trim()}
          style={{ fontSize: 11, padding: '3px 10px', cursor: 'pointer' }}
        >
          Ajouter
        </button>
      </div>
    </div>
  )
}

// ── Sous-composant : liste d'informations obligatoires ────────────────────────

interface MandatoryInfoSectionProps {
  items: string[]
  onAdd: (label: string) => void
  onRemove: (idx: number) => void
  disabled: boolean
}

function MandatoryInfoSection({ items, onAdd, onRemove, disabled }: MandatoryInfoSectionProps) {
  const [draft, setDraft] = useState('')

  const handleAdd = () => {
    if (!draft.trim()) return
    onAdd(draft)
    setDraft('')
  }

  return (
    <div style={{ marginBottom: 12 }}>
      <span style={{ display: 'block', fontSize: 12, color: theme.text.secondary, marginBottom: 4 }}>
        Informations obligatoires
      </span>

      {items.length === 0 && (
        <p style={{ fontSize: 11, color: theme.text.tertiary, margin: '4px 0' }}>
          Aucune information requise définie.
        </p>
      )}

      <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 6px 0' }}>
        {items.map((item, i) => (
          <li key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
            <span style={{ flex: 1, fontSize: 12, color: theme.text.primary }}>{item}</span>
            <button
              onClick={() => onRemove(i)}
              disabled={disabled}
              aria-label={`Supprimer ${item}`}
              style={{ fontSize: 10, padding: '2px 6px', cursor: 'pointer' }}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>

      <div style={{ display: 'flex', gap: 6 }}>
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
          aria-label="Nouvelle information obligatoire"
          placeholder="Ajouter une information…"
          disabled={disabled}
          style={{
            flex: 1,
            fontSize: 12,
            padding: '3px 8px',
            background: theme.input.background,
            color: theme.text.primary,
            border: `1px solid ${theme.input.border}`,
            borderRadius: 4,
          }}
        />
        <button
          onClick={handleAdd}
          disabled={disabled || !draft.trim()}
          style={{ fontSize: 11, padding: '3px 10px', cursor: 'pointer' }}
        >
          Ajouter
        </button>
      </div>
    </div>
  )
}
