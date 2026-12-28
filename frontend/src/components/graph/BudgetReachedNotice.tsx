/**
 * Budget mensuel atteint (board `Etats` 03, story 20.10) : bloqué avant l'appel, jamais après.
 * Dit en place, avec le plafond, la date de reprise et qui peut le changer : l'administrateur, par
 * les réglages du budget (`/reglages?section=modeles`, story 20.27). L'écriture à la main continue.
 */
import { Link } from 'react-router-dom'
import { formatCost } from '../../utils/formatCurrency'
import { redesignAccent, redesignFont, redesignState, redesignText } from '../../theme/redesignTokens'
import { nextBudgetResetMonth } from '../../utils/budgetReached'
import { settingsHref } from '../../utils/settingsModel'
import { selectIsActiveAdmin } from '../../store/authSelectors'
import { useAuthStore } from '../../store/authStore'
import { useScenePhone } from '../../hooks/useSceneBinderLayout'
import { SCENE_TOUCH_TARGET_PX } from '../scene/shell/binderStyles'

const mono = { fontFamily: redesignFont.mono, fontSize: '11px' } as const

export function BudgetReachedNotice({
  quota,
  now = new Date(),
  announced = false,
}: {
  quota: number
  /** Le refus qui l'affiche est déjà annoncé (génération, lot) : la note n'est pas lue en plus. */
  announced?: boolean
  now?: Date
}) {
  // Au téléphone, le lien se touche : 44 px de haut (story 20.18 lot A).
  const phone = useScenePhone()
  const canChange = useAuthStore(selectIsActiveAdmin)
  return (
    <div data-testid="budget-reached" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
      <div role={announced ? undefined : 'status'} style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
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
        <span style={mono}>1</span>er {nextBudgetResetMonth(now)}.{' '}
        {canChange ? (
          <>
            Le changer dans les{' '}
            <Link
              to={settingsHref('modeles')}
              style={{
                font: 'inherit',
                color: redesignAccent.text,
                ...(phone ? { display: 'inline-flex', alignItems: 'center', minHeight: SCENE_TOUCH_TARGET_PX } : {}),
              }}
            >
              réglages du budget
            </Link>
            .
          </>
        ) : (
          'Seul l’administrateur peut le changer.'
        )}
      </p>
    </div>
  )
}
