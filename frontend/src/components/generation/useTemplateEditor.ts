/**
 * Brouillon d'un template et son enregistrement (« jamais de bouton Sauvegarder ») : les textes
 * 800 ms après la dernière frappe et au blur, les règles et « Restaurer » au changement, la
 * fermeture envoie ce qui reste. Un seul envoi à la fois ; un nom vide n'est jamais envoyé.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { getContextDroppingRules } from '../../api/graph'
import { listTemplateVersionsApi, restoreTemplateVersionApi } from '../../api/templates'
import { selectIsGuest } from '../../store/authSelectors'
import { useAuthStore } from '../../store/authStore'
import { useTemplateStore } from '../../store/templateStore'
import { getErrorMessage } from '../../types/errors'
import type { ContextDroppingRules } from '../../types/graph'
import type {
  Template,
  TemplateConfiguration,
  TemplateUpdate,
  TemplateVersionSummary,
} from '../../types/template'
import { DEFAULT_CONTEXT_DROPPING_RULES } from '../../utils/contextDroppingOverlay'
import type { SettingsSaveState } from '../../utils/settingsModel'
import { useToast } from '../shared'

export const TEMPLATE_TEXT_SAVE_DELAY_MS = 800
export const TEMPLATE_NAME_REQUIRED = 'Le nom ne peut pas être vide : rien n’est enregistré.'
export const TEMPLATE_GUEST_TEXT = 'Lecture seule : un invité consulte ce template sans le modifier.'

export interface TemplateDraft {
  name: string
  description: string
  category: string
  icon: string
  instructions: string
  configuration: TemplateConfiguration
}

function draftFromTemplate(template: Template): TemplateDraft {
  return {
    name: template.name,
    description: template.description,
    category: template.category || 'Général',
    icon: template.icon || '📋',
    instructions: template.configuration.instructions || '',
    configuration: template.configuration,
  }
}

function buildUpdate(draft: TemplateDraft): TemplateUpdate {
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

export type TemplateEditor = ReturnType<typeof useTemplateEditor>

export function useTemplateEditor({
  isOpen,
  template,
  onClose,
  onSaved,
}: {
  isOpen: boolean
  template: Template | null
  onClose: () => void
  onSaved?: () => void
}) {
  const toast = useToast()
  const updateTemplate = useTemplateStore((state) => state.updateTemplate)
  const loadTemplates = useTemplateStore((state) => state.loadTemplates)
  const readOnly = useAuthStore(selectIsGuest)

  const [draft, setDraft] = useState<TemplateDraft | null>(null)
  const [history, setHistory] = useState<Template['history']>([])
  const [rulesLoading, setRulesLoading] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const [versions, setVersions] = useState<TemplateVersionSummary[]>([])
  const [saveState, setSaveState] = useState<SettingsSaveState>({ status: 'idle' })
  const [nameError, setNameError] = useState(false)

  // Lus par le minuteur, le blur, « Fermer » et le démontage : toujours la dernière saisie.
  const draftRef = useRef<TemplateDraft | null>(null)
  const savedKeyRef = useRef('')
  /** Dernier avertissement montré depuis l'ouverture. */
  const shownWarningRef = useRef('')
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
    shownWarningRef.current = ''
    setDraft(draft)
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
        // Un nom absent du GDD reste dans le template : le même avertissement ne se dit qu'une fois.
        const warning = warnings.join(' · ')
        if (warning && warning !== shownWarningRef.current) callbacksRef.current.toast(warning, 'warning')
        shownWarningRef.current = warning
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

  const updateDraft = (patch: Partial<TemplateDraft>) => {
    if (!draftRef.current) return
    draftRef.current = { ...draftRef.current, ...patch }
    setDraft(draftRef.current)
  }

  /** Champ de texte : 800 ms après la dernière frappe (et au blur, voir `onBlur`). */
  const changeText = (patch: Partial<TemplateDraft>) => {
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

  /** Les règles s'enregistrent au changement. */
  const changeRules = (contextDroppingRules: ContextDroppingRules) => {
    if (!draftRef.current) return
    updateDraft({ configuration: { ...draftRef.current.configuration, contextDroppingRules } })
    void saveNow()
  }

  const close = useCallback(() => {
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

  /** « Personnaliser » : copie des règles globales dans le template, ou des règles par défaut si elles manquent. */
  const customizeRules = async () => {
    if (rulesLoading) return
    setRulesLoading(true)
    let rules: ContextDroppingRules
    try {
      rules = await getContextDroppingRules()
    } catch {
      rules = DEFAULT_CONTEXT_DROPPING_RULES
    } finally {
      setRulesLoading(false)
    }
    changeRules(rules)
  }

  const restore = async (versionId: string) => {
    if (!templateId || restoringRef.current || readOnly) return
    // La version restaurée l'emporte sur une frappe pas encore partie ; l'envoi en vol finit
    // d'abord, sinon il réécrirait sa copie après la restauration.
    clearTimer()
    queuedRef.current = false
    restoringRef.current = true
    setRestoring(true)
    setSaveState({ status: 'saving' })
    try {
      await inFlightPromiseRef.current
      const { warnings, ...restored } = await restoreTemplateVersionApi(templateId, versionId)
      resetFrom(restored)
      setSaveState({ status: 'saved', at: new Date() })
      toast(warnings.length > 0 ? `Version restaurée · ${warnings.join(' · ')}` : 'Version restaurée', warnings.length > 0 ? 'warning' : 'success')
      onSaved?.()
      void loadTemplates?.()
      refreshVersions(templateId)
    } catch (error) {
      setSaveState({ status: 'error', reason: getErrorMessage(error) })
      toast('Restauration impossible', 'error')
    } finally {
      restoringRef.current = false
      setRestoring(false)
    }
  }

  return {
    readOnly,
    draft,
    nameError,
    saveState,
    history,
    versions,
    rulesLoading,
    restoring,
    changeText,
    saveNow,
    changeRules,
    customizeRules,
    restore,
    close,
  }
}
