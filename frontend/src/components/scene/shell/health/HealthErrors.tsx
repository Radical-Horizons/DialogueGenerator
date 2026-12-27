import { useSceneReadOnly } from '../../../../hooks/useSceneReadOnly'
import { useGraphStore } from '../../../../store/graphStore'
import { useGraphViewStore } from '../../../../store/graphViewStore'
import { flushSceneDiagnostics, useSceneDiagnosticsStore } from '../../../../store/sceneDiagnosticsStore'
import { revealSceneNode } from '../../../../store/utils/revealSceneNode'
import type { SceneDiagnostic } from '../../../../utils/sceneDiagnostics'
import type { SceneView } from '../../../../utils/sceneRoute'
import { popoverLinkStyle, statusColors } from '../statusBarStyles'
import { HealthGroup } from './HealthGroup'
import { fixLink } from './healthStyles'
import { ProblemRow } from './ProblemRow'

/** Ouvre le champ vide à remplir. */
function openField({ nodeId, choiceKey }: SceneDiagnostic) {
  const requests = useGraphViewStore.getState()
  if (choiceKey !== null) requests.requestChoiceEdit(nodeId, choiceKey)
  else requests.requestNodeEdit(nodeId)
}

function unlink({ nodeId, choiceKey, unlinkFields }: SceneDiagnostic) {
  useGraphStore.getState().unlinkChoiceTarget(nodeId, choiceKey, unlinkFields)
  flushSceneDiagnostics()
}

/** ERREURS : une ligne chacune, avec « aller à » et sa correction. */
export function HealthErrors({
  view,
  compact,
  onClose,
}: {
  view: SceneView | undefined
  compact: boolean
  onClose: () => void
}) {
  const errors = useSceneDiagnosticsStore((s) => s.diagnostics.errors)
  const readOnly = useSceneReadOnly()
  if (errors.length === 0) return null

  // Au téléphone, le graphe se lit (story 20.18 lot A) : « écrire » n'est offert que pour une
  // réplique que le Script atteint, le seul endroit où sa demande d'édition est servie.
  const writable = (d: SceneDiagnostic) =>
    !readOnly &&
    (d.kind === 'empty-linked-choice' || d.kind === 'empty-line') &&
    (!compact || (view === 'script' && Boolean(d.steps)))
  const reveal = (d: SceneDiagnostic) => revealSceneNode(d.nodeId, d.steps, view)

  return (
    <HealthGroup label={`ERREURS · ${errors.length.toLocaleString('fr-FR')}`} color={statusColors.error}>
      {errors.map((d) => (
        <ProblemRow
          key={d.id}
          color={statusColors.error}
          title={d.label}
          where={d.where}
          path={d.path ?? 'JAMAIS ATTEINTE'}
          actions={
            <>
              {writable(d) && (
                <button
                  type="button"
                  style={fixLink}
                  aria-label={`écrire — ${d.label}, ${d.where}`}
                  onClick={() => {
                    reveal(d)
                    openField(d)
                    onClose()
                  }}
                >
                  écrire
                </button>
              )}
              {!readOnly && d.unlinkFields.length > 0 && (
                <button
                  type="button"
                  style={fixLink}
                  aria-label={`délier — ${d.label}, ${d.where}`}
                  onClick={() => unlink(d)}
                >
                  délier
                </button>
              )}
              <button
                type="button"
                aria-label={`aller à « ${d.where} »`}
                style={popoverLinkStyle}
                onClick={() => {
                  reveal(d)
                  onClose()
                }}
              >
                aller à
              </button>
            </>
          }
        />
      ))}
    </HealthGroup>
  )
}
