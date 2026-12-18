/**
 * « Terminé » d'un champ écrit sur place, ouvert au doigt (story 20.18 lot B, R7-B2) : la sortie
 * visible qui remplace ÉCHAP. Rien à enregistrer de plus, chaque frappe est déjà au store : l'appui
 * retire le focus du champ, dont la sortie suit (`onBlur`).
 *
 * Le `mousedown` (de compatibilité, après le toucher) garde le focus au champ : sinon le champ
 * fermé au `mousedown` retirerait le bouton avant le `click`, qui tomberait sur ce qui est dessous.
 */
import type { CSSProperties, RefObject } from 'react'
import { redesignFont } from '../../theme/redesignTokens'
import { secondaryButton } from './slot/slotStyles'
import { SCENE_TOUCH_TARGET_PX } from './shell/binderStyles'

export const IN_SITU_DONE_LABEL = 'Terminé'

const doneStyle: CSSProperties = {
  ...secondaryButton,
  height: SCENE_TOUCH_TARGET_PX,
  padding: '0 14px',
  flex: 'none',
  // L'hôte peut être l'en-tête d'une carte, en mono capitales : le bouton garde sa voix.
  fontFamily: redesignFont.sans,
  fontSize: '12.5px',
  lineHeight: 1,
  letterSpacing: 'normal',
  textTransform: 'none',
}

export function InSituDoneButton({
  fieldRef,
  testId,
  style,
}: {
  fieldRef: RefObject<HTMLElement>
  testId: string
  style?: CSSProperties
}) {
  return (
    <button
      type="button"
      className="nodrag nopan"
      // Hors de l'ordre de TAB : la carte est un seul arrêt (story 18.9), le doigt n'en a pas besoin.
      tabIndex={-1}
      data-testid={testId}
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => {
        event.stopPropagation()
        fieldRef.current?.blur()
      }}
      style={{ ...doneStyle, ...style }}
    >
      {IN_SITU_DONE_LABEL}
    </button>
  )
}
