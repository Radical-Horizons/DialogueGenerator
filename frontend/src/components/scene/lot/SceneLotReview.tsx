/**
 * Revue en série des répliques d'un lot (story 20.12 lot C, board `Lot`, état « INTERROMPU +
 * REVUE ») : un mode de la scène posé à la place de la vue. À gauche la réplique courante avec le
 * contexte de son parent, réplique et réponses corrigeables au clic ; à droite la file des
 * répliques du lot. J / K parcourent, G garde, R rejette, TAB va à la suivante À VALIDER, ÉCHAP
 * revient au Script. La file se dérive du job et des nœuds à chaque rendu (`lotReviewQueue`).
 *
 * La file et les gestes sont dans `useLotReview`, les touches dans `useLotReviewKeyboard`.
 */
import { useCallback, useEffect, useRef } from 'react'
import { redesignFont, redesignState, redesignText } from '../../../theme/redesignTokens'
import { LOT_LABELS } from '../../../utils/sceneLotModel'
import { registerRewriteFallback, rewriteFieldWithin } from '../rewrite/rewriteRegistry'
import { useRewriteAvailable } from '../rewrite/useRewriteAvailable'
import { monoText } from '../script/scriptModel'
import { LotReviewActions } from './LotReviewActions'
import { LotReviewBanner, LotReviewProgress } from './LotReviewHeader'
import { LotReviewItem } from './LotReviewItem'
import { LotReviewQueue } from './LotReviewQueue'
import { keyHint, outlineButton } from './lotReviewStyles'
import { useLotReview, type LotReview } from './useLotReview'
import { useLotReviewKeyboard } from './useLotReviewKeyboard'

export interface SceneLotReviewProps {
  /** « Revenir au script » et ÉCHAP. */
  onClose: () => void
}

export function SceneLotReview({ onClose }: SceneLotReviewProps) {
  const review = useLotReview()
  const { job, current, busy, nodesById, playerName, counts } = review
  useLotReviewKeyboard(review, onClose)

  // Réécrire (story 20.13) : la sélection de la réplique ou d'une réponse courante, sinon toute la réplique.
  const reviewRef = useRef<HTMLDivElement>(null)
  const rewriteCurrent = useCallback((): boolean => {
    const root = reviewRef.current?.querySelector<HTMLElement>('[data-testid="lot-review-item"]')
    if (!root || !current || current.status === 'rejected' || busy) return false
    for (const container of root.querySelectorAll<HTMLElement>('[data-testid$="-field"]')) {
      const entry = rewriteFieldWithin(container, (c) => c === container)
      const range = entry?.selection()
      if (entry && range && range[0] < range[1] && entry.openRange(range[0], range[1])) return true
    }
    const line = rewriteFieldWithin(root, (c) => c.dataset.testid === 'dialogue-line-field')
    return line?.openWhole() ?? false
  }, [current, busy])
  // Pas de réécriture au téléphone ; la revue n'est jamais ouverte en lecture seule.
  const rewriteAvailable = useRewriteAvailable(false)
  useEffect(() => {
    if (!rewriteAvailable) return
    return registerRewriteFallback(rewriteCurrent)
  }, [rewriteAvailable, rewriteCurrent])

  if (!job) return null

  return (
    <div ref={reviewRef} data-testid="scene-lot-review" style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex' }}>
      <section
        aria-label={LOT_LABELS.reviewAria}
        style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column' }}
      >
        <LotReviewBanner job={job} />
        <LotReviewProgress review={review} onClose={onClose} />
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0 40px' }}>
          {current ? (
            <LotReviewItem
              row={current}
              parent={nodesById.get(current.slot.parent_node_id)}
              node={nodesById.get(current.nodeId)}
              playerName={playerName}
            />
          ) : (
            <LotReviewDone counts={counts} onClose={onClose} />
          )}
        </div>
        {current && (
          <LotReviewActions current={current} review={review} onRewrite={rewriteAvailable ? rewriteCurrent : undefined} />
        )}
      </section>
      <LotReviewQueue review={review} />
    </div>
  )
}

function LotReviewDone({ counts, onClose }: { counts: LotReview['counts']; onClose: () => void }) {
  return (
    <div
      data-testid="lot-review-done"
      style={{
        maxWidth: 680,
        margin: '0 auto',
        padding: '34px 0',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        alignItems: 'flex-start',
      }}
    >
      <span style={{ ...monoText(10, '0.12em'), color: redesignState.ok }}>{LOT_LABELS.reviewDoneHeader}</span>
      <p
        style={{
          margin: 0,
          fontFamily: redesignFont.serif,
          fontSize: '23px',
          lineHeight: 1.4,
          color: redesignText.dialogue,
        }}
      >
        {LOT_LABELS.doneText}
      </p>
      <span style={{ ...monoText(10.5, '0.05em'), color: redesignText.secondary }}>
        {`${LOT_LABELS.countKept(counts.kept)} · ${LOT_LABELS.countRejected(counts.rejected)}`}
      </span>
      <button type="button" onClick={onClose} style={{ ...outlineButton, height: 32 }}>
        {LOT_LABELS.back}
        <span style={keyHint}>{LOT_LABELS.escape}</span>
      </button>
    </div>
  )
}
