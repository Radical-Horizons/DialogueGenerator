/** Lot en cours, interrompu ou terminé : l'avancement par réplique, les chiffres et les suites possibles. */
import type { CSSProperties } from 'react'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import {
  redesignAccent,
  redesignDim,
  redesignFont,
  redesignHairline,
  redesignState,
  redesignText,
} from '../../../theme/redesignTokens'
import {
  formatLotEuros,
  LOT_LABELS,
  lotParentRows,
  lotPhase,
  okCount,
  remainingCount,
  skippedReasons,
  spentTokens,
  type LotParentRow,
} from '../../../utils/sceneLotModel'
import { groupThousands } from '../../../utils/scriptPath'
import { BudgetReachedNotice } from '../../graph/BudgetReachedNotice'
import { drawerLinkStyle, monoCaps } from '../shell/contextDrawerStyles'
import { ddStyle, dtStyle, figuresStyle, fillButton, footerStyle, outlineButton } from './lotDrawerStyles'
import { useLotPendingCount } from './useSceneLot'

function ParentMarker({ state }: { state: LotParentRow['state'] }) {
  if (state === 'done') {
    return (
      <span aria-label={LOT_LABELS.stateDone} style={{ fontSize: '12px', lineHeight: 1, color: redesignState.ok }}>
        ✓
      </span>
    )
  }
  const base: CSSProperties = { width: 7, height: 7, boxSizing: 'border-box', borderRadius: 99 }
  if (state === 'now') return <span aria-label={LOT_LABELS.stateNow} style={{ ...base, background: redesignAccent.base }} />
  if (state === 'cut') return <span aria-label={LOT_LABELS.stateCut} style={{ ...base, background: redesignState.pending }} />
  return <span aria-label={LOT_LABELS.stateWait} style={{ ...base, border: `1.5px solid ${redesignHairline.keycap}` }} />
}

export function LotProgress({ titleOf }: { titleOf: (id: string) => string }) {
  const job = useSceneLotStore((s) => s.job)
  const launching = useSceneLotStore((s) => s.launching)
  const launchError = useSceneLotStore((s) => s.launchError)
  const pollError = useSceneLotStore((s) => s.pollError)
  const cancel = useSceneLotStore((s) => s.cancel)
  const resume = useSceneLotStore((s) => s.resume)
  const abandon = useSceneLotStore((s) => s.abandon)
  const pending = useLotPendingCount(job)
  // Appel interrompu pas encore arrivé : Reprendre et Abandonner attendent son résultat.
  const busy = job?.busy === true
  if (!job) return null
  const phase = lotPhase(job)
  const rows = lotParentRows(job, phase)
  const done = okCount(job)
  const rest = remainingCount(job)
  const skipped = skippedReasons(job)
  const total = job.total
  const pct = total ? (done / total) * 100 : 0
  const bar = phase === 'interrupted' ? redesignState.pending : phase === 'done' ? redesignState.ok : redesignAccent.base

  return (
    <>
      <div style={{ flex: 'none', padding: '14px 20px 0', display: 'flex', flexDirection: 'column', gap: 9 }}>
        <span
          role="progressbar"
          aria-label={LOT_LABELS.progressAria}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          style={{ height: 4, borderRadius: 2, background: redesignHairline.strong, display: 'flex', overflow: 'hidden' }}
        >
          <span style={{ width: `${pct.toFixed(1)}%`, background: bar }} />
        </span>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 5 }}>
          <span style={monoCaps(10, '0.12em', redesignText.secondary)}>{LOT_LABELS.parentsSection(rows.length)}</span>
          <span style={monoCaps(10, '0.06em')}>{LOT_LABELS.parentsCount}</span>
        </div>
      </div>
      <ol
        data-testid="lot-parents"
        style={{ flex: 1, minHeight: 0, overflowY: 'auto', listStyle: 'none', margin: 0, padding: '5px 20px 9px' }}
      >
        {rows.map((row) => {
          const color = row.state === 'done' ? redesignText.body : row.state === 'now' ? redesignText.strong : redesignText.secondary
          return (
            <li
              key={row.parentNodeId}
              style={{
                display: 'grid',
                gridTemplateColumns: '14px minmax(0, 1fr) auto',
                columnGap: 9,
                alignItems: 'center',
                padding: '6px 0',
                borderBottom: `1px solid ${redesignHairline.standard}`,
              }}
            >
              <ParentMarker state={row.state} />
              <span style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
                <span style={{ fontSize: '13px', color, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {titleOf(row.parentNodeId)}
                </span>
                <span style={monoCaps(10, '0.04em')}>
                  {row.level === null ? LOT_LABELS.unreached : LOT_LABELS.level(row.level)}
                </span>
              </span>
              <span style={{ fontFamily: redesignFont.mono, fontSize: '10.5px', color }}>{`${row.done} / ${row.total}`}</span>
            </li>
          )
        })}
      </ol>
      <div style={footerStyle}>
        <dl style={figuresStyle}>
          <dt style={dtStyle}>{LOT_LABELS.pending}</dt>
          <dd style={ddStyle(redesignState.pending)} data-testid="lot-pending">{pending}</dd>
          <dt style={dtStyle}>{LOT_LABELS.tokens}</dt>
          <dd style={ddStyle()} data-testid="lot-tokens">
            {`≈ ${groupThousands(spentTokens(job))}`}
            <span style={{ color: redesignText.muted }}>{`${LOT_LABELS.of}≈ ${groupThousands(Math.round(job.prompt_tokens + job.completion_tokens))}`}</span>
          </dd>
          <dt style={dtStyle}>{LOT_LABELS.cost}</dt>
          <dd style={ddStyle()} data-testid="lot-cost">
            {formatLotEuros(job.spent_cost_eur)}
            <span style={{ color: redesignText.muted }}>{`${LOT_LABELS.of}≈ ${formatLotEuros(job.estimated_cost_eur)}`}</span>
          </dd>
          <dt style={dtStyle}>{LOT_LABELS.rest}</dt>
          <dd style={ddStyle()} data-testid="lot-rest">{phase === 'done' ? '—' : LOT_LABELS.restValue(rest)}</dd>
          {skipped.length > 0 && (
            <>
              <dt style={dtStyle}>{LOT_LABELS.skipped}</dt>
              <dd style={ddStyle()} data-testid="lot-skipped">
                {skipped.map(({ reason, count }) => (
                  <span key={reason} style={{ display: 'block' }}>{`${count} · ${reason}`}</span>
                ))}
              </dd>
            </>
          )}
        </dl>
        {(launchError || pollError) &&
          (launchError?.budgetQuota !== undefined ? (
            <BudgetReachedNotice quota={launchError.budgetQuota} />
          ) : (
            <p role="alert" data-testid="lot-error" style={{ margin: 0, fontSize: '12px', lineHeight: 1.5, color: redesignState.error }}>
              {launchError?.message ?? pollError}
            </p>
          ))}
        {phase === 'interrupted' && rest > 0 && (
          <button
            type="button"
            data-testid="lot-resume"
            aria-keyshortcuts="Control+Enter"
            disabled={launching || busy}
            onClick={() => void resume()}
            style={{ ...fillButton, opacity: launching || busy ? 0.7 : 1 }}
          >
            <span>{LOT_LABELS.resume(rest)}</span>
            <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', fontWeight: 400, letterSpacing: '0.05em', opacity: redesignDim.onFill }}>
              CTRL+↵
            </span>
          </button>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          {phase === 'running' && (
            <button type="button" data-testid="lot-interrupt" onClick={() => void cancel()} style={outlineButton}>
              {LOT_LABELS.interrupt}
            </button>
          )}
          {(phase === 'interrupted' || phase === 'done') && pending > 0 && (
            <button
              type="button"
              data-testid="lot-review"
              onClick={() => useSceneLotStore.getState().openReview()}
              style={{ ...drawerLinkStyle, color: redesignText.body }}
            >
              {LOT_LABELS.reviewEntry}
            </button>
          )}
          {phase === 'interrupted' && (
            <button
              type="button"
              data-testid="lot-abandon"
              disabled={busy}
              onClick={() => void abandon()}
              style={{ ...drawerLinkStyle, opacity: busy ? 0.55 : 1, cursor: busy ? 'not-allowed' : 'pointer' }}
            >
              {LOT_LABELS.abandon}
            </button>
          )}
          {phase === 'done' && (
            <button type="button" data-testid="lot-new" onClick={() => void abandon()} style={{ ...drawerLinkStyle, color: redesignText.body }}>
              {LOT_LABELS.newLot}
            </button>
          )}
        </div>
      </div>
    </>
  )
}
