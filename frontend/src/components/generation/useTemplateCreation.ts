import { useEffect, useState } from 'react'
import { getContextDroppingRules } from '../../api/graph'
import { useTemplateStore } from '../../store/templateStore'
import { failureMessage } from '../../types/errors'
import type { ContextDroppingRules } from '../../types/graph'
import type { TemplateConfiguration } from '../../types/template'
import { DEFAULT_CONTEXT_DROPPING_RULES } from '../../utils/contextDroppingOverlay'
import { useToast } from '../shared'

const DEFAULT_CATEGORY = 'Général'
/** Champ exigé par le serveur, plus affiché. */
const DEFAULT_ICON = '📋'

const EMPTY_FIELDS = { name: '', description: '', category: DEFAULT_CATEGORY }
export type TemplateCreationFields = typeof EMPTY_FIELDS

/**
 * Formulaire de création : trois champs, plus une copie des règles anti-context-dropping, celles
 * du snapshot ou les règles globales. Tant que ces dernières ne sont pas lues, rien ne se crée :
 * le template emporterait les règles par défaut à leur place.
 */
export function useTemplateCreation(snapshot: TemplateConfiguration, onClose: () => void) {
  const toast = useToast()
  const createTemplate = useTemplateStore((state) => state.createTemplate)
  const [fields, setFields] = useState(EMPTY_FIELDS)
  const [editedRules, setEditedRules] = useState<ContextDroppingRules | null>(null)
  const [inheritedRules, setInheritedRules] = useState(snapshot.contextDroppingRules ?? null)
  const [isCreating, setIsCreating] = useState(false)
  const rules = editedRules ?? inheritedRules ?? DEFAULT_CONTEXT_DROPPING_RULES

  useEffect(() => {
    if (inheritedRules) return
    let cancelled = false
    void getContextDroppingRules()
      .catch(() => DEFAULT_CONTEXT_DROPPING_RULES)
      .then((globalRules) => {
        if (!cancelled) setInheritedRules(globalRules)
      })
    return () => {
      cancelled = true
    }
  }, [inheritedRules])

  const create = async () => {
    setIsCreating(true)
    try {
      const { warnings } = await createTemplate({
        name: fields.name.trim(),
        description: fields.description.trim(),
        category: fields.category.trim() || DEFAULT_CATEGORY,
        icon: DEFAULT_ICON,
        configuration: { ...snapshot, contextDroppingRules: rules },
      })
      if (warnings.length > 0) {
        toast(warnings.join(' · '), 'warning')
      } else {
        toast('Template créé', 'success')
      }
      onClose()
    } catch (error) {
      toast(failureMessage('Template non créé', error), 'error')
    } finally {
      setIsCreating(false)
    }
  }

  return {
    fields,
    changeFields: (change: Partial<TemplateCreationFields>) => setFields((current) => ({ ...current, ...change })),
    rules,
    changeRules: setEditedRules,
    isCreating,
    canCreate: fields.name.trim() !== '' && inheritedRules !== null && !isCreating,
    create,
  }
}
