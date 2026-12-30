import { useEffect, type RefObject } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import { openDialogueId } from '../../../store/utils/dialogueOrigin'
import { generatedKey } from '../../../store/writeSlot/model'
import { useWriteSlotStore } from '../../../store/writeSlotStore'
import { isFocusFree } from '../../../utils/returnFocus'
import { scrollBehavior } from '../../../utils/appearance'
import { focusOpenedField } from '../fieldChain'

/** Au-delà, la réplique n'apparaît que parce que l'auteur y est venu (carte hors de la vue, autre chemin). */
const ARRIVAL_FOCUS_MS = 2000

/** Posé sur Variante et Réessayer : l'appel lancé, leur focus se rend, sinon ↵ en paierait un autre. */
export const LAUNCHER_PROPS = { 'data-generation-launcher': '' } as const

const canTakeFocus = (): boolean =>
  isFocusFree() || document.activeElement?.hasAttribute('data-generation-launcher') === true

/** Le bloc remonte de ce qu'il faut pour montrer ses actions, s'il tient dans la vue. */
function showWhole(block: HTMLElement): void {
  if (block.clientHeight > window.innerHeight * 0.7) return
  block.scrollIntoView?.({ block: 'nearest', behavior: scrollBehavior() })
}

/**
 * Le texte qu'on attendait arrive : `ref` prend le focus, ses touches répondent. Seulement si
 * personne ne l'a : un champ ouvert entre-temps garde la frappe.
 */
export function useArrivalFocus(nodeId: string, ref: RefObject<HTMLElement>, reveal = false): void {
  const dialogueId = useGraphStore((state) => openDialogueId(state))
  const arrivedAt = useWriteSlotStore(({ arrivedReply }) =>
    dialogueId && arrivedReply?.key === generatedKey(dialogueId, nodeId) ? arrivedReply.at : null,
  )
  useEffect(() => {
    if (arrivedAt === null || Date.now() - arrivedAt > ARRIVAL_FOCUS_MS) return
    const target = ref.current
    if (!target || !canTakeFocus()) return
    focusOpenedField(target)
    if (reveal) requestAnimationFrame(() => showWhole(target))
  }, [arrivedAt, ref, reveal])
}
