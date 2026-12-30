/**
 * Liste détaillée des fiches non utilisées (FR44).
 */
import { theme } from '../../theme'
import type { ContextDroppingCaseItem } from '../../types/graph'
import { InactiveAction } from '../shared/InactiveAction'
import { CASE_KIND_LABEL } from './contextDroppingLabels'

export function GraphContextDroppingCaseList({
  cases,
  onJumpCase,
}: {
  cases: ContextDroppingCaseItem[]
  onJumpCase: (c: ContextDroppingCaseItem) => void
}) {
  if (!cases.length) return null
  return (
    <ul
      data-testid="graph-context-dropping-cases"
      aria-labelledby="context-dropping-title"
      style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.82rem' }}
    >
      {cases.slice(0, 60).map((c, i) => (
        <li key={`${c.context_label}-${i}`} style={{ marginBottom: 8 }}>
          <InactiveAction reason={c.node_id ? null : 'Cas général : aucune réplique liée.'}>
            <button
              type="button"
              data-testid="graph-context-dropping-jump"
              onClick={() => onJumpCase(c)}
              style={{
                display: 'block',
                textAlign: 'left',
                width: '100%',
                background: 'transparent',
                border: 'none',
                color: c.node_id ? theme.border.focus : theme.text.secondary,
                cursor: c.node_id ? 'pointer' : 'default',
                padding: 0,
                fontSize: '0.82rem',
              }}
            >
              [{CASE_KIND_LABEL[c.kind] ?? c.kind}] {c.node_display_id ?? c.node_id ?? '—'} — {c.context_label}
            </button>
          </InactiveAction>
          <span style={{ color: theme.text.secondary }}>{c.suggestion}</span>
        </li>
      ))}
    </ul>
  )
}
