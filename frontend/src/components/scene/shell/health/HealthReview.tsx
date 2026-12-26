import { useMemo } from 'react'
import { useGraphStore } from '../../../../store/graphStore'
import { useSceneReviewStore, useVisibleReviewNotes } from '../../../../store/sceneReviewStore'
import { openDialogueId } from '../../../../store/utils/dialogueOrigin'
import { redesignText } from '../../../../theme/redesignTokens'
import type { SceneView } from '../../../../utils/sceneRoute'
import { shortestScriptPaths } from '../../../../utils/scriptPath'
import {
  REVIEW_LABELS,
  correctPassage,
  revealPassage,
  reviewFixKind,
  reviewNotePath,
  reviewPlace,
  reviewTime,
  rewritePassage,
} from '../../review/reviewNotes'
import { popoverLinkStyle } from '../statusBarStyles'
import { HealthGroup } from './HealthGroup'
import { fixLink, healthRow } from './healthStyles'
import { ProblemRow } from './ProblemRow'

/** RELECTURE : notes de la dernière passe sur la scène ouverte, datées, hors du compte des problèmes. */
export function HealthReview({
  view,
  canFix,
  onClose,
}: {
  view: SceneView | undefined
  canFix: boolean
  onClose: () => void
}) {
  const notes = useVisibleReviewNotes()
  const reviewedAt = useSceneReviewStore((s) => s.reviewedAt)
  const reviewedDialogue = useSceneReviewStore((s) => s.dialogueId)
  const openDialogue = useGraphStore(openDialogueId)
  const nodes = useGraphStore((s) => (s.document as { nodes?: unknown } | null)?.nodes)
  const paths = useMemo(() => (notes.length > 0 ? shortestScriptPaths(nodes) : undefined), [notes.length, nodes])
  if (reviewedAt === null || reviewedDialogue !== openDialogue) return null

  return (
    <HealthGroup
      testId="scene-health-review"
      label={REVIEW_LABELS.group(notes.length, reviewTime(reviewedAt))}
      color={redesignText.label}
    >
      {notes.length === 0 && (
        <li
          style={{ ...healthRow, gridTemplateColumns: 'minmax(0, 1fr)', fontSize: '12px', color: redesignText.secondary }}
        >
          Rien à relever dans cette passe.
        </li>
      )}
      {notes.map((note) => {
        const fix = reviewFixKind(note.kind)
        return (
          <ProblemRow
            key={note.id}
            color={redesignText.label}
            title={note.title}
            where={reviewPlace(nodes, note, paths).where}
            path={reviewNotePath(nodes, note, paths)}
            actions={
              <>
                {canFix && (
                  <button
                    type="button"
                    style={fixLink}
                    data-testid={`scene-health-review-${fix}`}
                    aria-label={`${REVIEW_LABELS[fix]} — ${note.title}`}
                    onClick={() => {
                      onClose()
                      if (fix === 'rewrite') rewritePassage(note, view)
                      else correctPassage(note, view)
                    }}
                  >
                    {REVIEW_LABELS[fix]}
                  </button>
                )}
                <button
                  type="button"
                  style={popoverLinkStyle}
                  data-testid="scene-health-review-ignore"
                  aria-label={`${REVIEW_LABELS.ignore} — ${note.title}`}
                  onClick={() => useSceneReviewStore.getState().ignore(note.id)}
                >
                  {REVIEW_LABELS.ignore}
                </button>
                <button
                  type="button"
                  style={popoverLinkStyle}
                  aria-label={`${REVIEW_LABELS.goTo} — ${note.title}`}
                  onClick={() => {
                    revealPassage(note, view)
                    onClose()
                  }}
                >
                  {REVIEW_LABELS.goTo}
                </button>
              </>
            }
          />
        )
      })}
    </HealthGroup>
  )
}
