/**
 * Envoi de la disposition, et ce qu'on sait de celle que tient le serveur (`acknowledgedLayout`) : elle
 * ne part que si elle en diffère.
 */
import * as documentsAPI from '../../api/documents'
import type { PutLayoutResponse } from '../../types/documents'
import { layoutConflictOf } from '../../utils/documentSaveErrors'
import { layoutToSave } from '../../utils/graphSavePayload'
import { sameJson } from '../../utils/sameJson'
import { toPersistedLayout } from '../../utils/syncDocLayout'
import type { GraphStore } from '../types/graphState'
import { openDialogueId } from '../utils/dialogueOrigin'
import { isSceneReadOnly } from '../utils/sceneAccess'
import { answerLayoutConflict } from '../utils/serverVersion'
import { MAX_CONFLICTS_PER_SAVE, type OngoingSave } from './ongoingSave'
import { trackLayoutRevision } from './revisionsInFlight'

/** PUT de disposition partis, toutes scènes confondues, et ceux encore en vol. */
const layoutPuts = { started: 0, inFlight: 0 }

/** Rend de quoi vérifier, plus tard, qu'aucun PUT de disposition n'était en vol ni n'est parti depuis. */
export function watchLayoutPuts(): () => boolean {
  const { started, inFlight } = layoutPuts
  return () => inFlight === 0 && layoutPuts.started === started
}

/**
 * Suit un envoi dans `acknowledgedLayout`. Pendant l'envoi, après un échec ou quand deux envois se
 * croisent, on ne sait plus ce que le serveur tient : la valeur reste `null`.
 */
async function trackAcknowledgedLayout<T>(
  { getState, setState }: GraphStore,
  isSceneOpen: () => boolean,
  layout: Record<string, unknown>,
  put: () => Promise<T>,
): Promise<T> {
  layoutPuts.started += 1
  const undisturbed = watchLayoutPuts()
  layoutPuts.inFlight += 1
  if (isSceneOpen()) setState({ acknowledgedLayout: null })
  try {
    const result = await put()
    if (isSceneOpen()) {
      const { acknowledgedScene } = getState()
      setState({
        ...(undisturbed() ? { acknowledgedLayout: layout } : {}),
        ...(acknowledgedScene ? { acknowledgedScene: { ...acknowledgedScene, layout } } : {}),
      })
    }
    return result
  } finally {
    layoutPuts.inFlight -= 1
  }
}

/**
 * Première ouverture en scène : la disposition des cartes qui vient d'être calculée se range
 * tout de suite sous `nodesLR`, sans réécrire le document, pour que l'ouverture suivante la
 * reprenne. Rien pour qui ne peut pas écrire (invité, lecture seule).
 */
export function persistFirstLayout(store: GraphStore, documentId: string, loadSeq: number): void {
  const state = store.getState()
  if (isSceneReadOnly(state) || !state.layout) return
  const isSceneOpen = () =>
    openDialogueId(store.getState()) === documentId && store.getState().activeLoadSeq === loadSeq
  const layout = toPersistedLayout(layoutToSave(state))
  void trackAcknowledgedLayout(store, isSceneOpen, layout, () =>
    documentsAPI.putLayout(documentId, { layout, revision: state.layoutRevision ?? 1 }),
  )
    .then(({ revision }) => {
      if (isSceneOpen()) store.setState({ layoutRevision: revision })
    })
    .catch((error: unknown) => console.warn('Disposition des cartes non enregistrée :', error))
}

export function isLayoutAcknowledged({ getState }: GraphStore, { payload }: OngoingSave): boolean {
  return sameJson(getState().acknowledgedLayout, toPersistedLayout(payload.layout))
}

/** Un 409 réunit les positions carte par carte, puis relance. */
export async function saveLayout(store: GraphStore, save: OngoingSave): Promise<PutLayoutResponse> {
  const { documentId } = save
  for (let conflicts = 0; ; conflicts += 1) {
    const body = { layout: toPersistedLayout(save.payload.layout), revision: save.layoutRevision }
    try {
      return await trackAcknowledgedLayout(store, save.isSceneOpen, body.layout, () =>
        trackLayoutRevision(body.revision, async () =>
          (save.keepalive ? await documentsAPI.putLayoutKeepalive(documentId, body) : null) ??
          (await documentsAPI.putLayout(documentId, body)),
        ),
      )
    } catch (error) {
      const conflict = layoutConflictOf(error)
      if (!conflict || conflicts >= MAX_CONFLICTS_PER_SAVE) throw error
      save.payload = answerLayoutConflict(store, documentId, conflict, save, save.isSceneOpen())
      save.layoutRevision = conflict.revision
    }
  }
}
