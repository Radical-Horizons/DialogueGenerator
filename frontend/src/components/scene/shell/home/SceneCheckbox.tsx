import { useState } from 'react'
import { theme } from '../../../../theme'
import { redesignAccent, redesignControl, redesignFocus, redesignSurface } from '../../../../theme/redesignTokens'
import { lastInteractionWasKeyboard } from '../../../../utils/inputModality'

/** Case de 16 px (`control.inputBorder`) ; cochée, elle porte aussi un ✓ : jamais la couleur seule. */
export function SceneCheckbox({
  checked,
  title,
  compact,
  card,
  onChange,
}: {
  checked: boolean
  title: string
  compact: boolean
  /** Carte de la vue Couvertures : posée sur la couverture, en haut à gauche. */
  card: boolean
  onChange: (checked: boolean) => void
}) {
  const [keyboardFocus, setKeyboardFocus] = useState(false)
  const size = compact ? 44 : 24
  return (
    <label
      data-testid="scene-home-item-check"
      style={{
        position: compact && !card ? 'relative' : 'absolute',
        ...(card ? { left: 9, top: 9, zIndex: 1 } : compact ? {} : { left: -38, top: 20 }),
        width: size,
        height: size,
        flex: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
      }}
    >
      <input
        type="checkbox"
        data-testid="scene-home-item-checkbox"
        aria-label={`Sélectionner « ${title} »`}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        onFocus={() => setKeyboardFocus(lastInteractionWasKeyboard())}
        onBlur={() => setKeyboardFocus(false)}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', margin: 0, opacity: 0, cursor: 'pointer' }}
      />
      <span
        aria-hidden="true"
        style={{
          width: 16,
          height: 16,
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 4,
          border: `1px solid ${checked ? redesignAccent.fill : redesignControl.inputBorder}`,
          background: checked ? redesignAccent.fill : card ? redesignSurface.base : 'transparent',
          color: theme.button.primary.color,
          fontSize: '11px',
          lineHeight: 1,
          pointerEvents: 'none',
          ...(keyboardFocus ? { outline: `2px solid ${redesignFocus.ring}`, outlineOffset: 2 } : {}),
        }}
      >
        {checked ? '✓' : ''}
      </span>
    </label>
  )
}
