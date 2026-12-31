/**
 * Quota mensuel, d'un compte ou de l'équipe : il s'enregistre seul, 800 ms après la dernière frappe valide et au
 * blur, sans bouton. Invalide, il est dit sous le champ, sans envoi. L'état d'enregistrement
 * remonte à l'écran (`onSaveStateChange`).
 */
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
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

interface QuotaFieldProps<Saved extends { quota: number }> {
  label: string
  /** Après le champ tant que la saisie est valide. */
  hint: ReactNode
  /** Geste sur la même rangée que le champ. */
  action?: ReactNode
  /** Quota enregistré ; changé d'ailleurs (quota de l'équipe), il remplace un champ sans saisie en attente. */
  savedQuota: number
  /** `savedQuota` vient de l'équipe : la même valeur, retapée, s'enregistre et fixe le quota du compte. */
  inherited?: boolean
  save: (quota: number) => Promise<Saved>
  onSaved: (saved: Saved) => void
  onSaveStateChange?: (state: SettingsSaveState) => void
}

/** À côté du champ quand la rangée a la place, sinon dessous. */
const noteStyle: CSSProperties = { flex: '1 1 220px', minWidth: 0, fontSize: '12px', lineHeight: 1.5 }

export function QuotaField<Saved extends { quota: number }>({
  label,
  hint,
  action,
  savedQuota,
  inherited = false,
  save: send,
  onSaved,
  onSaveStateChange,
}: QuotaFieldProps<Saved>) {
  const fieldId = useId()
  const errorId = `${fieldId}-erreur`
  const [quota, setQuota] = useState(() => savedQuota.toString())
  const [fieldError, setFieldError] = useState<string | null>(null)

  // Lus par le minuteur, le blur et le démontage : toujours la dernière valeur.
  const quotaRef = useRef(quota)
  const savedQuotaRef = useRef(savedQuota)
  const inheritedRef = useRef(inherited)
  inheritedRef.current = inherited
  /** Saisie pas encore enregistrée. */
  const dirtyRef = useRef(false)
  const inFlightRef = useRef<number | null>(null)
  const pendingRef = useRef<number | null>(null)
  const requestSeqRef = useRef(0)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mountedRef = useRef(true)
  const callbacksRef = useRef({ send, onSaved, onSaveStateChange })
  callbacksRef.current = { send, onSaved, onSaveStateChange }

  useEffect(() => {
    if (savedQuota === savedQuotaRef.current) return
    savedQuotaRef.current = savedQuota
    if (dirtyRef.current) return
    quotaRef.current = savedQuota.toString()
    setQuota(quotaRef.current)
  }, [savedQuota])

  const alreadySaved = useCallback(
    (value: number) =>
      inFlightRef.current === null &&
      value === savedQuotaRef.current &&
      !(inheritedRef.current && dirtyRef.current),
    [],
  )

  // Le pied de l'écran Réglages reste monté quand la section change : l'issue d'un envoi lui
  // est toujours dite, même composant démonté ; seuls les états locaux sont alors ignorés.
  const save = useCallback(async (value: number) => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    pendingRef.current = null
    if (value === inFlightRef.current) return
    if (alreadySaved(value)) return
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
      dirtyRef.current = false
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
  }, [alreadySaved])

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
    if (alreadySaved(value)) {
      dirtyRef.current = false
      callbacksRef.current.onSaveStateChange?.({ status: 'idle' })
      return null
    }
    return value
  }, [alreadySaved])

  const handleChange = (raw: string) => {
    setQuota(raw)
    quotaRef.current = raw
    dirtyRef.current = true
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
    if (dirtyRef.current && !validateQuota(value)) void save(value)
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
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: `${redesignSpacing.xs}px ${redesignSpacing.sm}px` }}>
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
            flex: '1 1 90px',
            minWidth: 0,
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
        {action}
        {fieldError ? (
          <div
            id={errorId}
            style={{ ...noteStyle, color: theme.state.error.color }}
          >
            {fieldError}
          </div>
        ) : (
          <div style={{ ...noteStyle, color: redesignText.muted }}>
            {hint}
          </div>
        )}
      </div>
    </div>
  )
}
