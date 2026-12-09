/**
 * Ce que la carte et le bloc du Script partagent autour d'une ligne de réponse (story 18.6, lot B) :
 * le bouton de suppression montré au survol ou au focus, et le focus rendu à « + Réponse » après
 * une suppression (sinon la ligne démontée le laisse tomber sur `document.body`).
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type FocusEvent } from 'react'
import { redesignControl, redesignRadius, redesignText } from '../../theme/redesignTokens'

/** Survol ou focus dans la ligne : ce qui montre le bouton de suppression. `enabled` faux : rien. */
export function useRowReveal(enabled = true) {
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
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
  return { shown: enabled && (hovered || focused), rowProps }
}

/** Bouton « Supprimer la réponse NN » : 24 px ; chaque hôte ajoute sa place et son fond. */
export const removeChoiceButtonStyle = (shown: boolean): CSSProperties => ({
  width: 24,
  height: 24,
  padding: 0,
  border: `1px solid ${redesignControl.border}`,
  borderRadius: redesignRadius.control,
  color: redesignText.secondary,
  fontFamily: 'inherit',
  fontSize: '13px',
  lineHeight: 1,
  cursor: 'pointer',
  opacity: shown ? 1 : 0,
  // Caché, il ne capte rien : un toucher sans survol ne supprime pas à l'aveugle.
  pointerEvents: shown ? 'auto' : 'none',
})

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
