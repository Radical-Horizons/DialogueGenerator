import { useEffect, type RefObject } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import { openDialogueId } from '../../../store/utils/dialogueOrigin'
import { generatedKey } from '../../../store/writeSlot/model'
import { useWriteSlotStore } from '../../../store/writeSlotStore'
import { isFocusFree } from '../../../utils/returnFocus'
import { focusOpenedField } from '../fieldChain'

/** Au-delà, la réplique n'apparaît que parce que l'auteur y est venu (carte hors de la vue, autre chemin). */
const ARRIVAL_FOCUS_MS = 2000

/**
 * Le texte qu'on attendait arrive : `ref` prend le focus, ses touches répondent. Seulement si
 * personne ne l'a : un champ ouvert entre-temps garde la frappe.
 */
export function useArrivalFocus(nodeId: string, ref: RefObject<HTMLElement>): void {
  const dialogueId = useGraphStore((state) => openDialogueId(state))
  const arrivedAt = useWriteSlotStore(({ arrivedReply }) =>
    dialogueId && arrivedReply?.key === generatedKey(dialogueId, nodeId) ? arrivedReply.at : null,
  )
  useEffect(() => {
    if (arrivedAt === null || Date.now() - arrivedAt > ARRIVAL_FOCUS_MS) return
    if (ref.current && isFocusFree()) focusOpenedField(ref.current)
  }, [arrivedAt, ref])
}
