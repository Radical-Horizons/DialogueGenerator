/**
 * Seul écrivain du texte d'une réécriture, par les écrivains existants (`commitNodeText`,
 * `commitChoiceText`). Il tient l'étape d'annulation de l'acceptation : une seule pour toute la suite de
 * CTRL+→, défaite seulement tant qu'elle est au sommet, jamais un texte écrit depuis par l'auteur.
 */
import type { RewriteTarget } from '../../utils/rewriteModel'
import { useGraphStore } from '../graphStore'
import type { GraphState } from '../types/graphState'
import { commitChoiceText, commitNodeText, readChoiceText, readNodeText } from '../utils/nodeTextField'

/** Texte du champ ; vide si la réplique ou la réponse n'est plus là. */
export function readFieldText(state: GraphState, { nodeId, field, choiceKey }: RewriteTarget): string {
  return field === 'line' ? readNodeText(nodeId, 'line')(state) : readChoiceText(nodeId, choiceKey ?? '')(state)
}

function commitFieldText({ nodeId, field, choiceKey }: RewriteTarget, text: string): void {
  if (field === 'line') commitNodeText(nodeId, 'line', text)
  else commitChoiceText(nodeId, choiceKey ?? '', text)
}

const topStep = () => useGraphStore.getState().undoStack.at(-1) ?? null

export function createRewriteWriter() {
  let writing = false
  /** Étape ouverte par la première acceptation. */
  let step: unknown = null

  const whileWriting = (write: () => void): void => {
    writing = true
    try {
      write()
    } finally {
      writing = false
    }
  }

  const isStepOnTop = (): boolean => step !== null && topStep() === step

  /** Défait l'étape de l'acceptation ; faux si l'auteur a fait autre chose depuis. */
  const undo = (): boolean => {
    const canUndo = isStepOnTop()
    if (canUndo) whileWriting(() => useGraphStore.getState().undo())
    step = null
    return canUndo
  }

  return {
    /** Le graphe bouge par nous : ce n'est pas une retouche. */
    isWriting: () => writing,

    /** `isFirst` : l'acceptation commence, elle ouvre son étape ; sinon elle prolonge la sienne. */
    accept: (target: RewriteTarget, text: string, isFirst: boolean): void => {
      const graph = useGraphStore.getState()
      const write = () => whileWriting(() => commitFieldText(target, text))
      graph.endFieldEditBurst()
      if (!isFirst && isStepOnTop()) {
        graph.runWithoutUndoStep(write)
      } else {
        graph.runAsSingleUndoStep(write)
        step = topStep()
      }
      useGraphStore.getState().endFieldEditBurst()
    },

    undo,

    /** Rend au champ son texte d'avant l'acceptation, même quand son étape n'est plus au sommet. */
    restore: (target: RewriteTarget, text: string): void => {
      if (!undo()) whileWriting(() => commitFieldText(target, text))
    },

    forgetStep: (): void => {
      step = null
    },
  }
}
