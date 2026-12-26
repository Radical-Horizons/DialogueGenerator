import type { CSSProperties } from 'react'
import { theme } from '../../theme'
import { generationPanelChrome, modalTypography } from '../../theme/responsiveChrome'
import { redesignRadius } from '../../theme/redesignTokens'
import { useTemplatesNarrow } from './TemplatesNarrowContext'

/** Tailles, cadres et champs des fenêtres d'un template (création, éditeur), selon la largeur de l'écran. */
export function useTemplateEditorChrome() {
  const isNarrow = useTemplatesNarrow()
  const chrome = isNarrow ? generationPanelChrome.narrow : generationPanelChrome.comfortable
  const type = isNarrow ? modalTypography.narrow : modalTypography.comfortable
  const sectionStyle: CSSProperties = { marginBottom: `${chrome.controlGapRem}rem` }
  const cardStyle: CSSProperties = {
    ...sectionStyle,
    padding: chrome.cardPadding,
    backgroundColor: theme.background.secondary,
    borderRadius: `${redesignRadius.control}px`,
  }
  const inputStyle: CSSProperties = {
    width: '100%',
    padding: chrome.selectTriggerPadding,
    backgroundColor: theme.background.secondary,
    border: `1px solid ${theme.input.border}`,
    borderRadius: `${redesignRadius.control}px`,
    color: theme.text.primary,
    fontSize: `${chrome.buttonFontRem}rem`,
    boxSizing: 'border-box',
  }
  return { isNarrow, chrome, type, sectionStyle, cardStyle, inputStyle }
}
