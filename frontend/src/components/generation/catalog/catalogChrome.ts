import type { CSSProperties } from 'react';
import { TOUCH_TARGET_MIN_PX } from '../../../constants';
import { theme } from '../../../theme';
import { generationPanelChrome } from '../../../theme/responsiveChrome';
import { redesignRadius } from '../../../theme/redesignTokens';
import { useTemplatesNarrow } from '../TemplatesNarrowContext';

/** Tailles, champs et boutons du catalogue, selon la largeur de l'écran. */
export function useCatalogChrome() {
  const isNarrow = useTemplatesNarrow();
  const chrome = isNarrow ? generationPanelChrome.narrow : generationPanelChrome.comfortable;
  const gap = `${chrome.controlGapRem}rem`;
  const buttonStyle: CSSProperties = {
    padding: chrome.buttonPadding,
    backgroundColor: theme.button.default.background,
    border: `1px solid ${theme.border.secondary}`,
    borderRadius: `${redesignRadius.control}px`,
    color: theme.button.default.color,
    fontWeight: 600,
    cursor: 'pointer',
    fontSize: `${chrome.buttonFontRem}rem`,
    minHeight: TOUCH_TARGET_MIN_PX,
  };
  const labelStyle: CSSProperties = {
    color: theme.text.secondary,
    fontSize: `${chrome.labelFontRem}rem`,
  };
  return { isNarrow, chrome, gap, buttonStyle, labelStyle };
}
