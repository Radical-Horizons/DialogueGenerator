/**
 * Éditeur de règles anti-context-dropping (Story 4.10 — FR45).
 *
 * Permet de configurer : profil de tolérance, informations obligatoires,
 * surcharges par type de dialogue. Les règles enregistrées valent pour tous les auteurs :
 * l'administrateur les change, un auteur les lit. Celles d'un template restent à son auteur.
 */
import { useCallback, useEffect, useState } from 'react'
import * as graphAPI from '../../api/graph'
import { failureMessage } from '../../types/errors'
import type { ContextDroppingRules, DialogueTypeRuleOverride } from '../../types/graph'
import { theme } from '../../theme'
import { useAuthStore } from '../../store/authStore'
import { selectIsActiveAdmin } from '../../store/authSelectors'
import { AdminOnlyNote } from '../shared/AdminOnlyNote'
import { DEFAULT_CONTEXT_DROPPING_RULES } from '../../utils/contextDroppingOverlay'
import { PROFILE_LABEL } from './contextDroppingLabels'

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
  const isAdmin = useAuthStore(selectIsActiveAdmin)
  const canChange = isControlled || isAdmin
  const [internalRules, setInternalRules] = useState<ContextDroppingRules>(
    value ?? DEFAULT_CONTEXT_DROPPING_RULES,
  )
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const locked = loading || !canChange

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
      .catch((err) => setError(failureMessage('Règles non lues', err)))
      .finally(() => setLoading(false))
  }, [isControlled])

  const handleSave = useCallback(async () => {
    setSaving(true)
    setError(null)
    setSaved(false)
    try {
      const updated = await graphAPI.putContextDroppingRules(internalRules)
      setInternalRules(updated)
      setSaved(true)
    } catch (err) {
      setError(failureMessage('Règles non enregistrées', err))
    } finally {
      setSaving(false)
    }
  }, [internalRules])

  // ── Helpers édition ───────────────────────────────────────────────────────

  const setProfile = (p: 'strict' | 'light') =>
    setRules({ ...rules, rules_profile: p })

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
        Règles des fiches non utilisées
      </h3>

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
          {error}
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
          disabled={locked}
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

      {/* ── Informations obligatoires ──────────────────────────────────────── */}
      <MandatoryInfoSection
        items={rules.mandatory_info}
        onAdd={addMandatoryInfo}
        onRemove={removeMandatoryInfo}
        disabled={locked}
      />

      {/* ── Règles par type de dialogue ────────────────────────────────────── */}
      <DialogueTypeOverridesSection
        overrides={rules.dialogue_type_overrides}
        onAdd={addTypeOverride}
        onRemove={removeTypeOverride}
        disabled={locked}
      />

      {!canChange && (
        <AdminOnlyNote>Règles communes à tous les auteurs : seul l&apos;administrateur les change.</AdminOnlyNote>
      )}

      {!isControlled && (
      <div style={{ display: 'flex', gap: 8, marginTop: 16, justifyContent: 'flex-end' }}>
        <button
          onClick={onClose}
          disabled={saving}
          style={{ fontSize: 12, padding: '4px 12px', cursor: 'pointer' }}
        >
          Fermer
        </button>
        {canChange && (
          <button
            onClick={handleSave}
            disabled={loading || saving}
            className="dg-btn-primary"
            style={{ fontSize: 12, padding: '4px 12px', borderRadius: 4 }}
          >
            {saving ? 'Sauvegarde…' : 'Sauvegarder'}
          </button>
        )}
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

  const handleAdd = () => {
    if (!draftType.trim()) return
    onAdd(draftType, { rules_profile: draftProfile })
    setDraftType('')
  }

  const entries = Object.entries(overrides)

  return (
    <div style={{ marginBottom: 12 }}>
      <span style={{ display: 'block', fontSize: 12, color: theme.text.secondary, marginBottom: 4 }}>
        Règles par type de scène
      </span>

      {entries.length === 0 && (
        <p style={{ fontSize: 11, color: theme.text.tertiary, margin: '4px 0' }}>
          Aucune règle par type (les règles générales s&apos;appliquent).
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
              {override.rules_profile ? PROFILE_LABEL[override.rules_profile] : '(profil général)'}
            </span>
            <button
              onClick={() => onRemove(typeKey)}
              disabled={disabled}
              aria-label={`Supprimer la règle pour ${typeKey}`}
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
          aria-label="Type de scène"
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
          aria-label="Profil pour ce type"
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
          Aucune information obligatoire.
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
