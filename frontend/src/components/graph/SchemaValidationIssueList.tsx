/**
 * Erreurs ou avertissements du schéma Unity (Story 5.3 / FR51) : la seule liste, pour Santé, Actions
 * et l'Accueil. Une erreur liée à une réplique porte « aller à » ; les autres, leur phrase seule.
 */
import { theme } from '../../theme'
import { popoverLinkStyle } from '../scene/shell/statusBarStyles'
import type { SchemaValidationIssue } from '../../types/graph'

interface SchemaValidationIssueListProps {
  title?: string
  issues: SchemaValidationIssue[]
  variant: 'error' | 'warning'
  /** Ouvre la réplique de l'erreur. */
  onReveal?: (issue: SchemaValidationIssue) => void
  /** Ce qui porte l'erreur : titre de la réplique, ou de la scène à l'Accueil. */
  whereOf?: (issue: SchemaValidationIssue) => string | null
  /** Au-delà : « … et 3 autres ». */
  max?: number
  testIdPrefix: string
}

export function SchemaValidationIssueList({
  title,
  issues,
  variant,
  onReveal,
  whereOf,
  max = Infinity,
  testIdPrefix,
}: SchemaValidationIssueListProps) {
  if (issues.length === 0) return null
  const hidden = issues.length - max

  return (
    <section data-testid={`${testIdPrefix}-section`} style={{ marginTop: 8 }}>
      {title && (
        <p
          data-testid={`${testIdPrefix}-summary`}
          style={{ margin: '0 0 4px', fontSize: '0.82rem', fontWeight: 600, color: theme.text.primary }}
        >
          {title}
        </p>
      )}
      <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.82rem', lineHeight: 1.45 }}>
        {issues.slice(0, max).map((issue, idx) => {
          const where = whereOf?.(issue)
          return (
            <li
              key={`${issue.code}-${idx}`}
              data-testid={`${testIdPrefix}-item`}
              style={{ marginBottom: 6, color: variant === 'error' ? theme.text.primary : theme.text.secondary }}
            >
              <span style={{ display: 'flex', gap: 9, alignItems: 'baseline' }}>
                <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                  {issue.message}
                  {where && <span style={{ display: 'block', color: theme.text.secondary }}>{where}</span>}
                </span>
                {onReveal && issue.node_id && (
                  <button
                    type="button"
                    aria-label={`aller à ${where ? `« ${where} »` : 'la réplique'} — ${issue.message}`}
                    style={popoverLinkStyle}
                    onClick={() => onReveal(issue)}
                  >
                    aller à
                  </button>
                )}
              </span>
            </li>
          )
        })}
        {hidden > 0 && <li>{`… et ${hidden} autre${hidden > 1 ? 's' : ''}`}</li>}
      </ul>
    </section>
  )
}
