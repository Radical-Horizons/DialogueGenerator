/**
 * Budget LLM des Réglages (story 20.27) : quota, dépense et reste du mois. L'administrateur change
 * ici le sien (`QuotaField`), ceux des autres dans Administration ; un auteur ne fait que lire.
 */
import { useEffect, useState } from 'react'
import { getBudget, updateBudget, type BudgetResponse } from '../../api/costs'
import { selectIsActiveAdmin } from '../../store/authSelectors'
import { useAuthStore } from '../../store/authStore'
import { theme } from '../../theme'
import { getErrorMessage } from '../../types/errors'
import { formatCost, formatPercent } from '../../utils/formatCurrency'
import {
  redesignFont,
  redesignHairline,
  redesignMonoLabelStyle,
  redesignRadius,
  redesignSpacing,
  redesignState,
  redesignText,
} from '../../theme/redesignTokens'
import type { SettingsSaveState } from '../../utils/settingsModel'
import { QuotaField } from './QuotaField'

interface BudgetSettingsProps {
  onSaveStateChange?: (state: SettingsSaveState) => void
}

export function BudgetSettings({ onSaveStateChange }: BudgetSettingsProps) {
  const canChange = useAuthStore(selectIsActiveAdmin)
  const [budget, setBudget] = useState<BudgetResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    getBudget()
      .then((loaded) => {
        if (alive) setBudget(loaded)
      })
      .catch((err: unknown) => {
        if (alive) setLoadError(getErrorMessage(err))
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [])

  // Le budget est tenu en dollars côté backend (`DEFAULT_MONTHLY_LLM_QUOTA_USD`).
  const formatUsd = (cost: number) => formatCost(cost, 'USD')

  if (loading) {
    return <div style={{ color: redesignText.label }}>Chargement du budget…</div>
  }

  return (
    <div>
      {loadError && (
        <div
          role="alert"
          style={{
            padding: redesignSpacing.sm,
            marginBottom: redesignSpacing.md,
            backgroundColor: redesignState.errorTint,
            border: `1px solid ${theme.state.error.color}`,
            borderRadius: redesignRadius.control,
            color: theme.state.error.color,
          }}
        >
          Erreur : {loadError}
        </div>
      )}

      {budget && (
        <>
          {/* Filets + valeurs mono : aucun chiffre en sans-serif (invariant refonte). */}
          <dl
            style={{
              margin: 0,
              marginBottom: redesignSpacing.lg,
              borderTop: `1px solid ${redesignHairline.standard}`,
            }}
          >
            {[
              { label: 'Budget mensuel', value: formatUsd(budget.quota) },
              {
                label: 'Dépensé',
                value: `${formatUsd(budget.amount)} · ${formatPercent(budget.percentage)}`,
              },
              { label: 'Restant', value: formatUsd(budget.remaining) },
            ].map((row) => (
              <div
                key={row.label}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'baseline',
                  gap: redesignSpacing.md,
                  padding: `${redesignSpacing.sm}px 0`,
                  borderBottom: `1px solid ${redesignHairline.standard}`,
                }}
              >
                <dt style={{ ...redesignMonoLabelStyle, fontSize: '10px', color: redesignText.label }}>
                  {row.label}
                </dt>
                <dd
                  style={{
                    margin: 0,
                    fontFamily: redesignFont.mono,
                    fontSize: '12px',
                    color: redesignText.strong,
                  }}
                >
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>

          {canChange ? (
            <QuotaField
              label="Quota mensuel (USD)"
              hint="Plafond mensuel de vos appels LLM. Il s'enregistre seul."
              initialQuota={budget.quota}
              save={updateBudget}
              onSaved={setBudget}
              onSaveStateChange={onSaveStateChange}
            />
          ) : (
            <p style={{ margin: 0, fontSize: '12px', color: redesignText.muted }}>
              Seul l&apos;administrateur peut changer ce plafond.
            </p>
          )}
        </>
      )}
    </div>
  )
}
