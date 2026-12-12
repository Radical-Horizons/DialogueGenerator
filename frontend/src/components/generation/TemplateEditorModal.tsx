/**
 * Modal d'édition d'un template custom : métadonnées, instructions, snapshot, timeline.
 *
 * S'enregistre seul (story 20.27 lot B, principe « jamais de bouton Sauvegarder ») : les champs
 * de texte 800 ms après la dernière frappe et au blur, la configuration, les règles et
 * « Restaurer » au changement. « Fermer » (et ÉCHAP) enregistre ce qui reste. Un nom vide est
 * dit en place, sans envoi. Invité : lecture seule, dite dans la fenêtre.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { getContextDroppingRules } from '../../api/graph'
import {
  listTemplateVersionsApi,
  restoreTemplateVersionApi,
} from '../../api/templates'
import type { ContextDroppingRules } from '../../types/graph'
import type {
  Template,
  TemplateConfiguration,
  TemplateUpdate,
  TemplateVersionSummary,
} from '../../types/template'
import { theme } from '../../theme'
import { generationPanelChrome, modalTypography } from '../../theme/responsiveChrome'
import { redesignAccent, redesignFont, redesignRadius, redesignState, redesignText } from '../../theme/redesignTokens'
import { useToast } from '../shared'
import { ContextDroppingRulesEditor } from '../graph/ContextDroppingRulesEditor'
import { useTemplateStore } from '../../store/templateStore'
import { useAuthStore } from '../../store/authStore'
import { selectIsGuest } from '../../store/authSelectors'
import { useGenerationPanelNarrow } from './GenerationPanelNarrowContext'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { DEFAULT_CONTEXT_DROPPING_RULES } from '../../utils/contextDroppingOverlay'
import { getErrorMessage } from '../../types/errors'
import { settingsSaveLabel, type SettingsSaveState } from '../settings/settingsModel'

export interface TemplateEditorModalProps {
  isOpen: boolean
  template: Template | null
  /**
   * Snapshot courant du panneau génération (remplace le contexte / LLM). Absent hors de la
   * page Générer (écran Profils d'auteur) : « Remplacer par la config actuelle » n'y est pas.
   */
  captureSnapshot?: () => TemplateConfiguration | null
  onClose: () => void
  /** Appelé après chaque PUT 200 (ex. reset des filtres). */
  onSaved?: () => void
}

export const TEMPLATE_TEXT_SAVE_DELAY_MS = 800
export const TEMPLATE_NAME_REQUIRED = 'Le nom ne peut pas être vide : rien n’est enregistré.'
export const TEMPLATE_GUEST_TEXT = 'Lecture seule : un invité consulte ce template sans le modifier.'

interface Draft {
  name: string
  description: string
  category: string
  icon: string
  instructions: string
  configuration: TemplateConfiguration
}

function draftFromTemplate(template: Template): Draft {
  return {
    name: template.name,
    description: template.description,
    category: template.category || 'Général',
    icon: template.icon || '📋',
    instructions: template.configuration.instructions || '',
    configuration: template.configuration,
  }
}

function buildUpdate(draft: Draft): TemplateUpdate {
  const configuration: TemplateConfiguration = { ...draft.configuration, instructions: draft.instructions }
  if (configuration.contextDroppingRules == null) {
    delete configuration.contextDroppingRules
  }
  return {
    name: draft.name.trim(),
    description: draft.description.trim(),
    category: draft.category.trim() || 'Général',
    icon: draft.icon || '📋',
    configuration,
  }
}

function uniqueCount(values: string[] | undefined): number {
  return new Set(values ?? []).size
}

function formatHistoryDate(isoString: string): string {
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) {
    return isoString
  }
  return date.toLocaleDateString('fr-FR', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export const TemplateEditorModal: React.FC<TemplateEditorModalProps> = ({
  isOpen,
  template,
  captureSnapshot,
  onClose,
  onSaved,
}) => {
  const isNarrow = useGenerationPanelNarrow()
  const chrome = isNarrow ? generationPanelChrome.narrow : generationPanelChrome.comfortable
  const type = isNarrow ? modalTypography.narrow : modalTypography.comfortable
  const toast = useToast()
  const updateTemplate = useTemplateStore((state) => state.updateTemplate)
  const loadTemplates = useTemplateStore((state) => state.loadTemplates)
  const readOnly = useAuthStore(selectIsGuest)

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('Général')
  const [icon, setIcon] = useState('📋')
  const [instructions, setInstructions] = useState('')
  const [configuration, setConfiguration] = useState<TemplateConfiguration | null>(null)
  const [history, setHistory] = useState<Template['history']>([])
  const [rulesLoading, setRulesLoading] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const [versions, setVersions] = useState<TemplateVersionSummary[]>([])
  const [saveState, setSaveState] = useState<SettingsSaveState>({ status: 'idle' })
  const [nameError, setNameError] = useState(false)

  // Lus par le minuteur, le blur, « Fermer » et le démontage : toujours la dernière saisie.
  const draftRef = useRef<Draft | null>(null)
  const savedKeyRef = useRef('')
  const inFlightRef = useRef(false)
  const queuedRef = useRef(false)
  /** Envoi en cours (et ceux mis en file derrière lui) : « Restaurer » l'attend. */
  const inFlightPromiseRef = useRef<Promise<void> | null>(null)
  const restoringRef = useRef(false)
  /** Fenêtre fermée : un échec ne se lit plus dans son pied, il passe par un toast. */
  const closedRef = useRef(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const callbacksRef = useRef({ updateTemplate, onSaved, toast })
  callbacksRef.current = { updateTemplate, onSaved, toast }
  const templateId = template?.id ?? null

  const resetFrom = useCallback((source: Template) => {
    const draft = draftFromTemplate(source)
    draftRef.current = draft
    savedKeyRef.current = JSON.stringify(buildUpdate(draft))
    setName(draft.name)
    setDescription(draft.description)
    setCategory(draft.category)
    setIcon(draft.icon)
    setInstructions(draft.instructions)
    setConfiguration(draft.configuration)
    setHistory(source.history ?? [])
    setNameError(false)
  }, [])

  const refreshVersions = useCallback((id: string) => {
    void listTemplateVersionsApi(id)
      .then((next) => setVersions(next))
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    if (isOpen && template) {
      closedRef.current = false
      resetFrom(template)
      setSaveState({ status: 'idle' })
      setRulesLoading(false)
      setRestoring(false)
      setVersions([])
      refreshVersions(template.id)
    }
  }, [isOpen, template, resetFrom, refreshVersions])

  const clearTimer = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  /** Envoie la saisie courante si elle diffère de ce que le serveur a ; un envoi à la fois. */
  const saveNow = useCallback(async (): Promise<void> => {
    clearTimer()
    const draft = draftRef.current
    if (!draft || !templateId || readOnly || restoringRef.current) return
    if (!draft.name.trim()) {
      setNameError(true)
      setSaveState({ status: 'error', reason: 'NOM VIDE' })
      return
    }
    setNameError(false)
    const payload = buildUpdate(draft)
    const key = JSON.stringify(payload)
    if (inFlightRef.current) {
      queuedRef.current = true
      return
    }
    if (key === savedKeyRef.current) {
      setSaveState((current) => (current.status === 'saving' ? { status: 'saved', at: new Date() } : current))
      return
    }
    inFlightRef.current = true
    setSaveState({ status: 'saving' })
    const send = (async () => {
      try {
        const { warnings, template: saved } = await callbacksRef.current.updateTemplate(templateId, payload)
        savedKeyRef.current = key
        if (warnings.length > 0) callbacksRef.current.toast(warnings.join(' · '), 'warning')
        callbacksRef.current.onSaved?.()
        setSaveState({ status: 'saved', at: new Date() })
        // Chaque enregistrement fait une version : « Restaurer » doit la proposer aussitôt.
        if (saved?.history) setHistory(saved.history)
        refreshVersions(templateId)
      } catch (error) {
        const reason = getErrorMessage(error)
        setSaveState({ status: 'error', reason })
        if (closedRef.current) callbacksRef.current.toast(`Template non enregistré : ${reason}`, 'error')
      } finally {
        inFlightRef.current = false
        if (queuedRef.current) {
          queuedRef.current = false
          await saveNow()
        }
      }
    })()
    inFlightPromiseRef.current = send
    await send
    if (inFlightPromiseRef.current === send) inFlightPromiseRef.current = null
  }, [templateId, readOnly, refreshVersions])

  const saveNowRef = useRef(saveNow)
  saveNowRef.current = saveNow
  // Fenêtre démontée (Fermer, navigation) avant les 800 ms : la frappe part quand même.
  useEffect(
    () => () => {
      if (timerRef.current !== null) void saveNowRef.current()
    },
    [],
  )

  const updateDraft = (patch: Partial<Draft>) => {
    if (!draftRef.current) return
    draftRef.current = { ...draftRef.current, ...patch }
  }

  /** Champ de texte : 800 ms après la dernière frappe (et au blur, voir `onBlur`). */
  const scheduleTextSave = (patch: Partial<Draft>) => {
    updateDraft(patch)
    clearTimer()
    const draft = draftRef.current
    if (!draft) return
    if (!draft.name.trim()) {
      setNameError(true)
      setSaveState({ status: 'error', reason: 'NOM VIDE' })
      return
    }
    setNameError(false)
    if (JSON.stringify(buildUpdate(draft)) === savedKeyRef.current && !inFlightRef.current) {
      setSaveState({ status: 'idle' })
      return
    }
    setSaveState({ status: 'saving' })
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      void saveNow()
    }, TEMPLATE_TEXT_SAVE_DELAY_MS)
  }

  /** Configuration et règles : enregistrées au changement. */
  const changeConfiguration = (next: TemplateConfiguration, nextInstructions?: string) => {
    setConfiguration(next)
    const patch: Partial<Draft> = { configuration: next }
    if (nextInstructions !== undefined) {
      setInstructions(nextInstructions)
      patch.instructions = nextInstructions
    }
    updateDraft(patch)
    void saveNow()
  }

  const handleClose = useCallback(() => {
    clearTimer()
    const draft = draftRef.current
    // Un nom vide n'est pas envoyé : fermer jetterait le reste de la saisie.
    if (draft && !readOnly && !draft.name.trim()) {
      setNameError(true)
      setSaveState({ status: 'error', reason: 'NOM VIDE' })
      return
    }
    closedRef.current = true
    void saveNow()
    onClose()
  }, [saveNow, onClose, readOnly])

  useEffect(() => {
    if (!isOpen) {
      return
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        handleClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, handleClose])

  if (!isOpen || !template || !configuration) {
    return null
  }

  const preview = { ...configuration, instructions }

  const handleReplaceSnapshot = () => {
    const snapshot = captureSnapshot?.()
    if (!snapshot) {
      toast('Aucune configuration actuelle à capturer', 'error')
      return
    }
    changeConfiguration(
      { ...snapshot, contextDroppingRules: configuration.contextDroppingRules },
      snapshot.instructions || '',
    )
    toast('Configuration actuelle appliquée au template', 'info')
  }

  const handleCustomizeRules = async () => {
    if (rulesLoading) {
      return
    }
    setRulesLoading(true)
    let rules: ContextDroppingRules
    try {
      rules = await getContextDroppingRules()
    } catch {
      rules = DEFAULT_CONTEXT_DROPPING_RULES
    } finally {
      setRulesLoading(false)
    }
    const current = draftRef.current?.configuration ?? configuration
    changeConfiguration({ ...current, contextDroppingRules: rules })
  }

  const handleRulesChange = (next: ContextDroppingRules) => {
    const current = draftRef.current?.configuration ?? configuration
    changeConfiguration({ ...current, contextDroppingRules: next })
  }

  const handleRestore = async (versionId: string) => {
    if (restoringRef.current || readOnly) return
    // La version restaurée l'emporte sur une frappe pas encore partie ; l'envoi en vol finit
    // d'abord, sinon il réécrirait sa copie après la restauration.
    clearTimer()
    queuedRef.current = false
    restoringRef.current = true
    setRestoring(true)
    setSaveState({ status: 'saving' })
    try {
      await inFlightPromiseRef.current
      const { warnings, ...restored } = await restoreTemplateVersionApi(template.id, versionId)
      resetFrom(restored)
      setSaveState({ status: 'saved', at: new Date() })
      toast(warnings.length > 0 ? `Version restaurée · ${warnings.join(' · ')}` : 'Version restaurée', warnings.length > 0 ? 'warning' : 'success')
      onSaved?.()
      void loadTemplates?.()
      refreshVersions(template.id)
    } catch (error) {
      setSaveState({ status: 'error', reason: getErrorMessage(error) })
      toast('Restauration impossible', 'error')
    } finally {
      restoringRef.current = false
      setRestoring(false)
    }
  }

  const saveStateStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 7,
    fontFamily: redesignFont.mono,
    fontSize: '10.5px',
    letterSpacing: '0.05em',
    color: redesignText.muted,
  }

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: chrome.selectTriggerPadding,
    backgroundColor: theme.background.secondary,
    border: `1px solid ${theme.border.primary}`,
    borderRadius: `${redesignRadius.control}px`,
    color: theme.text.primary,
    fontSize: `${chrome.buttonFontRem}rem`,
    boxSizing: 'border-box',
  }

  return (
    <div
      data-testid="template-editor-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Éditer le template"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.7)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 2000,
        padding: isNarrow ? '0.6rem' : '1rem',
      }}
      onClick={handleClose}
    >
      <div
        onClick={(event) => event.stopPropagation()}
        style={{
          backgroundColor: theme.background.panel,
          padding: chrome.cardPadding,
          borderRadius: `${redesignRadius.node}px`,
          width: isNarrow ? '100%' : 'min(32rem, 92vw)',
          maxWidth: '500px',
          maxHeight: '90vh',
          overflowY: 'auto',
          border: `1px solid ${theme.border.primary}`,
        }}
      >
        <h3
          style={{
            marginTop: 0,
            color: theme.text.primary,
            fontSize: `${type.titleFontRem}rem`,
          }}
        >
          {readOnly ? 'Template' : 'Éditer le template'}
        </h3>
        {readOnly && (
          <p
            data-testid="template-editor-guest"
            style={{ margin: '0 0 0.75rem', fontSize: `${chrome.labelFontRem}rem`, color: theme.text.secondary }}
          >
            {TEMPLATE_GUEST_TEXT}
          </p>
        )}

        <div style={{ marginBottom: `${chrome.controlGapRem}rem` }}>
          <label
            htmlFor="template-edit-name"
            style={{
              display: 'block',
              marginBottom: '0.5rem',
              color: theme.text.secondary,
              fontSize: `${chrome.labelFontRem}rem`,
            }}
          >
            Nom
          </label>
          <input
            id="template-edit-name"
            data-testid="template-edit-name"
            type="text"
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              scheduleTextSave({ name: event.target.value })
            }}
            onBlur={() => void saveNow()}
            readOnly={readOnly}
            aria-invalid={nameError || undefined}
            aria-describedby={nameError ? 'template-edit-name-error' : undefined}
            maxLength={120}
            style={{ ...inputStyle, ...(nameError ? { borderColor: theme.state.error.color } : {}) }}
          />
          {nameError && (
            <div
              id="template-edit-name-error"
              data-testid="template-edit-name-error"
              role="alert"
              style={{ marginTop: '0.35rem', fontSize: `${chrome.labelFontRem}rem`, color: theme.state.error.color }}
            >
              {TEMPLATE_NAME_REQUIRED}
            </div>
          )}
        </div>

        <div style={{ marginBottom: `${chrome.controlGapRem}rem` }}>
          <label
            htmlFor="template-edit-description"
            style={{
              display: 'block',
              marginBottom: '0.5rem',
              color: theme.text.secondary,
              fontSize: `${chrome.labelFontRem}rem`,
            }}
          >
            Description
          </label>
          <textarea
            id="template-edit-description"
            data-testid="template-edit-description"
            value={description}
            onChange={(event) => {
              setDescription(event.target.value)
              scheduleTextSave({ description: event.target.value })
            }}
            onBlur={() => void saveNow()}
            readOnly={readOnly}
            maxLength={2000}
            rows={2}
            style={{ ...inputStyle, resize: 'vertical' }}
          />
        </div>

        <div style={{ marginBottom: `${chrome.controlGapRem}rem` }}>
          <label
            htmlFor="template-edit-category"
            style={{
              display: 'block',
              marginBottom: '0.5rem',
              color: theme.text.secondary,
              fontSize: `${chrome.labelFontRem}rem`,
            }}
          >
            Catégorie
          </label>
          <input
            id="template-edit-category"
            data-testid="template-edit-category"
            type="text"
            value={category}
            onChange={(event) => {
              setCategory(event.target.value)
              scheduleTextSave({ category: event.target.value })
            }}
            onBlur={() => void saveNow()}
            readOnly={readOnly}
            maxLength={120}
            style={inputStyle}
          />
        </div>

        <div style={{ marginBottom: `${chrome.controlGapRem}rem` }}>
          <label
            htmlFor="template-edit-icon"
            style={{
              display: 'block',
              marginBottom: '0.5rem',
              color: theme.text.secondary,
              fontSize: `${chrome.labelFontRem}rem`,
            }}
          >
            Icône (emoji)
          </label>
          <input
            id="template-edit-icon"
            data-testid="template-edit-icon"
            type="text"
            value={icon}
            onChange={(event) => {
              setIcon(event.target.value)
              scheduleTextSave({ icon: event.target.value })
            }}
            onBlur={() => void saveNow()}
            readOnly={readOnly}
            maxLength={16}
            style={{
              ...inputStyle,
              width: '4rem',
              textAlign: 'center',
              fontSize: '1.5rem',
            }}
          />
        </div>

        <div style={{ marginBottom: `${chrome.controlGapRem}rem` }}>
          <label
            htmlFor="template-edit-instructions"
            style={{
              display: 'block',
              marginBottom: '0.5rem',
              color: theme.text.secondary,
              fontSize: `${chrome.labelFontRem}rem`,
            }}
          >
            Instructions
          </label>
          <textarea
            id="template-edit-instructions"
            data-testid="template-edit-instructions"
            value={instructions}
            onChange={(event) => {
              setInstructions(event.target.value)
              scheduleTextSave({ instructions: event.target.value })
            }}
            onBlur={() => void saveNow()}
            readOnly={readOnly}
            rows={4}
            style={{ ...inputStyle, resize: 'vertical' }}
          />
        </div>

        <div
          data-testid="template-edit-preview"
          style={{
            padding: chrome.cardPadding,
            backgroundColor: theme.background.secondary,
            borderRadius: `${redesignRadius.control}px`,
            marginBottom: `${chrome.controlGapRem}rem`,
          }}
        >
          <div
            style={{
              fontSize: `${type.smallFontRem}rem`,
              color: theme.text.secondary,
              marginBottom: '0.5rem',
            }}
          >
            Contexte et modèle (lecture seule)
          </div>
          <div
            style={{
              fontSize: `${type.bodyFontRem}rem`,
              color: theme.text.primary,
            }}
          >
            <div>
              Personnages :{' '}
              {preview.characters.length > 0 ? preview.characters.join(', ') : '—'}
            </div>
            <div>
              Lieux : {preview.locations.length > 0 ? preview.locations.join(', ') : '—'}
            </div>
            <div>Région : {preview.region || '—'}</div>
            <div>Modèle : {preview.llmModel || '—'}</div>
            {preview.llmProvider && <div>Fournisseur : {preview.llmProvider}</div>}
            {preview.contextSelections && (
              <div>
                Objets :{' '}
                {uniqueCount([
                  ...(preview.contextSelections.items_full || []),
                  ...(preview.contextSelections.items_excerpt || []),
                ])}
              </div>
            )}
          </div>
          {captureSnapshot && !readOnly && (
            <button
              type="button"
              data-testid="template-editor-replace-snapshot-btn"
              onClick={handleReplaceSnapshot}
              style={{
                marginTop: `${chrome.controlGapRem}rem`,
                minHeight: TOUCH_TARGET_MIN_PX,
                padding: chrome.buttonPadding,
                backgroundColor: theme.button.default.background,
                border: `1px solid ${theme.border.secondary}`,
                borderRadius: `${redesignRadius.control}px`,
                color: theme.button.default.color,
                cursor: 'pointer',
                fontSize: `${chrome.buttonFontRem}rem`,
                width: '100%',
              }}
            >
              Remplacer par la config actuelle
            </button>
          )}
        </div>

        {configuration.contextDroppingRules ? (
          <div
            data-testid="template-edit-context-dropping-rules"
            style={{ marginBottom: `${chrome.controlGapRem}rem` }}
          >
            <div
              style={{
                fontSize: `${type.smallFontRem}rem`,
                color: theme.text.secondary,
                marginBottom: '0.5rem',
              }}
            >
              Règles anti-context-dropping (copie locale, pas le fichier global)
            </div>
            {readOnly ? (
              <div style={{ fontSize: `${type.bodyFontRem}rem`, color: theme.text.primary }}>
                Profil : {configuration.contextDroppingRules.rules_profile}
              </div>
            ) : (
              <ContextDroppingRulesEditor
                persist={false}
                value={configuration.contextDroppingRules}
                onChange={handleRulesChange}
              />
            )}
          </div>
        ) : (
          <div
            data-testid="template-editor-rules-inherit"
            style={{
              marginBottom: `${chrome.controlGapRem}rem`,
              padding: chrome.cardPadding,
              backgroundColor: theme.background.secondary,
              borderRadius: `${redesignRadius.control}px`,
            }}
          >
            <div
              style={{
                fontSize: `${type.bodyFontRem}rem`,
                color: theme.text.secondary,
                marginBottom: `${chrome.controlGapRem}rem`,
              }}
            >
              Hérite des règles anti-drop globales (4.10).
              {!readOnly && ' Personnaliser enregistre une copie dans ce template.'}
            </div>
            {!readOnly && (
              <button
                type="button"
                data-testid="template-editor-customize-rules-btn"
                onClick={() => {
                  void handleCustomizeRules()
                }}
                disabled={rulesLoading}
                style={{
                  minHeight: TOUCH_TARGET_MIN_PX,
                  padding: chrome.buttonPadding,
                  backgroundColor: theme.button.default.background,
                  border: `1px solid ${theme.border.secondary}`,
                  borderRadius: `${redesignRadius.control}px`,
                  color: theme.button.default.color,
                  cursor: rulesLoading ? 'progress' : 'pointer',
                  fontSize: `${chrome.buttonFontRem}rem`,
                  width: '100%',
                }}
              >
                Personnaliser
              </button>
            )}
          </div>
        )}

        <div
          data-testid="template-editor-history"
          style={{
            marginBottom: `${chrome.controlGapRem}rem`,
            fontSize: `${chrome.labelFontRem}rem`,
            color: theme.text.secondary,
          }}
        >
          <div style={{ fontWeight: 600, marginBottom: '0.35rem', color: theme.text.primary }}>
            Historique
          </div>
          {(history ?? []).length === 0 ? (
            <div>Aucune entrée</div>
          ) : (
            (history ?? []).map((entry, index) => (
              <div key={`${entry.action}-${entry.at}-${index}`} data-testid="template-history-entry">
                {entry.action === 'created'
                  ? 'Créé'
                  : entry.action === 'restored'
                    ? 'Restauré'
                    : 'Modifié'}{' '}
                le {formatHistoryDate(entry.at)}
              </div>
            ))
          )}
          {versions.length > 0 ? (
            <div data-testid="template-versions" style={{ marginTop: '0.75rem' }}>
              <div style={{ fontWeight: 600, marginBottom: '0.35rem', color: theme.text.primary }}>
                Versions
              </div>
              {versions.map((version) => (
                <div
                  key={version.id}
                  data-testid={`template-version-${version.id}`}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    marginBottom: '0.35rem',
                  }}
                >
                  <span>
                    {version.name} — {formatHistoryDate(version.at)}
                  </span>
                  {!readOnly && (
                    <button
                      type="button"
                      data-testid={`template-version-restore-${version.id}`}
                      disabled={restoring}
                      onClick={() => {
                        void handleRestore(version.id)
                      }}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: redesignAccent.text,
                        cursor: restoring ? 'progress' : 'pointer',
                        minHeight: isNarrow ? TOUCH_TARGET_MIN_PX : undefined,
                      }}
                    >
                      Restaurer
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : null}
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: `${chrome.controlGapRem}rem`,
            justifyContent: 'space-between',
          }}
        >
          {readOnly ? (
            <span style={saveStateStyle}>LECTURE SEULE · INVITÉ</span>
          ) : (
            <span role="status" data-testid="template-editor-save-state" style={saveStateStyle}>
              <span
                aria-hidden="true"
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 99,
                  background:
                    saveState.status === 'error'
                      ? redesignState.error
                      : saveState.status === 'saving'
                        ? redesignAccent.base
                        : redesignState.ok,
                }}
              />
              {settingsSaveLabel(saveState)}
            </span>
          )}
          <button
            type="button"
            data-testid="template-editor-close-btn"
            onClick={handleClose}
            style={{
              minHeight: isNarrow ? TOUCH_TARGET_MIN_PX : undefined,
              padding: chrome.buttonPadding,
              backgroundColor: 'transparent',
              border: `1px solid ${theme.border.primary}`,
              borderRadius: `${redesignRadius.control}px`,
              color: theme.text.primary,
              cursor: 'pointer',
              fontSize: `${chrome.buttonFontRem}rem`,
              flex: isNarrow ? '1 1 auto' : undefined,
            }}
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  )
}
