/** État du champ « Consigne » d'une régénération et coût estimé avec elle (voir `RedoInstructions`). */
import { useMemo, useRef, type RefObject } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import { openDialogueId } from '../../../store/utils/dialogueOrigin'
import { useWriteSlotStore, variantKey, type ReplySource } from '../../../store/writeSlotStore'
import { choiceKeyOf } from '../../../utils/stableChoiceId'
import { useOpeningEstimate, useWriteSlotEstimate } from './useWriteSlotEstimate'

export interface RedoInstructionsState {
  /** Saisie, `null` champ fermé. */
  value: string | null
  /** Dernier refus du serveur (429 sous le plafond), jusqu'à la frappe ou l'essai suivant. */
  refusal: string | null
  toggle: () => void
  /** Ferme et rend le focus au bouton. */
  close: () => void
  change: (text: string) => void
  buttonRef: RefObject<HTMLButtonElement>
  /** Vrai entre le clic qui ouvre le champ et son premier rendu : un champ déjà ouvert ailleurs ne vole pas le focus. */
  focusOnOpen: { current: boolean }
}

export function useRedoInstructions(nodeId: string): RedoInstructionsState {
  const key = useGraphStore((state) => {
    const dialogueId = openDialogueId(state)
    return dialogueId ? variantKey(dialogueId, nodeId) : null
  })
  const value = useWriteSlotStore((state) => (key ? (state.instructions[key] ?? null) : null))
  const refusal = useWriteSlotStore((state) => (key ? (state.blocked[key] ?? null) : null))
  const buttonRef = useRef<HTMLButtonElement>(null)
  const focusOnOpen = useRef(false)
  const close = () => {
    useWriteSlotStore.getState().closeRedoInstructions(nodeId)
    buttonRef.current?.focus({ preventScroll: true })
  }
  return {
    value,
    refusal,
    close,
    toggle: () => {
      if (value !== null) return close()
      focusOnOpen.current = true
      useWriteSlotStore.getState().openRedoInstructions(nodeId)
    },
    change: (text) => {
      if (key) useWriteSlotStore.getState().setInstructions(key, text)
    },
    buttonRef,
    focusOnOpen,
  }
}

/** Estimation d'une régénération de cette réplique, avec cette consigne ; `source` inconnue : aucune. */
export function useRedoEstimate(nodeId: string, source: ReplySource | null, instructions: string, enabled: boolean) {
  const nodes = useGraphStore((state) => state.nodes)
  const choiceIndex = useMemo(() => {
    if (source?.kind !== 'continuation' || source.choiceKey === null) return null
    const parent = nodes.find((node) => node.id === source.parentNodeId)
    const choices = (parent?.data?.choices ?? []) as unknown[]
    const index = choices.findIndex((choice, i) => choiceKeyOf(choice, i) === source.choiceKey)
    return index < 0 ? null : index
  }, [nodes, source])
  const continuation = source?.kind === 'continuation'
  const graph = useWriteSlotEstimate(
    {
      parentNodeId: continuation ? source.parentNodeId : '',
      choiceIndex,
      outcome: continuation ? source.outcome : null,
      speaker: source?.speaker ?? '',
    },
    instructions,
    enabled && continuation,
    nodeId,
  )
  const opening = useOpeningEstimate(instructions, enabled && source?.kind === 'opening')
  return continuation ? graph : opening
}
