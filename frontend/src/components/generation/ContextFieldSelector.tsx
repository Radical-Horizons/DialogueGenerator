/**
 * Composant pour sélectionner les champs de contexte à inclure.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useContextConfigStore } from '../../store/contextConfigStore'
import { RetryNotice } from '../shared/RetryNotice'
import { theme } from '../../theme'
import { isEnabledFlag } from '../../utils/contextFields'
import { useFieldHelp } from '../help/useFieldHelp'
import { ContextFieldLegend, ContextFieldRow } from './ContextFieldRow'
import { buildFieldTree, fieldsOfTab, filterFieldTree } from './contextFieldTree'
import { ContextUniqueFields } from './ContextUniqueFields'

export interface ContextFieldSelectorProps {
  elementType: string
  /** Vrai : onglet Métadonnées ; faux : onglet Contexte, où un champ essentiel reste coché. */
  showOnlyEssential?: boolean
}

const LEGEND_HELP = { name: 'marques des champs', content: <ContextFieldLegend /> }

export function ContextFieldSelector({
  elementType,
  showOnlyEssential = false,
}: ContextFieldSelectorProps) {
  const {
    availableFields,
    uniqueFieldsByItem,
    fieldConfigs,
    suggestions,
    toggleField,
    detectFields,
    isLoading,
    fieldErrors,
  } = useContextConfigStore()
  const error = fieldErrors[elementType]

  const [searchQuery, setSearchQuery] = useState('')
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(new Set())

  // Charger les champs au montage
  useEffect(() => {
    if (!availableFields[elementType] || Object.keys(availableFields[elementType]).length === 0) {
      detectFields(elementType).catch(console.error)
    }
  }, [elementType, availableFields, detectFields])

  const visibleFields = useMemo(
    () => fieldsOfTab(availableFields[elementType] ?? {}, showOnlyEssential),
    [availableFields, elementType, showOnlyEssential],
  )
  const fieldTree = useMemo(() => buildFieldTree(visibleFields), [visibleFields])
  const filteredTree = useMemo(() => filterFieldTree(fieldTree, searchQuery), [fieldTree, searchQuery])

  const selectedFields = useMemo(() => fieldConfigs[elementType] ?? [], [elementType, fieldConfigs])
  const suggestedFields = useMemo(() => suggestions[elementType] ?? [], [elementType, suggestions])

  // La désélection des champs essentiels se décide dans `toggleField` du store.
  const toggle = useCallback((path: string) => toggleField(elementType, path), [elementType, toggleField])

  const toggleExpanded = useCallback((path: string) => {
    setExpandedPaths(prev => {
      const next = new Set(prev)
      if (next.has(path)) {
        next.delete(path)
      } else {
        next.add(path)
      }
      return next
    })
  }, [])

  const legend = useFieldHelp(LEGEND_HELP)

  if (error) {
    return (
      <RetryNotice
        message={error}
        onRetry={() => void detectFields(elementType).catch(console.error)}
        busy={isLoading}
        style={{ padding: '1rem' }}
      />
    )
  }

  if (isLoading) {
    return (
      <div style={{ padding: '1rem', textAlign: 'center', color: theme.text.secondary }}>
        Détection des champs en cours…
      </div>
    )
  }

  const visiblePaths = Object.keys(visibleFields)
  const selectedCount = visiblePaths.filter(
    (path) =>
      (!showOnlyEssential && isEnabledFlag(visibleFields[path].is_essential)) || selectedFields.includes(path),
  ).length
  const uniqueFields = uniqueFieldsByItem?.[elementType] ?? {}

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ marginBottom: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: '0.5rem' }}>
          <input
            type="text"
            placeholder="Rechercher un champ…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              flex: 1,
              padding: '0.5rem',
              border: `1px solid ${theme.input.border}`,
              borderRadius: '4px',
              backgroundColor: theme.input.background,
              color: theme.input.color,
            }}
          />
          {legend.button}
        </div>
        {legend.note && <div style={{ marginBottom: 9 }}>{legend.note}</div>}
        <div
          style={{
            fontSize: '0.85rem',
            color: theme.text.secondary,
          }}
        >
          {selectedCount} / {visiblePaths.length} champs sélectionnés
        </div>
      </div>

      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '0.5rem',
          border: `1px solid ${theme.border.primary}`,
          borderRadius: '4px',
          backgroundColor: theme.background.panel,
        }}
      >
        {filteredTree.length === 0 ? (
          <div style={{ padding: '1rem', textAlign: 'center', color: theme.text.secondary }}>
            {visiblePaths.length === 0
              ? 'Aucun champ détecté. Cliquer sur « Détecter automatiquement tous les champs ».'
              : 'Aucun champ ne correspond à la recherche.'}
          </div>
        ) : (
          filteredTree.map((node) => (
            <ContextFieldRow
              key={node.path}
              node={node}
              lockEssential={!showOnlyEssential}
              selectedFields={selectedFields}
              suggestedFields={suggestedFields}
              expandedPaths={expandedPaths}
              onExpand={toggleExpanded}
              onToggle={toggle}
            />
          ))
        )}

        {Object.keys(uniqueFields).length > 0 && (
          <ContextUniqueFields fieldsByItem={uniqueFields} selectedFields={selectedFields} onToggle={toggle} />
        )}
      </div>
    </div>
  )
}
