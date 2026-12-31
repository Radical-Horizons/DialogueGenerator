/**
 * Budget LLM des Réglages (story 20.27) : quota, dépense et reste du mois. L'administrateur change
 * ici celui de l'équipe et le sien, ceux des autres dans Administration ; un auteur ne fait que lire.
 */
import { useEffect, useState } from 'react'
import { getBudget, updateBudget, updateTeamQuota, type BudgetResponse } from '../../api/costs'
import { selectIsActiveAdmin } from '../../store/authSelectors'
import { AdminOnlyNote } from '../shared/AdminOnlyNote'
import { RetryNotice } from '../shared/RetryNotice'
import { useAuthStore } from '../../store/authStore'
import { failureMessage } from '../../types/errors'
import { formatCost, formatPercent } from '../../utils/formatCurrency'
import {
  redesignFont,
  redesignHairline,
  redesignMonoLabelStyle,
  redesignSpacing,
  redesignText,
} from '../../theme/redesignTokens'
import type { SettingsSaveState } from '../../utils/settingsModel'
import { OwnQuotaField } from './OwnQuotaField'
import { QuotaField } from './QuotaField'

interface BudgetSettingsProps {
  onSaveStateChange?: (state: SettingsSaveState) => void
}

async function saveTeamQuota(quota: number) {
  const budget = await updateTeamQuota(quota)
  return { quota: budget.team_quota, budget }
}

export function BudgetSettings({ onSaveStateChange }: BudgetSettingsProps) {
  const canChange = useAuthStore(selectIsActiveAdmin)
  const [budget, setBudget] = useState<BudgetResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let alive = true
    setLoading(true)
    getBudget()
      .then((loaded) => {
        if (!alive) return
        setBudget(loaded)
        setLoadError(null)
      })
      .catch((err: unknown) => {
        if (alive) setLoadError(failureMessage('Budget illisible', err))
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [attempt])

  // Le budget est tenu en dollars côté backend (`DEFAULT_MONTHLY_LLM_QUOTA_USD`).
  const formatUsd = (cost: number) => formatCost(cost, 'USD')

  if (loading && !loadError) {
    return <div style={{ color: redesignText.label }}>Chargement du budget…</div>
  }

  return (
    <div>
      {loadError && (
        <RetryNotice
          message={loadError}
          onRetry={() => setAttempt((n) => n + 1)}
          busy={loading}
          style={{ marginBottom: redesignSpacing.md }}
        />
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
            <div style={{ display: 'grid', gap: redesignSpacing.lg }}>
              <QuotaField
                label="Quota de l'équipe (USD)"
                hint="Plafond mensuel de chaque compte sans quota propre. 0 : aucun plafond."
                savedQuota={budget.team_quota}
                save={saveTeamQuota}
                onSaved={(saved) => setBudget(saved.budget)}
                onSaveStateChange={onSaveStateChange}
              />
              <OwnQuotaField
                label="Quota mensuel de ce compte (USD)"
                hint="Plafond mensuel de vos appels LLM. 0 : aucun plafond."
                budget={budget}
                save={updateBudget}
                onSaved={setBudget}
                onSaveStateChange={onSaveStateChange}
              />
            </div>
          ) : (
            <AdminOnlyNote>Seul l&apos;administrateur peut changer ce plafond.</AdminOnlyNote>
          )}
        </>
      )}
    </div>
  )
}
