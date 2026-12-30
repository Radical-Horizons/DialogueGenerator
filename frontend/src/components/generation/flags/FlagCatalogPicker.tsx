import { useMemo, useState } from 'react'
import { FLAG_SCOPE_FILTERS, FLAG_SEMANTIC_FILTERS } from '../../../constants/flagCatalogSemantics'
import { theme } from '../../../theme'
import type { DialogueFlagBinding } from '../../../types/dialogueFlags'
import type { FlagDefinition } from '../../../types/flags'
import { bindingForFlag } from '../../../utils/dialogueFlagBindings'
import { comparableText } from '../../../utils/textFolding'
import { InactiveAction } from '../../shared/InactiveAction'
import { flagTypeLabel } from './flagTypeLabel'

/** Le catalogue compte un millier de flags : la recherche mène aux autres. */
const MAX_ROWS = 60

/** Recherche dans le catalogue des flags ; « Ajouter » lie le flag à la scène. */
export function FlagCatalogPicker({
  flags,
  onAdd,
}: {
  flags: FlagDefinition[]
  onAdd: (binding: DialogueFlagBinding) => void
}) {
  const [query, setQuery] = useState('')
  const [semanticType, setSemanticType] = useState('')
  const [scope, setScope] = useState('')

  const found = useMemo(() => {
    const searched = comparableText(query)
    return flags
      .filter(
        (flag) =>
          (!semanticType || flag.semanticType === semanticType) &&
          (!scope || flag.scope?.toLowerCase() === scope) &&
          [flag.id, flag.label, flag.description ?? '', ...flag.tags].some((text) =>
            comparableText(text).includes(searched),
          ),
      )
      .sort((a, b) => a.label.localeCompare(b.label, 'fr'))
  }, [flags, semanticType, scope, query])

  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
        <input
          type="search"
          placeholder="Rechercher un flag…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Rechercher un flag"
          style={{ flex: '1 1 160px', minWidth: 140, padding: '0.35rem 0.5rem' }}
        />
        <CatalogFilter
          label="Type"
          ariaLabel="Filtrer par type"
          allLabel="(tous)"
          options={FLAG_SEMANTIC_FILTERS}
          value={semanticType}
          onChange={setSemanticType}
        />
        <CatalogFilter
          label="Portée"
          ariaLabel="Filtrer par portée"
          allLabel="(toutes)"
          options={FLAG_SCOPE_FILTERS}
          value={scope}
          onChange={setScope}
        />
      </div>
      <div
        style={{
          maxHeight: 180,
          overflowY: 'auto',
          border: `1px solid ${theme.border.primary}`,
          borderRadius: 4,
          marginBottom: '0.75rem',
          fontSize: '0.85rem',
        }}
      >
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ backgroundColor: theme.background.secondary }}>
              <th style={{ textAlign: 'left', padding: '0.35rem' }}>Flag</th>
              <th style={{ textAlign: 'left', padding: '0.35rem' }}>Type</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {found.slice(0, MAX_ROWS).map((flag) => {
              const binding = bindingForFlag(flag)
              return (
                <tr key={flag.id}>
                  <td style={{ padding: '0.35rem' }}>
                    <strong>{flag.label}</strong>
                    <div style={{ color: theme.text.secondary, fontFamily: 'monospace', fontSize: '0.75rem' }}>
                      {flag.id}
                    </div>
                  </td>
                  <td style={{ padding: '0.35rem' }}>{flagTypeLabel(flag.semanticType ?? flag.type)}</td>
                  <td style={{ padding: '0.35rem', textAlign: 'right' }}>
                    <InactiveAction
                      reason={binding ? null : 'Type de flag non pris en charge (vrai/faux, compteur ou états seulement).'}
                    >
                      <button type="button" onClick={() => binding && onAdd(binding)}>
                        Ajouter
                      </button>
                    </InactiveAction>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {found.length > MAX_ROWS && (
          <p style={{ margin: 0, padding: '0.35rem', color: theme.text.secondary }}>
            {MAX_ROWS} flags affichés sur {found.length} : affiner la recherche.
          </p>
        )}
      </div>
    </>
  )
}

function CatalogFilter({
  label,
  ariaLabel,
  allLabel,
  options,
  value,
  onChange,
}: {
  label: string
  ariaLabel: string
  allLabel: string
  options: readonly string[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <label style={{ color: theme.text.secondary, fontSize: '0.85rem' }}>
      {label}{' '}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={ariaLabel}
        style={{ marginLeft: '0.35rem' }}
      >
        <option value="">{allLabel}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {flagTypeLabel(option)}
          </option>
        ))}
      </select>
    </label>
  )
}
