import type { CSSProperties } from 'react'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { theme } from '../../theme'
import { generationPanelChrome, modalTypography } from '../../theme/responsiveChrome'
import { redesignControl, redesignRadius } from '../../theme/redesignTokens'
import { useTemplatesNarrow } from './TemplatesNarrowContext'

/** Tailles, champs et boutons de la fenêtre A/B, selon la largeur de son panneau. */
export function useAbTestChrome() {
  const isNarrow = useTemplatesNarrow()
  const chrome = isNarrow ? generationPanelChrome.narrow : generationPanelChrome.comfortable
  const type = isNarrow ? modalTypography.narrow : modalTypography.comfortable
  const fieldStyle: CSSProperties = {
    width: '100%',
    minHeight: TOUCH_TARGET_MIN_PX,
    padding: chrome.buttonPadding,
    border: `1px solid ${redesignControl.inputBorder}`,
    borderRadius: `${redesignRadius.control}px`,
    backgroundColor: theme.input.background,
    color: theme.text.primary,
    fontSize: `${chrome.buttonFontRem}rem`,
  }
  const buttonStyle: CSSProperties = {
    minHeight: TOUCH_TARGET_MIN_PX,
    padding: chrome.buttonPadding,
    backgroundColor: theme.button.default.background,
    border: `1px solid ${theme.button.default.border}`,
    borderRadius: `${redesignRadius.control}px`,
    color: theme.button.default.color,
    cursor: 'pointer',
    fontSize: `${chrome.buttonFontRem}rem`,
  }
  return { isNarrow, type, fieldStyle, buttonStyle }
}
