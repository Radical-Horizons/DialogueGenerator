/**
 * Panneau « Variables et flags » du dialogue courant (Story 9.1 FR89).
 */
import { useMemo } from 'react'
import { useFlagCatalog } from '../../hooks/useFlagCatalog'
import { useGraphStore } from '../../store/graphStore'
import { theme } from '../../theme'
import { computeDialogueFlagThresholdWarnings } from '../../utils/dialogueFlagThresholdWarnings'
import { FlagBindingRow } from './flags/FlagBindingRow'
import { FlagCatalogPicker } from './flags/FlagCatalogPicker'

export function DialogueFlagsPanel({ readOnly = false }: { readOnly?: boolean }) {
  const bindings = useGraphStore((s) => s.dialogueFlagBindings)
  const upsertBinding = useGraphStore((s) => s.upsertDialogueFlagBinding)
  const removeBinding = useGraphStore((s) => s.removeDialogueFlagBinding)

  const { flags, status } = useFlagCatalog()
  const flagById = useMemo(() => new Map(flags.map((flag) => [flag.id, flag])), [flags])
  const warnings = useMemo(() => computeDialogueFlagThresholdWarnings(bindings, flags), [bindings, flags])

  return (
    <section style={{ marginBottom: '1rem' }} aria-label="Variables et flags du dialogue">
      <h3 style={{ color: theme.text.primary, fontSize: '1rem', marginBottom: '0.5rem' }}>
        Variables et flags
      </h3>
      <p style={{ color: theme.text.secondary, fontSize: '0.85rem', marginBottom: '0.75rem' }}>
        {readOnly
          ? 'Lecture seule — liaisons persistées avec le document dialogue.'
          : 'Catalogue filtrable — liaisons persistées avec le document dialogue.'}
      </p>
      {status === 'error' && (
        <div role="alert" style={{ color: theme.state.error.color, marginBottom: '0.5rem' }}>
          Catalogue des flags injoignable. Les liaisons du dialogue restent modifiables.
        </div>
      )}
      {warnings.length > 0 && (
        <div
          role="status"
          aria-live="polite"
          style={{
            marginBottom: '0.75rem',
            padding: '0.5rem 0.75rem',
            borderRadius: 4,
            border: `1px solid ${theme.state.warning.border}`,
            backgroundColor: theme.state.warning.background,
            color: theme.text.primary,
            fontSize: '0.85rem',
          }}
        >
          {warnings.map((w) => (
            <div key={w}>{w}</div>
          ))}
        </div>
      )}
      {!readOnly && <FlagCatalogPicker flags={flags} onAdd={upsertBinding} />}
      <div>
        <h4 style={{ fontSize: '0.9rem', marginBottom: '0.35rem' }}>Liaisons du dialogue</h4>
        {bindings.length === 0 ? (
          <div style={{ color: theme.text.secondary, fontStyle: 'italic', fontSize: '0.85rem' }}>
            {readOnly
              ? 'Aucune liaison.'
              : 'Aucune liaison. Ajoutez des flags depuis le catalogue ci-dessus.'}
          </div>
        ) : (
          <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {bindings.map((binding) => (
              <FlagBindingRow
                key={binding.flagId}
                binding={binding}
                flag={flagById.get(binding.flagId)}
                readOnly={readOnly}
                onChange={upsertBinding}
                onRemove={removeBinding}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
