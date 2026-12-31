import type { CSSProperties } from 'react'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import {
  redesignControl,
  redesignFont,
  redesignRadius,
  redesignSpacing,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { settingsHairline, settingsMonoLabel, settingsOutlineButton } from '../settings/settingsStyles'
import { useTemplatesNarrow } from './TemplatesNarrowContext'

/** Chiffre, date ou durée dans une phrase : le mono prend la couleur du texte. */
export const templateMono: CSSProperties = { fontFamily: redesignFont.mono, fontSize: '0.92em' }

export const templateNote: CSSProperties = {
  margin: 0,
  fontSize: '13px',
  lineHeight: 1.5,
  color: redesignText.secondary,
}

/** Champs, boutons et blocs des fenêtres de templates (création, éditeur, suggestions, essai A/B). */
export function useTemplateWindowStyles() {
  const isNarrow = useTemplatesNarrow()
  const minHeight = isNarrow ? TOUCH_TARGET_MIN_PX : 32
  const fieldStyle: CSSProperties = {
    width: '100%',
    boxSizing: 'border-box',
    minHeight,
    padding: '7px 9px',
    border: `1px solid ${redesignControl.inputBorder}`,
    borderRadius: redesignRadius.control,
    backgroundColor: redesignSurface.base,
    color: redesignText.strong,
    fontFamily: 'inherit',
    fontSize: '14px',
  }
  const buttonStyle: CSSProperties = { ...settingsOutlineButton, minHeight }
  const labelStyle: CSSProperties = {
    ...settingsMonoLabel,
    display: 'block',
    marginBottom: redesignSpacing.xs,
    textTransform: 'uppercase',
  }
  /** Bloc sous un filet, comme `SettingsBlock`. */
  const blockStyle: CSSProperties = {
    borderTop: settingsHairline,
    padding: `${redesignSpacing.md}px 0`,
    fontSize: '13px',
    lineHeight: 1.6,
    color: redesignText.body,
  }
  return { isNarrow, fieldStyle, numberFieldStyle: { ...fieldStyle, fontFamily: redesignFont.mono }, buttonStyle, labelStyle, blockStyle }
}
