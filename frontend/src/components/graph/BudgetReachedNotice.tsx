/**
 * Budget mensuel atteint (board `Etats` 03, story 20.10) : bloqué avant l'appel, jamais après.
 * Le panneau de génération le dit en place, avec le plafond, la date de reprise et le lien vers
 * les réglages du budget ; l'écriture à la main continue.
 */
import { formatCost } from '../../utils/formatCurrency'
import { redesignAccent, redesignFont, redesignState, redesignText } from '../../theme/redesignTokens'
import { nextBudgetResetMonth } from '../../utils/budgetReached'

const mono = { fontFamily: redesignFont.mono, fontSize: '11px' } as const

export function BudgetReachedNotice({
  quota,
  onOpenSettings,
  now = new Date(),
}: {
  quota: number
  /** Ouvre les Réglages sur l'onglet du budget. */
  onOpenSettings: () => void
  now?: Date
}) {
  return (
    <div data-testid="budget-reached" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
      <div role="status" style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
        <span
          style={{
            fontFamily: redesignFont.mono,
            fontSize: '10px',
            letterSpacing: '0.06em',
            color: redesignState.pending,
            whiteSpace: 'nowrap',
          }}
        >
          BUDGET MENSUEL ATTEINT · 100 %
        </span>
        <span aria-hidden="true" style={{ height: 2, borderRadius: 2, background: redesignState.pending, opacity: 0.85 }} />
      </div>
      <p style={{ margin: 0, fontSize: '12.5px', lineHeight: 1.5, color: redesignText.secondary }}>
        Plafond de <span style={mono}>{formatCost(quota, 'USD')}</span> consommé : aucun appel avant le{' '}
        <span style={mono}>1</span>er {nextBudgetResetMonth(now)}. Le changer dans les{' '}
        <button
          type="button"
          onClick={onOpenSettings}
          style={{
            border: 'none',
            background: 'transparent',
            padding: 0,
            font: 'inherit',
            color: redesignAccent.text,
            cursor: 'pointer',
          }}
        >
          réglages du budget
        </button>
        .
      </p>
    </div>
  )
}
