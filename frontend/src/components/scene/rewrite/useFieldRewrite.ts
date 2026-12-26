/**
 * Réécrire une sélection (story 20.13), côté champ : CTRL+K sur une plage choisie dans le champ
 * ouvert ou dans le texte rendu ouvre la réécriture ; le champ revient en lecture, où se dessinent
 * la plage puis le diff. L'inscription à `rewriteRegistry` sert aussi « Corriger » d'une note.
 */
import { useEffect, useId, useRef, type RefObject } from 'react'
import { useRewriteStore } from '../../../store/rewriteStore'
import type { RewriteSpanField } from '../../../types/graph'
import { projectedSelection } from '../../../utils/projectedSelection'
import { acceptedRange, type ActiveRewrite } from '../../../utils/rewriteModel'
import type { DialogueLineRewrite } from '../../shared/DialogueLineText'
import type { FieldSelection } from '../useInSituField'
import { registerRewriteField } from './rewriteRegistry'
import { useRewriteKeys } from './useRewriteKeys'

/** Ce que vise CTRL+K : une réplique, ou une réponse par sa clé. */
export interface RewriteTarget {
  nodeId: string
  field: RewriteSpanField
  choiceKey?: string
}

export const isRewriteDone = (rewrite: ActiveRewrite) =>
  rewrite.status === 'accepted' || rewrite.status === 'refused'

/** La réécriture que porte ce champ, s'il en porte une. */
export function useFieldRewrite() {
  const ownerId = useId()
  const rewrite = useRewriteStore((state) => (state.active?.ownerId === ownerId ? state.active : null))
  return {
    ownerId,
    rewrite,
    /** Consigne, appel ou proposition en cours : le texte rendu n'est que le diff, rien ne s'y écrit. */
    busy: rewrite !== null && !isRewriteDone(rewrite),
    /** Retoucher après une acceptation ou un refus : le pied de la réécriture s'en va. */
    dismissDone: () => {
      if (rewrite && isRewriteDone(rewrite)) useRewriteStore.getState().close()
    },
  }
}

/** Ce que la réécriture lit du champ, et ce qu'elle lui demande. */
interface RewritableField {
  active: boolean
  readRef: RefObject<HTMLElement>
  fieldRef: RefObject<HTMLTextAreaElement>
  open: (selection: FieldSelection) => boolean
  close: () => void
}

/** CTRL+K, les touches de la proposition, et la fermeture sans rien écrire quand le champ disparaît. */
export function useRewriteGestures({
  ownerId,
  rewriting,
  containerRef,
  field,
  value,
  target,
}: {
  ownerId: string
  rewriting: boolean
  containerRef: RefObject<HTMLElement>
  field: RewritableField
  value: string
  /** Absent : pas de réécriture ici (lecture seule, téléphone). */
  target: RewriteTarget | undefined
}): void {
  useRewriteKeys(rewriting)

  const latestRef = useRef({ field, value })
  latestRef.current = { field, value }
  const nodeId = target?.nodeId
  const targetField = target?.field
  const choiceKey = target?.choiceKey ?? null
  useEffect(() => {
    const container = containerRef.current
    if (!container || !nodeId || !targetField) return
    const openRange = (start: number, end: number) => {
      const opened = useRewriteStore.getState().open({ ownerId, nodeId, field: targetField, choiceKey, start, end })
      if (opened && latestRef.current.field.active) latestRef.current.field.close()
      return opened
    }
    return registerRewriteField({
      container,
      target: { nodeId, field: targetField, choiceKey },
      editRange: (start, end) => {
        const { length } = latestRef.current.value
        return latestRef.current.field.open([Math.min(start, length), Math.min(end, length)])
      },
      selection: () => {
        const { field: current, value: text } = latestRef.current
        const input = current.fieldRef.current
        if (current.active && input && document.activeElement === input) {
          return [input.selectionStart, input.selectionEnd]
        }
        const read = current.readRef.current
        const native = window.getSelection()
        if (!read || !native || native.isCollapsed) return null
        if (!read.contains(native.anchorNode) || !read.contains(native.focusNode)) return null
        const [start, end] = projectedSelection(read, text)
        return start < end ? [start, end] : null
      },
      openRange,
      openWhole: () => openRange(0, latestRef.current.value.length),
    })
  }, [containerRef, ownerId, nodeId, targetField, choiceKey])

  useEffect(
    () => () => {
      const store = useRewriteStore.getState()
      if (store.active?.ownerId === ownerId) store.close()
    },
    [ownerId]
  )
}

/** Ce que la lecture dessine de la réécriture, et sur quel texte. */
export function rewriteView(
  rewrite: ActiveRewrite | null,
  value: string
): { text: string; draw?: DialogueLineRewrite } {
  switch (rewrite?.status) {
    case 'compose':
    case 'loading':
      return { text: value, draw: { mode: 'range', start: rewrite.start, end: rewrite.end } }
    case 'proposal':
      return {
        text: rewrite.baseText,
        draw: { mode: 'diff', start: rewrite.start, end: rewrite.end, changes: rewrite.changes, accepted: rewrite.accepted },
      }
    case 'accepted':
      return { text: value, draw: { mode: 'accepted', ...acceptedRange(rewrite) } }
    default:
      return { text: value }
  }
}
