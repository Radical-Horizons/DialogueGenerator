/**
 * Quota mensuel d'un compte : il s'enregistre seul, 800 ms après la dernière frappe valide et au
 * blur, sans bouton. Invalide, il est dit sous le champ, sans envoi. L'état d'enregistrement
 * remonte à l'écran (`onSaveStateChange`).
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { BudgetResponse } from '../../types/costs'
import { theme } from '../../theme'
import { getErrorMessage } from '../../types/errors'
import {
  redesignControl,
  redesignFont,
  redesignMonoLabelStyle,
  redesignRadius,
  redesignSpacing,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { validateQuota, type SettingsSaveState } from '../../utils/settingsModel'

export const BUDGET_SAVE_DELAY_MS = 800

interface QuotaFieldProps {
  label: string
  /** Sous le champ tant que la saisie est valide. */
  hint: string
  /** Quota enregistré à l'ouverture ; ensuite, le champ suit ses propres envois. */
  initialQuota: number
  save: (quota: number) => Promise<BudgetResponse>
  onSaved: (budget: BudgetResponse) => void
  onSaveStateChange?: (state: SettingsSaveState) => void
}

export function QuotaField({ label, hint, initialQuota, save: send, onSaved, onSaveStateChange }: QuotaFieldProps) {
  const fieldId = useId()
  const errorId = `${fieldId}-erreur`
  const [quota, setQuota] = useState(() => initialQuota.toString())
  const [fieldError, setFieldError] = useState<string | null>(null)

  // Lus par le minuteur, le blur et le démontage : toujours la dernière valeur.
  const quotaRef = useRef(quota)
  const savedQuotaRef = useRef(initialQuota)
  const inFlightRef = useRef<number | null>(null)
  const pendingRef = useRef<number | null>(null)
  const requestSeqRef = useRef(0)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mountedRef = useRef(true)
  const callbacksRef = useRef({ send, onSaved, onSaveStateChange })
  callbacksRef.current = { send, onSaved, onSaveStateChange }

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
      const updated = await callbacksRef.current.send(value)
      // Une réponse dépassée par un envoi plus récent ne dit plus rien.
      if (seq !== requestSeqRef.current) return
      savedQuotaRef.current = updated.quota
      if (mountedRef.current) callbacksRef.current.onSaved(updated)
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
    return () => {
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

  return (
    <div>
      <label
        htmlFor={fieldId}
        style={{
          display: 'block',
          marginBottom: redesignSpacing.sm,
          ...redesignMonoLabelStyle,
          fontSize: '10px',
          color: redesignText.label,
        }}
      >
        {label}
      </label>
      <input
        id={fieldId}
        type="number"
        min="0"
        step="0.01"
        value={quota}
        onChange={(e) => handleChange(e.target.value)}
        onBlur={handleBlur}
        placeholder="100.00"
        aria-invalid={fieldError !== null}
        aria-describedby={fieldError ? errorId : undefined}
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
          id={errorId}
          role="alert"
          style={{ marginTop: redesignSpacing.xs, fontSize: '12px', color: theme.state.error.color }}
        >
          {fieldError}
        </div>
      ) : (
        <div style={{ marginTop: redesignSpacing.xs, fontSize: '12px', color: redesignText.muted }}>
          {hint}
        </div>
      )}
    </div>
  )
}
