/**
 * Consigne d'une régénération, à côté de Variante, Réessayer et Régénérer : fermée, ces boutons
 * partent comme avant ; ouverte, le champ est prérempli par la consigne de l'option affichée et sa
 * saisie part avec eux. L'état vit dans `writeSlotStore` (Script et carte montrent la même saisie),
 * jamais dans le document.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { redesignAccent, redesignControl, redesignText } from '../../../theme/redesignTokens'
import { formatCost } from '../../../utils/formatCurrency'
import { chainStopProps, FIELD_CHAIN_ATTR, useChainEscape, useChainOpen, useFieldChainHost } from '../fieldChain'
import { monoText } from '../script/scriptModel'
import { SCENE_TOUCH_TARGET_PX } from '../shell/binderStyles'
import type { RedoInstructionsState } from './useRedoInstructions'

export function RedoInstructionsButton({
  state,
  card,
  disabled,
  style,
}: {
  state: RedoInstructionsState
  card: boolean
  disabled: boolean
  style: CSSProperties
}) {
  const open = state.value !== null
  return (
    <button
      ref={state.buttonRef}
      type="button"
      data-testid="redo-instructions-toggle"
      tabIndex={card ? -1 : undefined}
      {...chainStopProps}
      aria-expanded={open && !disabled}
      disabled={disabled}
      onClick={(event: MouseEvent) => {
        event.stopPropagation()
        state.toggle()
      }}
      style={{ ...style, ...(open && !disabled ? { borderColor: redesignAccent.base, color: redesignText.strong } : {}) }}
    >
      Consigne
    </button>
  )
}

export function RedoRefusal({ state }: { state: RedoInstructionsState }) {
  if (!state.refusal) return null
  return (
    <p
      role="status"
      data-testid="redo-refusal"
      style={{ margin: 0, fontSize: '12.5px', lineHeight: 1.5, color: redesignText.secondary }}
    >
      {state.refusal}
    </p>
  )
}

/** Le champ, sous les boutons ; CTRL+↵ lance `submit`. */
export function RedoInstructionsField({
  state,
  card,
  tall,
  submit,
  submitLabel,
  costEur,
  onEditingChange,
}: {
  state: RedoInstructionsState
  card: boolean
  /** Au doigt : champ de 44 px, sans rappel de touche. */
  tall: boolean
  submit: () => void
  /** Bouton que CTRL+↵ remplace, en capitales. */
  submitLabel: string
  /** Carte : coût estimé avec cette consigne (le Script l'a déjà dans son pied). */
  costEur?: number | null
  /** Carte : elle garde le palier « écrire » tant que le champ a le focus. */
  onEditingChange?: (field: string, editing: boolean) => void
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const { focusOnOpen } = state
  const focusField = useCallback(() => {
    const input = inputRef.current
    input?.focus({ preventScroll: true })
    input?.setSelectionRange(input.value.length, input.value.length)
  }, [])
  useChainOpen(hostRef, true, focusField)
  useChainEscape(hostRef, true, state.close)
  useLayoutEffect(() => {
    if (!focusOnOpen.current) return
    focusOnOpen.current = false
    focusField()
  }, [focusOnOpen, focusField])

  // Le champ part avec le job qu'il lance : sans relais, le focus tomberait sur la page, où ÉCHAP
  // n'interrompt plus rien et RETOUR ARRIÈRE supprime la carte sélectionnée.
  const { onExit } = useFieldChainHost()
  useLayoutEffect(() => {
    const input = inputRef.current
    const block = input?.closest<HTMLElement>(`[${FIELD_CHAIN_ATTR}]`)
    return () => {
      if (!input || document.activeElement !== input) return
      queueMicrotask(() => {
        if (input.isConnected) return
        if (onExit) onExit()
        else block?.focus({ preventScroll: true })
      })
    }
  }, [onExit])

  const [focused, setFocused] = useState(false)
  useEffect(() => {
    if (!focused || !onEditingChange) return
    onEditingChange('consigne', true)
    return () => onEditingChange('consigne', false)
  }, [focused, onEditingChange])

  const hint = tall ? null : `CTRL+↵ ${submitLabel}`
  const cost = card ? (costEur != null ? formatCost(costEur, 'EUR', { approx: true }) : '≈ —') : null
  const footer = [cost, hint].filter(Boolean).join(' · ')
  return (
    <div
      ref={hostRef}
      {...chainStopProps}
      className={card ? 'nodrag nopan nowheel' : undefined}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: card ? '5px 9px' : 9 }}
    >
      <label style={{ flex: '1 1 260px', minWidth: 0, display: 'flex', alignItems: 'center', gap: 9 }}>
        <span style={{ ...monoText(10, '0.1em'), flex: 'none', color: redesignText.label }}>CONSIGNE</span>
        <input
          ref={inputRef}
          data-testid="redo-instructions"
          spellCheck={false}
          tabIndex={card ? -1 : undefined}
          value={state.value ?? ''}
          placeholder="Ce qui doit changer (facultatif)"
          onChange={(event) => state.change(event.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.shiftKey) {
              event.preventDefault()
              event.stopPropagation()
              if (!event.repeat) submit()
            } else if (event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              state.close()
            }
          }}
          style={{
            flex: 1,
            minWidth: 0,
            height: tall ? SCENE_TOUCH_TARGET_PX : 30,
            boxSizing: 'border-box',
            padding: '0 9px',
            borderRadius: 6,
            border: `1px solid ${redesignControl.inputBorder}`,
            background: 'transparent',
            color: redesignText.body,
            fontFamily: 'inherit',
            fontSize: '13px',
          }}
        />
      </label>
      {footer && (
        <span data-testid="redo-estimate" style={{ ...monoText(10, '0.05em'), color: redesignText.muted, whiteSpace: 'nowrap' }}>
          {footer}
        </span>
      )}
    </div>
  )
}
