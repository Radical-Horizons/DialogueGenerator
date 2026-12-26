import { useEffect, useRef } from 'react'
import { useGraphStore } from '../../../../store/graphStore'
import { useSceneReviewStore } from '../../../../store/sceneReviewStore'
import { openDialogueId } from '../../../../store/utils/dialogueOrigin'
import { redesignText } from '../../../../theme/redesignTokens'
import { REVIEW_LABELS, reviewCostLabel } from '../../review/reviewNotes'
import { footButton, healthMono } from './healthStyles'

/** « Relire la scène · ≈ x € » : estimée à l'ouverture, puis 300 ms après chaque modification du document. */
export function ReviewRun() {
  const status = useSceneReviewStore((s) => s.status)
  const estimate = useSceneReviewStore((s) => s.estimate)
  const estimatedDialogue = useSceneReviewStore((s) => s.dialogueId)
  const openDialogue = useGraphStore(openDialogueId)
  const documentNodes = useGraphStore((s) => (s.document as { nodes?: unknown } | null)?.nodes)

  const estimated = useRef(false)
  useEffect(() => {
    const { refreshEstimate, scheduleEstimate } = useSceneReviewStore.getState()
    if (estimated.current) {
      scheduleEstimate()
      return
    }
    estimated.current = true
    void refreshEstimate()
  }, [documentNodes])

  const running = status === 'loading'
  return (
    <button
      type="button"
      data-testid="scene-health-review-run"
      style={footButton}
      disabled={running}
      aria-busy={running}
      onClick={() => void useSceneReviewStore.getState().review()}
    >
      {running ? (
        <span style={healthMono}>{REVIEW_LABELS.running}</span>
      ) : (
        <>
          {REVIEW_LABELS.run}
          {estimate && estimatedDialogue === openDialogue && (
            <span data-testid="scene-health-review-cost" style={{ ...healthMono, color: redesignText.secondary }}>
              {reviewCostLabel(estimate.costEur)}
            </span>
          )}
        </>
      )}
    </button>
  )
}

/** Pourquoi la dernière passe demandée sur la scène ouverte n'a rien rendu. */
export function ReviewError() {
  const error = useSceneReviewStore((s) => s.error)
  const dialogue = useSceneReviewStore((s) => s.dialogueId)
  const openDialogue = useGraphStore(openDialogueId)
  if (!error || dialogue !== openDialogue) return null
  return (
    <span
      data-testid="scene-health-review-error"
      role="alert"
      style={{ fontSize: '12px', color: redesignText.secondary }}
    >
      {error}
    </span>
  )
}
