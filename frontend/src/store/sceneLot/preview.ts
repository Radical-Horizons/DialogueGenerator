/** Réglage du tiroir Lot et son aperçu serveur, qui compte et estime sans aucun appel LLM. */
import { previewSceneLot } from '../../api/sceneLots'
import { failureMessage } from '../../types/errors'
import {
  LOT_LABELS,
  depthApplies,
  lotPhase,
  parentsWithOpenSlots,
  scopeAvailable,
  type LotAnchor,
} from '../../utils/sceneLotModel'
import { serializeSceneLotNodes } from '../../utils/sceneLotRequest'
import { useDrawerStore } from '../drawerStore'
import { useGraphStore } from '../graphStore'
import { generationBody } from './request'
import type { LotRuntime } from './runtime'
import type { LotStore, SceneLotActions } from './state'

const sameAnchor = (a: LotAnchor | null, b: LotAnchor | null): boolean =>
  a?.parentNodeId === b?.parentNodeId && a?.choiceIndex === b?.choiceIndex

/** Tiroir ouvert, aucun lot : l'estimation affichée doit suivre ce qui change. */
export const isSettingUp = ({ getState }: LotStore): boolean =>
  useDrawerStore.getState().open?.kind === 'lot' && lotPhase(getState().job) === 'setup'

export function createPreview(
  store: LotStore,
  runtime: LotRuntime,
): Pick<SceneLotActions, 'setSettings' | 'setAnchor' | 'refreshPreview'> {
  const { getState, setState } = store

  const refreshPreview = async (): Promise<void> => {
    const seq = ++runtime.previewSeq
    const { anchor } = getState()
    let { settings } = getState()
    // Ancre partie : la portée passe visiblement à la scène, jamais un repli silencieux.
    if (!scopeAvailable(settings.scope, anchor)) {
      settings = { ...settings, scope: 'scene' }
      setState({ settings })
    }
    // L'échec précédent reste dit jusqu'à la réponse : son « Réessayer » garde sa place.
    setState({ previewLoading: true })
    try {
      const nodes = serializeSceneLotNodes(useGraphStore.getState().nodes)
      const preview = await previewSceneLot({
        ...(await generationBody(parentsWithOpenSlots(nodes))),
        scope: settings.scope,
        // L'ancre part toujours : le serveur compte alors les quatre portées, quelle que soit la retenue.
        parent_node_id: anchor?.parentNodeId ?? null,
        choice_index: anchor?.choiceIndex ?? null,
        filters: {
          skip_empty_responses: settings.skipEmpty,
          skip_unreached: settings.skipUnreached,
          max_depth: settings.depthOn && depthApplies(settings.scope) ? settings.depth : null,
        },
      })
      if (seq === runtime.previewSeq) setState({ preview, previewLoading: false, previewError: null })
    } catch (error) {
      if (seq !== runtime.previewSeq) return
      setState({ previewLoading: false, previewError: failureMessage(LOT_LABELS.previewFailed, error) })
    }
  }

  return {
    refreshPreview,

    setSettings: (patch) => {
      const next = { ...getState().settings, ...patch }
      if (!depthApplies(next.scope) && patch.depthOn === undefined && patch.scope !== undefined) next.depthOn = false
      setState({ settings: next, launchError: null })
      void refreshPreview()
    },

    setAnchor: (anchor) => {
      if (sameAnchor(anchor, getState().anchor)) return
      setState({ anchor })
      // Les comptes des portées réponse et réplique suivent l'ancre, même si la portée retenue est autre.
      if (isSettingUp(store)) void refreshPreview()
    },
  }
}
