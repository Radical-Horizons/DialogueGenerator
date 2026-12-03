/**
 * Enregistre le dialogue ouvert dans le graphe avant de le quitter (changement de scène,
 * nouvelle scène). Une réponse (génération payée, saisie) peut arriver pendant le PUT :
 * on réenregistre donc tant qu'il en arrive.
 */
import type { SaveGraphResponse } from '../../types/graph'
import { useGraphStore } from '../graphStore'
import { useGraphViewStore } from '../graphViewStore'

/** Rejette avec l'erreur de l'enregistrement ; résout quand plus rien n'est en attente. */
export async function saveGraphBeforeLeaving(
  onSaved?: (response: SaveGraphResponse | undefined) => void,
): Promise<void> {
  let sentSeq: number | null = null
  for (;;) {
    useGraphViewStore.getState().requestFlush()
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 0)
    })
    const state = useGraphStore.getState()
    const currentFilename = state.dialogueMetadata?.filename ?? state.documentId ?? null
    if (!state.hasUnsavedChanges || !currentFilename || state.clientSeq === sentSeq) return
    sentSeq = state.clientSeq
    // Pas `onSaved?.(await …)` : un appel optionnel absent n'évalue pas son argument.
    const response = await state.saveDialogue()
    onSaved?.(response)
  }
}
