import type { CSSProperties } from 'react'
import { theme } from '../../theme'
import { generationPanelChrome, modalTypography } from '../../theme/responsiveChrome'
import { redesignRadius } from '../../theme/redesignTokens'
import { useTemplatesNarrow } from './TemplatesNarrowContext'

/** Tailles et cadres de l'éditeur de template, selon la largeur de son panneau. */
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
  return { isNarrow, chrome, type, sectionStyle, cardStyle }
}
