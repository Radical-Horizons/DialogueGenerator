/**
 * Ce que la carte et le bloc du Script partagent autour d'une ligne de réponse (story 18.6, lot B) :
 * le bouton de suppression montré au survol ou au focus, et le focus rendu à « + Réponse » après
 * une suppression (sinon la ligne démontée le laisse tomber sur `document.body`). Aussi « ■ Fin »,
 * la fin voulue d'une réponse (story 20.8 lot B), montré de la même façon.
 *
 * Densité tactile (story 20.18 lot B) : sous un pointeur grossier, il n'y a pas de survol ; × et
 * « ■ Fin » restent visibles et toutes les cibles de la rangée passent à 44 px, 8 px entre elles.
 * À la souris, rien ne change.
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type FocusEvent } from 'react'
import { redesignControl, redesignFont, redesignRadius, redesignText } from '../../theme/redesignTokens'
import { useGraphStore } from '../../store/graphStore'
import { useCoarsePointerMatch } from '../../hooks/useGraphContextMenuLongPress'
import { SCENE_TOUCH_TARGET_PX } from './shell/binderStyles'

/** Pointeur grossier (doigt, stylet) : la densité tactile de la carte et du bloc. */
export function useTouchDensity(): boolean {
  return useCoarsePointerMatch()
}

/** Côté d'une cible de la rangée : 24 px à la souris, 44 au doigt. */
export const rowTargetSize = (touch: boolean): number => (touch ? SCENE_TOUCH_TARGET_PX : 24)

/**
 * Survol ou focus dans la ligne : ce qui montre le bouton de suppression ; sous un pointeur
 * grossier, toujours. `enabled` faux : rien.
 */
export function useRowReveal(enabled = true) {
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const touch = useTouchDensity()
  const rowProps = enabled
    ? {
        onMouseEnter: () => setHovered(true),
        onMouseLeave: () => setHovered(false),
        onFocus: () => setFocused(true),
        onBlur: (event: FocusEvent<HTMLElement>) => {
          if (!event.currentTarget.contains(event.relatedTarget as globalThis.Node | null)) setFocused(false)
        },
      }
    : {}
  return { shown: enabled && (hovered || focused || touch), rowProps }
}

/**
 * Bouton « Supprimer la réponse NN » : 24 px (44 au téléphone, story 20.18 lot A) ; chaque hôte
 * ajoute sa place et son fond.
 */
export const removeChoiceButtonStyle = (shown: boolean, size = 24): CSSProperties => ({
  width: size,
  height: size,
  padding: 0,
  border: `1px solid ${redesignControl.border}`,
  borderRadius: redesignRadius.control,
  color: redesignText.secondary,
  fontFamily: 'inherit',
  fontSize: '13px',
  lineHeight: 1,
  cursor: 'pointer',
  opacity: shown ? 1 : 0,
  // Caché, il ne capte rien : un toucher sans survol ne supprime pas à l'aveugle (au doigt, il
  // est toujours montré).
  pointerEvents: shown ? 'auto' : 'none',
})

/** « ■ Fin » : de la hauteur du bouton de suppression, libellé mono ; chaque hôte le place. */
export const intendedEndButtonStyle = (shown: boolean, size = 24): CSSProperties => ({
  ...removeChoiceButtonStyle(shown, size),
  width: 'auto',
  padding: '0 8px',
  fontFamily: redesignFont.mono,
  fontSize: '10.5px',
  letterSpacing: '0.06em',
  whiteSpace: 'nowrap',
})

/** Pose ou retire la fin voulue d'une réponse, une étape d'undo ; faux si rien n'a changé. */
export function setIntendedEnd(nodeId: string, choiceKey: string, intended: boolean): boolean {
  return useGraphStore.getState().setChoiceIntendedEnd(nodeId, choiceKey, intended)
}

/**
 * Focus sur « + Réponse » une fois la suppression rendue. `addButtonRef` va sur le bouton (celui
 * de la liste comme celui de « AUCUNE RÉPONSE » / « SUITE → ») ; `afterRemoval` après une
 * suppression réussie.
 */
export function useFocusAddAfterRemoval() {
  const addButtonRef = useRef<HTMLButtonElement>(null)
  const [removals, setRemovals] = useState(0)
  useEffect(() => {
    // Sans défilement : dans le canvas, il ferait glisser la vue sous React Flow.
    if (removals > 0) addButtonRef.current?.focus({ preventScroll: true })
  }, [removals])
  const afterRemoval = useCallback(() => setRemovals((n) => n + 1), [])
  return { addButtonRef, afterRemoval }
}
