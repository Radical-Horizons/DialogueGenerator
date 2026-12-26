/**
 * « Voir le prompt » d'une réplique : le prompt réellement envoyé, lu au serveur sous l'appel de
 * l'option affichée ; à défaut, une reconstruction depuis la scène, annoncée comme telle.
 */
import { useEffect, useState } from 'react'
import { getNodePrompt } from '../api/graph'
import { useDiscussionStore } from '../store/discussionStore'
import { useEditJournalEntry } from '../store/editJournalStore'
import { useGraphStore } from '../store/graphStore'
import { openDialogueId } from '../store/utils/dialogueOrigin'
import { useWriteSlotStore } from '../store/writeSlotStore'
import { generatedKey } from '../store/writeSlot/model'
import type { NodePromptResponse } from '../types/graph'
import { reconstructNodePromptFromGraph } from '../utils/graphPromptPreview'
import { composeSceneInstructions, GRAPH_DEFAULT_REPLY_INSTRUCTION } from '../utils/sceneSheet'
import { usageDialogueId } from '../utils/usageDialogueId'
import { useIsSceneWriter } from './useNewScene'

/** `none` : aucune génération connue ; `absent` : un invité n'a pas accès aux prompts. */
export type NodePromptAvailability = 'absent' | 'none' | 'available'

export const NO_PROMPT_REASON = 'Aucune génération enregistrée pour cette réplique.'

const RECONSTRUCTED = 'Reconstruit depuis la scène, sans les fiches ni les règles : ce n’est pas le texte envoyé.'
const NOT_RECORDED = `Aucun prompt enregistré pour cette réplique. ${RECONSTRUCTED}`
const UNREADABLE = `Le prompt enregistré n’a pas pu être lu. ${RECONSTRUCTED}`

export interface NodePromptState {
  data: NodePromptResponse | null
  error: string | null
  isLoading: boolean
}

const LOADING: NodePromptState = { data: null, error: null, isLoading: true }

export function useNodePromptAvailability(nodeId: string | null): NodePromptAvailability {
  const signedIn = useIsSceneWriter()
  const dialogueId = useGraphStore(openDialogueId)
  // Sans historique lu pour ce dialogue (lecteur), rien ne dit « jamais générée ».
  const unknown = useDiscussionStore(
    (state) => state.generated === null || !dialogueId || state.dialogueId !== usageDialogueId(dialogueId),
  )
  const recorded = useDiscussionStore((state) => Boolean(nodeId && state.generated?.has(nodeId)))
  const hasOptions = useWriteSlotStore((state) =>
    Boolean(dialogueId && nodeId && state.replies[generatedKey(dialogueId, nodeId)]?.options.some((option) => !option.seed)),
  )
  const versions = useEditJournalEntry(nodeId)?.versions
  const generatedVersion = versions?.some(({ kind }) => kind === 'generee' || kind === 'regeneree') ?? false
  if (!signedIn) return 'absent'
  return unknown || recorded || hasOptions || generatedVersion ? 'available' : 'none'
}

async function readNodePrompt(nodeId: string): Promise<NodePromptState> {
  const graph = useGraphStore.getState()
  const dialogueId = openDialogueId(graph)
  const reply = dialogueId ? useWriteSlotStore.getState().replies[generatedKey(dialogueId, nodeId)] : undefined
  const option = reply?.options[reply.shown]

  const rebuilt = (message: string): NodePromptState => {
    const instructions = composeSceneInstructions(graph.scene?.brief ?? '', option?.instructions || GRAPH_DEFAULT_REPLY_INSTRUCTION)
    const local = reconstructNodePromptFromGraph(nodeId, graph.nodes, instructions)
    return local
      ? { data: { ...local, message }, error: null, isLoading: false }
      : { data: null, error: 'Cette réplique n’est plus dans la scène.', isLoading: false }
  }

  // Texte d'un appel sans trace (interrompu, modèle factice) : le prompt rangé sous la réplique est
  // celui d'une autre option.
  if (!dialogueId || (option && !option.seed && option.callId === null)) return rebuilt(NOT_RECORDED)
  try {
    const response = await getNodePrompt(usageDialogueId(dialogueId), nodeId, option?.callId ?? undefined)
    return response.is_historical
      ? { data: { ...response, message: null }, error: null, isLoading: false }
      : rebuilt(NOT_RECORDED)
  } catch (error) {
    const missing = (error as { response?: { status?: number } })?.response?.status === 404
    return rebuilt(missing ? NOT_RECORDED : UNREADABLE)
  }
}

/** Lu une fois à l'ouverture : la fenêtre est modale, la scène ne bouge pas dessous. */
export function useNodePrompt(nodeId: string): NodePromptState {
  const [state, setState] = useState(LOADING)
  useEffect(() => {
    let cancelled = false
    setState(LOADING)
    void readNodePrompt(nodeId).then((next) => {
      if (!cancelled) setState(next)
    })
    return () => {
      cancelled = true
    }
  }, [nodeId])
  return state
}
