/**
 * Budget LLM des Réglages (story 20.27) : le quota s'enregistre seul, 800 ms après la dernière
 * frappe valide et au blur, sans bouton. Un quota invalide est dit sous le champ, sans envoi.
 * L'état d'enregistrement remonte à la barre d'état de l'écran (`onSaveStateChange`).
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { getBudget, updateBudget, type BudgetResponse } from '../../api/costs'
import { theme } from '../../theme'
import { getErrorMessage } from '../../types/errors'
import { formatCost, formatPercent } from '../../utils/formatCurrency'
import {
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignMonoLabelStyle,
  redesignRadius,
  redesignSpacing,
  redesignState,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { validateQuota, type SettingsSaveState } from './settingsModel'

export const BUDGET_SAVE_DELAY_MS = 800

const QUOTA_ERROR_ID = 'quota-error'

interface BudgetSettingsProps {
  onBudgetUpdated?: (budget: BudgetResponse) => void
  onSaveStateChange?: (state: SettingsSaveState) => void
}

export function BudgetSettings({ onBudgetUpdated, onSaveStateChange }: BudgetSettingsProps) {
  const [budget, setBudget] = useState<BudgetResponse | null>(null)
  const [quota, setQuota] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)

  // Lus par le minuteur, le blur et le démontage : toujours la dernière valeur.
  const quotaRef = useRef('')
  const savedQuotaRef = useRef<number | null>(null)
  const inFlightRef = useRef<number | null>(null)
  const pendingRef = useRef<number | null>(null)
  const requestSeqRef = useRef(0)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mountedRef = useRef(true)
  const callbacksRef = useRef({ onBudgetUpdated, onSaveStateChange })
  callbacksRef.current = { onBudgetUpdated, onSaveStateChange }

  // Le pied de l'écran Réglages reste monté quand la section change : l'issue d'un envoi lui
  // est toujours dite, même composant démonté ; seuls les états locaux sont alors ignorés.
  const save = useCallback(async (value: number) => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    pendingRef.current = null
    if (value === inFlightRef.current) return
    if (inFlightRef.current === null && value === savedQuotaRef.current) return
    inFlightRef.current = value
    const seq = ++requestSeqRef.current
    callbacksRef.current.onSaveStateChange?.({ status: 'saving' })
    try {
      const updated = await updateBudget(value)
      // Une réponse dépassée par un envoi plus récent ne dit plus rien.
      if (seq !== requestSeqRef.current) return
      savedQuotaRef.current = updated.quota
      if (mountedRef.current) setBudget(updated)
      callbacksRef.current.onBudgetUpdated?.(updated)
      if (parseFloat(quotaRef.current) !== updated.quota) return
      if (mountedRef.current) setFieldError(null)
      callbacksRef.current.onSaveStateChange?.({ status: 'saved', at: new Date() })
    } catch (err: unknown) {
      if (seq !== requestSeqRef.current) return
      const reason = getErrorMessage(err)
      if (mountedRef.current) setFieldError(reason)
      callbacksRef.current.onSaveStateChange?.({ status: 'error', reason })
    } finally {
      if (seq === requestSeqRef.current) inFlightRef.current = null
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    let alive = true
    getBudget()
      .then((budgetData) => {
        if (!alive) return
        setBudget(budgetData)
        setQuota(budgetData.quota.toString())
        quotaRef.current = budgetData.quota.toString()
        savedQuotaRef.current = budgetData.quota
      })
      .catch((err: unknown) => {
        if (alive) setLoadError(getErrorMessage(err))
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
      mountedRef.current = false
      // Quitter l'écran avant les 800 ms n'abandonne pas la frappe.
      const pending = pendingRef.current
      if (timerRef.current !== null && pending !== null) void save(pending)
    }
  }, [save])

  /** Valide la saisie ; renvoie la valeur à enregistrer, ou null (invalide ou déjà enregistrée). */
  const check = useCallback((raw: string): number | null => {
    const value = parseFloat(raw)
    const error = validateQuota(value)
    if (error) {
      setFieldError(error)
      callbacksRef.current.onSaveStateChange?.({ status: 'error', reason: error })
      return null
    }
    setFieldError(null)
    if (inFlightRef.current === null && value === savedQuotaRef.current) {
      callbacksRef.current.onSaveStateChange?.({ status: 'idle' })
      return null
    }
    return value
  }, [])

  const handleChange = (raw: string) => {
    setQuota(raw)
    quotaRef.current = raw
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    pendingRef.current = null
    const value = check(raw)
    if (value === null) return
    pendingRef.current = value
    callbacksRef.current.onSaveStateChange?.({ status: 'saving' })
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      void save(value)
    }, BUDGET_SAVE_DELAY_MS)
  }

  const handleBlur = () => {
    if (pendingRef.current !== null) {
      void save(pendingRef.current)
      return
    }
    // Rien en attente : une valeur valide restée non enregistrée (échec précédent) repart.
    const value = parseFloat(quotaRef.current)
    if (!validateQuota(value) && value !== savedQuotaRef.current) void save(value)
  }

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

          <div>
            <label
              htmlFor="quota"
              style={{
                display: 'block',
                marginBottom: redesignSpacing.sm,
                ...redesignMonoLabelStyle,
                fontSize: '10px',
                color: redesignText.label,
              }}
            >
              Quota mensuel (USD)
            </label>
            <input
              id="quota"
              type="number"
              min="0"
              step="0.01"
              value={quota}
              onChange={(e) => handleChange(e.target.value)}
              onBlur={handleBlur}
              placeholder="100.00"
              aria-invalid={fieldError !== null}
              aria-describedby={fieldError ? QUOTA_ERROR_ID : undefined}
              style={{
                width: '100%',
                maxWidth: 240,
                minHeight: 32,
                padding: `${redesignSpacing.sm}px ${redesignSpacing.md}px`,
                fontFamily: redesignFont.mono,
                fontSize: '13px',
                border: `1px solid ${fieldError ? theme.state.error.color : redesignControl.inputBorder}`,
                borderRadius: redesignRadius.control,
                backgroundColor: redesignSurface.base,
                color: redesignText.strong,
                boxSizing: 'border-box',
              }}
            />
            {fieldError ? (
              <div
                id={QUOTA_ERROR_ID}
                role="alert"
                style={{ marginTop: redesignSpacing.xs, fontSize: '12px', color: theme.state.error.color }}
              >
                {fieldError}
              </div>
            ) : (
              <div style={{ marginTop: redesignSpacing.xs, fontSize: '12px', color: redesignText.muted }}>
                Plafond mensuel des appels LLM. Il s'enregistre seul.
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
