/** Génération d'une suite dans la scène ouverte : l'appel, puis la pose de sa réponse. */
import type { StateCreator } from 'zustand'
import * as graphAPI from '../../api/graph'
import type { ContextSelection } from '../../types/api'
import { AuthorError } from '../../types/errors'
import type { GenerateNodeResponse } from '../../types/graph'
import { receivedGddNote } from '../../utils/gddContextNote'
import { placeReplies, receivedNodesOf } from '../../utils/receivedReplies'
import { useGraphViewStore } from '../graphViewStore'
import { toastManager } from '../toastStore'
import type { GraphState } from '../types/graphState'
import { checkContextDropping } from '../utils/contextDropCheck'
import {
  captureDialogueOrigin,
  isDialogueOpen,
  isOriginStillOpen,
  type DialogueOrigin,
} from '../utils/dialogueOrigin'
import { buildGenerateNodeRequest } from '../utils/generateNodeRequest'
import { runGraphTransaction } from '../utils/runGraphTransaction'
import { isSceneReadOnly } from '../utils/sceneAccess'

/** Le drapeau appartient au graphe affiché : un autre dialogue ouvert gère le sien. */
function releaseGenerating(
  origin: DialogueOrigin,
  get: () => GraphState,
  set: (partial: Partial<GraphState>) => void,
): void {
  if (isDialogueOpen(origin, get())) set({ isGenerating: false })
}

/**
 * Passage obligé entre la réponse et sa pose (`options.beforeApply`) : l'appelant y retire ce qui
 * n'a plus de place. `null` : rien à poser.
 */
export type BeforeApply = (
  response: GenerateNodeResponse,
  origin: DialogueOrigin,
) => Promise<GenerateNodeResponse | null>

export type GenerationSlice = Pick<GraphState, 'generateFromNode' | 'applyGenerateNodeResponse'>

export const createGenerationSlice: StateCreator<GraphState, [], [], GenerationSlice> = (set, get) => ({
  generateFromNode: async (
    parentNodeId: string,
    instructions: string,
    options: Record<string, unknown>
  ) => {
    const origin = captureDialogueOrigin(get())
    set({ isGenerating: true })
    try {
      const built = await buildGenerateNodeRequest(get, parentNodeId, instructions, options)
      const response = await graphAPI.generateNode(built.request, {
        llmModelIdentifier: built.llmModelIdentifier ?? undefined,
      })

      const { beforeApply, ...applyOptions } = options
      const placed =
        typeof beforeApply === 'function'
          ? await (beforeApply as BeforeApply)(response, origin)
          : response
      if (placed === null) {
        releaseGenerating(origin, get, set)
        return { nodeId: null }
      }

      return await get().applyGenerateNodeResponse(parentNodeId, placed, {
        ...applyOptions,
        context_selections: built.contextSelections,
        instructions,
        generate_all_choices: built.generateAllChoices,
        target_choice_index: built.targetChoiceIndex,
        onBatchProgress: built.onBatchProgress,
        _origin: origin,
      })
    } catch (error: unknown) {
      console.error('Erreur lors de la génération de nœud:', error)
      releaseGenerating(origin, get, set)
      throw error
    }
  },

  applyGenerateNodeResponse: async (parentNodeId, response, options = {}) => {
    const requested = options._origin as DialogueOrigin | undefined
    const origin = requested ?? captureDialogueOrigin(get())
    if (!requested) {
      set({ isGenerating: true })
    }
    try {
      // Rien n'attend avant les écritures : ces contrôles suffisent.
      if (!isOriginStillOpen(origin, get())) {
        throw new AuthorError(
          `Vous avez changé de scène : la génération demandée dans « ${origin.label} » n’a pas été appliquée.`,
        )
      }
      // Droits perdus pendant l'appel (déconnexion) : l'appelant garde le texte payé, sans place.
      if (isSceneReadOnly(get())) {
        throw new AuthorError(`Scène en lecture seule : la génération demandée dans « ${origin.label} » n’a pas été appliquée.`)
      }
      const state = get()
      const parent = state.nodes.find((n) => n.id === parentNodeId)
      if (!parent) {
        throw new Error(`Réplique parente ${parentNodeId} introuvable`)
      }

      const allChoices = options.generate_all_choices !== false
      const placed = placeReplies(
        state,
        response,
        {
          parent,
          choiceIndex: typeof options.target_choice_index === 'number' ? options.target_choice_index : null,
          allChoices,
        },
        {
          layout: state.layout,
          spacingMode: state.layoutSpacingMode,
          technical: useGraphViewStore.getState().sceneLens === 'technique',
        },
        {
          ...(options.instructions ? { lastGenerationInstructions: options.instructions } : {}),
          ...receivedGddNote(response),
        },
      )
      const total = placed.nodeIds.length
      if (allChoices && total > 0 && typeof options.onBatchProgress === 'function') {
        for (let current = 0; current <= total; current += 1) options.onBatchProgress(current, total)
      }

      // Création et liaisons = une seule étape d'annulation : CTRL+Z retire la réplique reçue
      // entière (story 20.11 lot C), au lieu de défaire d'abord les liens puis le nœud.
      runGraphTransaction(
        get,
        set,
        ({ dialogueMetadata }) => ({
          nodes: placed.nodes,
          edges: placed.edges,
          dialogueMetadata: {
            ...dialogueMetadata,
            node_count: placed.nodes.length,
            edge_count: placed.edges.length,
          },
        }),
        { skipMarkDirty: true },
      )
      set({ isGenerating: false })
      get().markDirty()
      checkContextDropping(get(), options.context_selections as ContextSelection | null | undefined)

      if (allChoices && response.batch_count) {
        console.log(`Génération batch: ${response.batch_count} nœud(s) généré(s)`)
      }
      if (response.warnings?.length) {
        toastManager.show(response.warnings.join('\n'), 'warning', 8000)
      }

      const choices = (parent.data as { choices?: unknown[] } | undefined)?.choices
      return {
        nodeId: placed.nodeIds[0] ?? null,
        batchInfo: allChoices
          ? {
              generatedChoices: response.generated_choices_count ?? receivedNodesOf(response).length,
              connectedChoices: response.connected_choices_count ?? 0,
              failedChoices: response.failed_choices_count ?? 0,
              totalChoices: response.total_choices_count ?? choices?.length ?? 0,
            }
          : undefined,
      }
    } catch (error: unknown) {
      console.error('Erreur lors de l\'application de la génération:', error)
      releaseGenerating(origin, get, set)
      throw error
    }
  },
})
