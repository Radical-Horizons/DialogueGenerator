import { useEffect, useRef, type FocusEvent, type KeyboardEvent } from 'react'
import { useGraphStore } from '../../store/graphStore'
import { lastInteractionWasKeyboard } from '../../utils/inputModality'
import { TEXT_CARD_NODE_CLASS } from '../../utils/textCardLayout'
import {
  entryCardId,
  focusCardInFlow,
  isInCardBlock,
  isPlacingCardFocus,
  moveFocusFromCard,
  precedesCardBlock,
} from './cardTabOrder'
import { bringCardIntoView, enterTextCard } from './enterTextCard'

/** Focus venu du clavier (`:focus-visible`) ; un moteur qui ignore le sélecteur compte comme clavier. */
function hasKeyboardFocus(element: HTMLElement): boolean {
  try {
    return element.matches(':focus-visible')
  } catch {
    return true
  }
}

/** Clavier et focus des cartes, à poser en capture sur le conteneur de React Flow. */
export function useCardKeyboard(canWrite: boolean) {
  const documentId = useGraphStore((s) => s.documentId)
  /** Carte d'entrée du bloc ; les ids se répètent d'un dialogue à l'autre. */
  const lastFocusedCardRef = useRef<string | null>(null)
  useEffect(() => {
    lastFocusedCardRef.current = null
  }, [documentId])

  /**
   * Carte focalisée au clavier (story 18.9), avant React Flow, qui ferait d'ENTRÉE et d'ESPACE une
   * bascule de sélection et d'ÉCHAP une désélection suivie d'une perte du focus. ENTRÉE ou ESPACE :
   * la carte seule sélectionnée, sa réplique ouverte (invité : sélection seule). ÉCHAP : désélection,
   * le focus reste sur la carte. TAB et MAJ+TAB (lot B) : carte voisine dans l'ordre du flux, puis
   * sortie vers la page. Recevoir le focus ne change rien (WCAG 3.2.1).
   */
  const onKeyDownCapture = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Escape' && event.key !== 'Tab') return
    if (event.ctrlKey || event.altKey || event.metaKey || event.nativeEvent.isComposing) return
    if (event.shiftKey && event.key !== 'Tab') return
    const wrapper = event.target as HTMLElement
    if (!wrapper.classList?.contains(TEXT_CARD_NODE_CLASS)) return
    const nodeId = wrapper.getAttribute('data-id')
    if (!nodeId) return
    if (event.key === 'Tab') {
      if (moveFocusFromCard(nodeId, event.shiftKey)) {
        event.preventDefault()
        event.stopPropagation()
      }
      return
    }
    if (event.key === 'Escape') {
      // Rien de sélectionné : ÉCHAP reste aux gestionnaires globaux (popover, tiroir).
      if (useGraphStore.getState().selectedNodeIds.length === 0) return
      event.preventDefault()
      event.stopPropagation()
      useGraphStore.getState().clearSelection()
      return
    }
    // Carte focalisée par un clic : ESPACE reste la touche de panoramique de React Flow.
    if (event.key === ' ' && !hasKeyboardFocus(wrapper)) return
    event.preventDefault()
    event.stopPropagation()
    if (event.repeat) return
    enterTextCard(nodeId, canWrite)
  }

  /**
   * Entrée dans le bloc des cartes (lot B) : un focus clavier venu d'hors du bloc va à la carte
   * d'entrée (dernière focalisée, sinon sélectionnée, sinon ouverture ou dernière du flux), amenée
   * en vue si besoin. Un clic ne redirige jamais ; un champ focalisé par programme non plus. Venu
   * de nulle part (`relatedTarget` nul : le focus était sur le document, après une carte démontée
   * par un déplacement de la vue, ou dans le navigateur) compte comme une entrée en avançant.
   */
  const onFocusCapture = (event: FocusEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement
    if (!target.classList?.contains(TEXT_CARD_NODE_CLASS)) return
    const nodeId = target.getAttribute('data-id')
    if (!nodeId) return
    const from = event.relatedTarget as HTMLElement | null
    const entering = !isInCardBlock(from) && !isPlacingCardFocus() && lastInteractionWasKeyboard()
    if (entering) {
      const entry = entryCardId(lastFocusedCardRef.current, from !== null && !precedesCardBlock(from))
      if (entry !== null && entry !== nodeId) {
        lastFocusedCardRef.current = entry
        focusCardInFlow(entry)
        return
      }
      bringCardIntoView(nodeId)
    }
    lastFocusedCardRef.current = nodeId
  }

  return { onKeyDownCapture, onFocusCapture }
}
