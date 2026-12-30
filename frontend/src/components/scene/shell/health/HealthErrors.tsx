import { useSceneReadOnly } from '../../../../hooks/useSceneReadOnly'
import { useGraphStore } from '../../../../store/graphStore'
import { flushSceneDiagnostics, useSceneDiagnosticsStore } from '../../../../store/sceneDiagnosticsStore'
import { revealSceneNode } from '../../../../store/utils/revealSceneNode'
import type { SceneDiagnostic } from '../../../../utils/sceneDiagnostics'
import type { SceneView } from '../../../../utils/sceneRoute'
import { popoverLinkStyle, statusColors } from '../statusBarStyles'
import { HealthGroup } from './HealthGroup'
import { fixLink } from './healthStyles'
import { ProblemRow } from './ProblemRow'
import { WriteFieldButton } from './WriteFieldButton'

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
              <WriteFieldButton diagnostic={d} view={view} compact={compact} onClose={onClose} />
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
                  revealSceneNode(d.nodeId, d.steps, view)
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
