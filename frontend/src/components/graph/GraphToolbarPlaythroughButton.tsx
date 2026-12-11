/** « Jouer » de la barre du graphe (Story 17.9) : ouvre la vue Jouer de la scène (story 20.24, lot C). */
import { theme } from '../../theme'
import { graphToolbarTextEntryStyle } from './graphToolbarTextEntry'
import type { GraphToolbarChromeStyles } from './graphToolbarTypes'

export function GraphToolbarPlaythroughButton({
  isNarrowToolbar,
  chromeStyles,
  hasActiveDialogue,
  onToggle,
}: {
  isNarrowToolbar: boolean
  chromeStyles: GraphToolbarChromeStyles
  hasActiveDialogue: boolean
  onToggle?: () => void
}) {
  const { graphChromeTouch, graphChromeTouchNarrow, effectiveButtonPadding, effectiveButtonFontSizeRem } =
    chromeStyles
  const disabled = !hasActiveDialogue || !onToggle

  return (
    <button
      type="button"
      data-testid="btn-scenario-playthrough"
      disabled={disabled}
      onClick={() => onToggle?.()}
      style={
        isNarrowToolbar
          ? {
              ...graphChromeTouchNarrow,
              padding: effectiveButtonPadding,
              border: `2px solid ${theme.button.primary.background}`,
              borderRadius: '6px',
              backgroundColor: theme.button.primary.background,
              color: theme.button.primary.color,
              cursor: disabled ? 'not-allowed' : 'pointer',
              opacity: disabled ? 0.55 : 1,
              fontSize: `${effectiveButtonFontSizeRem}rem`,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              fontWeight: 700,
              whiteSpace: 'nowrap',
            }
          : graphToolbarTextEntryStyle({ touch: graphChromeTouch, disabled })
      }
      title="Jouer la scène — vue Jouer (P)"
    >
      <span>Jouer</span>
    </button>
  )
}
