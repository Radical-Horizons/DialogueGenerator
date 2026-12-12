/**
 * Enregistre le dialogue ouvert dans le graphe avant de le quitter (changement de scène,
 * nouvelle scène, démontage du graphe). Une réponse (génération payée, saisie) peut arriver
 * pendant le PUT : on réenregistre donc tant qu'il en arrive.
 */
import type { SaveGraphResponse } from '../../types/graph'
import { API_TIMEOUTS } from '../../constants'
import { useGraphStore } from '../graphStore'
import { useGraphViewStore } from '../graphViewStore'
import { captureDialogueOrigin, isOriginStillOpen } from './dialogueOrigin'

/** Même borne que `handleSave` : un PUT en vol finit ou expire dans ce délai. */
export const IN_FLIGHT_SAVE_WAIT_MS = API_TIMEOUTS.DOCUMENT_IO + 15_000

/**
 * Attend que `busy` soit faux (enregistrement ou génération en vol), au plus `timeoutMs`.
 * Une frappe faite pendant le PUT partirait sinon derrière lui dans la file de `saveDialogue`
 * sans qu'on sache quand ; ici on enregistre après lui, avec l'état du moment.
 */
function waitUntilIdle(busy: (state: ReturnType<typeof useGraphStore.getState>) => boolean, timeoutMs: number): Promise<void> {
  if (!busy(useGraphStore.getState()) || timeoutMs <= 0) return Promise.resolve()
  return new Promise<void>((resolve) => {
    let settled = false
    const settle = () => {
      if (settled) return
      settled = true
      window.clearTimeout(timeout)
      unsubscribe()
      resolve()
    }
    const timeout = window.setTimeout(settle, timeoutMs)
    const unsubscribe = useGraphStore.subscribe((state) => {
      if (!busy(state)) settle()
    })
    if (!busy(useGraphStore.getState())) settle()
  })
}

const waitForInFlightSave = (timeoutMs: number) => waitUntilIdle((state) => state.isSaving, timeoutMs)

/** Rejette avec l'erreur de l'enregistrement ; résout quand plus rien n'est en attente. */
export async function saveGraphBeforeLeaving(
  onSaved?: (response: SaveGraphResponse | undefined) => void,
): Promise<void> {
  let sentSeq: number | null = null
  const deadline = Date.now() + IN_FLIGHT_SAVE_WAIT_MS
  for (;;) {
    await waitForInFlightSave(deadline - Date.now())
    // Seul un formulaire monté (inspecteur) confirme un flush : sans lui, le drapeau resterait levé.
    if (useGraphViewStore.getState().flushListeners > 0) useGraphViewStore.getState().requestFlush()
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 0)
    })
    const state = useGraphStore.getState()
    // Un autre enregistrement (autosave, seconde sortie) est parti pendant le tick : on l'attend.
    if (state.isSaving && Date.now() < deadline) continue
    const currentFilename = state.dialogueMetadata?.filename ?? state.documentId ?? null
    if (!state.hasUnsavedChanges || !currentFilename || state.clientSeq === sentSeq) return
    sentSeq = state.clientSeq
    // Pas `onSaved?.(await …)` : un appel optionnel absent n'évalue pas son argument.
    const response = await state.saveDialogue()
    onSaved?.(response)
  }
}

/**
 * Le graphe se démonte (quitter la scène : palette, liens, retour arrière) : on enregistre ce
 * dialogue-là après le PUT et la génération en vol, avec les gardes de l'autosave (document en
 * suppression, graphe vide jamais modifié). Ni minuteur ni flush : une microtâche laisse passer les
 * nettoyages des enfants (un formulaire qui se vide dans le store en se démontant), et
 * l'enregistrement part avant que l'onglet ne puisse se fermer sur un autre écran.
 */
export async function saveGraphOnUnmount(
  onSaved?: (response: SaveGraphResponse | undefined) => void,
): Promise<void> {
  const origin = captureDialogueOrigin(useGraphStore.getState())
  await Promise.resolve()
  const initial = useGraphStore.getState()
  if (!initial.hasUnsavedChanges && !initial.isSaving && !initial.isGenerating) return
  let sentSeq: number | null = null
  const deadline = Date.now() + IN_FLIGHT_SAVE_WAIT_MS
  for (;;) {
    await waitUntilIdle((state) => state.isSaving || state.isGenerating, deadline - Date.now())
    const state = useGraphStore.getState()
    if (!isOriginStillOpen(origin, state) || state.isDeletingDocument) return
    if ((state.isSaving || state.isGenerating) && Date.now() < deadline) continue
    if (!state.hasUnsavedChanges || state.clientSeq === sentSeq) return
    // Même règle que l'autosave : un graphe vide ne s'écrit pas, sauf fiche, titre ou flags changés.
    if (state.nodes.length === 0 && !state.sceneDirty && !state.titleDirty && !state.flagsDirty) return
    sentSeq = state.clientSeq
    const response = await state.saveDialogue()
    onSaved?.(response)
  }
}
