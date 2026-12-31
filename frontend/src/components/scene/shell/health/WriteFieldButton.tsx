import { useSceneReadOnly } from '../../../../hooks/useSceneReadOnly'
import { useGraphViewStore } from '../../../../store/graphViewStore'
import { revealSceneNode } from '../../../../store/utils/revealSceneNode'
import type { SceneDiagnostic, SceneDiagnosticKind } from '../../../../utils/sceneDiagnostics'
import type { SceneView } from '../../../../utils/sceneRoute'
import { fixLink } from './healthStyles'

const EMPTY_FIELD_KINDS: readonly SceneDiagnosticKind[] = ['empty-linked-choice', 'empty-line', 'empty-choice']

/**
 * « écrire » : va au champ vide, l'ouvre et ferme le popover. Au téléphone, le graphe se lit
 * (story 20.18 lot A) : offert seulement pour une réplique que le Script atteint, le seul endroit
 * où sa demande d'édition est servie.
 */
export function WriteFieldButton({
  diagnostic: d,
  view,
  compact,
  onClose,
}: {
  diagnostic: SceneDiagnostic
  view: SceneView | undefined
  compact: boolean
  onClose: () => void
}) {
  const readOnly = useSceneReadOnly()
  if (readOnly || !EMPTY_FIELD_KINDS.includes(d.kind)) return null
  if (compact && !(view === 'script' && d.steps)) return null
  return (
    <button
      type="button"
      style={fixLink}
      aria-label={`écrire — ${d.label}, ${d.where}`}
      onClick={() => {
        revealSceneNode(d.nodeId, d.steps, view)
        const requests = useGraphViewStore.getState()
        if (d.choiceKey !== null) requests.requestChoiceEdit(d.nodeId, d.choiceKey)
        else requests.requestNodeEdit(d.nodeId)
        onClose()
      }}
    >
      écrire
    </button>
  )
}
