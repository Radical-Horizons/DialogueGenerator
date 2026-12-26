/** File de la revue : le compte par état et les répliques du lot, la courante toujours visible. */
import { useEffect, useRef } from 'react'
import { redesignAccent, redesignHairline, redesignState, redesignText } from '../../../theme/redesignTokens'
import { LOT_LABELS, type LotReviewRow } from '../../../utils/sceneLotModel'
import { pad2, SCRIPT_OUTCOME_LABELS } from '../../../utils/scriptPath'
import { monoText } from '../script/scriptModel'
import { keyHint, statusColor } from './lotReviewStyles'
import type { LotReview } from './useLotReview'

function statusAria(status: LotReviewRow['status']): string {
  return status === 'accepted' ? LOT_LABELS.ariaKept : status === 'rejected' ? LOT_LABELS.ariaRejected : LOT_LABELS.ariaPending
}

export function LotReviewQueue({ review: { queue, currentIndex, counts, titleOf, select } }: { review: LotReview }) {
  const queueRef = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const row = queueRef.current?.querySelector<HTMLElement>('[aria-current="true"]')
    if (row && typeof row.scrollIntoView === 'function') {
      row.scrollIntoView({ block: 'nearest' })
    }
  }, [currentIndex])

  return (
    <aside
      aria-label={LOT_LABELS.queueAria}
      style={{
        width: 220,
        flex: 'none',
        boxSizing: 'border-box',
        padding: '20px 20px 14px',
        borderLeft: `1px solid ${redesignHairline.standard}`,
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        overflow: 'hidden',
      }}
    >
      <span data-testid="lot-review-queue-title" style={{ ...monoText(10, '0.12em'), color: redesignText.label }}>
        {LOT_LABELS.queueTitle(queue.length)}
      </span>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5, ...monoText(10, '0.05em'), color: redesignText.secondary }}>
        {(
          [
            [redesignState.pending, LOT_LABELS.countPending(counts.pending)],
            [redesignState.ok, LOT_LABELS.countKept(counts.kept)],
            [redesignState.error, LOT_LABELS.countRejected(counts.rejected)],
          ] as const
        ).map(([color, label]) => (
          <span key={label} style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: 99, background: color }} />
            {label}
          </span>
        ))}
      </div>
      <ol
        ref={queueRef}
        data-testid="lot-review-queue"
        aria-label={LOT_LABELS.queueAria}
        style={{
          position: 'relative',
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          listStyle: 'none',
          margin: '0 -20px',
          padding: 0,
          borderTop: `1px solid ${redesignHairline.standard}`,
        }}
      >
        {queue.map((row, index) => {
          const isCurrent = index === currentIndex
          const outcome = row.slot.outcome_rank ?? null
          return (
            <li key={row.slot.key} style={{ borderBottom: `1px solid ${redesignHairline.standard}` }}>
              <button
                type="button"
                data-testid="lot-review-row"
                data-status={row.status}
                aria-current={isCurrent ? 'true' : undefined}
                onClick={() => select(index)}
                style={{
                  width: '100%',
                  display: 'grid',
                  gridTemplateColumns: '22px minmax(0, 1fr) 8px',
                  columnGap: 7,
                  alignItems: 'center',
                  padding: '6px 20px 6px 18px',
                  border: 'none',
                  background: isCurrent ? redesignAccent.selectedBg : 'transparent',
                  boxShadow: isCurrent ? `inset 2px 0 0 ${redesignAccent.base}` : 'none',
                  textAlign: 'left',
                  fontFamily: 'inherit',
                  color: 'inherit',
                  cursor: 'pointer',
                }}
              >
                <span style={{ ...monoText(10, '0'), color: redesignText.muted }}>{pad2(index + 1)}</span>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
                  <span
                    style={{
                      fontSize: '12.5px',
                      color: isCurrent ? redesignText.strong : row.status === 'pending' ? redesignText.body : redesignText.secondary,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {titleOf(row.slot.parent_node_id)}
                  </span>
                  <span style={{ ...monoText(10, '0.04em'), color: redesignText.muted, whiteSpace: 'nowrap' }}>
                    {`RÉP. ${pad2(row.slot.choice_index + 1)}${outcome !== null ? ` · ${SCRIPT_OUTCOME_LABELS[outcome as 0 | 1 | 2 | 3]}` : ''}`}
                  </span>
                </span>
                <span
                  role="img"
                  aria-label={statusAria(row.status)}
                  style={{ width: 6, height: 6, borderRadius: 99, background: statusColor(row.status) }}
                />
              </button>
            </li>
          )
        })}
      </ol>
      <span style={{ ...keyHint, lineHeight: 1.6, whiteSpace: 'pre' }}>
        {`${LOT_LABELS.keysMove}\n${LOT_LABELS.keysDecide}`}
      </span>
    </aside>
  )
}
