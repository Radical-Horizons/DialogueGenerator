import { useEffect } from 'react'
import type { UseGraphToolbarReturn } from '../../hooks/useGraphToolbar'
import { useGraphStore } from '../../store/graphStore'
import { reportFailedCheck } from '../../store/utils/reportFailedCheck'
import { useGraphViewStore } from '../../store/graphViewStore'

/**
 * Sert les vérifications demandées par la fenêtre Santé (story 20.14) : ouvre le panneau de la
 * vérification, et montre le graphe s'il était masqué.
 */
export function useSceneCheckRequest({
  setShowValidationPanel,
  setShowQualityLlmPanel,
  setShowContextDroppingPanel,
}: Pick<
  UseGraphToolbarReturn,
  'setShowValidationPanel' | 'setShowQualityLlmPanel' | 'setShowContextDroppingPanel'
>): void {
  const request = useGraphViewStore((s) => s.sceneCheckRequest)
  useEffect(() => {
    if (!request) return
    const view = useGraphViewStore.getState()
    view.clearSceneCheckRequest(request.seq)
    switch (request.kind) {
      case 'lore':
        void useGraphStore.getState().validateLoreExplicit().catch(reportFailedCheck)
        setShowValidationPanel(true)
        break
      case 'cycles':
        void useGraphStore.getState().validateGraph().catch(reportFailedCheck)
        setShowValidationPanel(true)
        break
      case 'quality':
        setShowQualityLlmPanel(true)
        break
      case 'context':
        setShowContextDroppingPanel(true)
        break
    }
    view.requestRevealGraph()
  }, [request, setShowValidationPanel, setShowQualityLlmPanel, setShowContextDroppingPanel])
}
