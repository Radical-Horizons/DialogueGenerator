/**
 * Entrée du lot dans le Fil du Script (story 20.12 lot B, board `Lot`) : sans lot, « Générer en
 * lot › · CTRL+MAJ+↵ » ; avec un lot, son état, « n / N SUITES » et « Détail › » ; s'il reste des
 * répliques À VALIDER, « n répliques à valider — revoir en série › » (lot C).
 */
import { useDrawerStore } from '../../../store/drawerStore'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import { redesignAccent, redesignFont, redesignHairline, redesignState, redesignText } from '../../../theme/redesignTokens'
import { drawerLinkStyle } from '../shell/contextDrawerStyles'
import { LOT_DRAWER_ID, LOT_LABELS, lotPhase, okCount } from '../../../utils/sceneLotModel'
import { useLotPendingCount, useOpenSceneLot } from './useSceneLot'

export function ThreadLotEntry({ onOpen }: { onOpen: () => void }) {
  const job = useOpenSceneLot()
  const drawerOpen = useDrawerStore((s) => s.open?.kind === 'lot')
  const phase = lotPhase(job)
  const pending = useLotPendingCount(job)

  if (!job || phase === 'setup') {
    return (
      <button
        type="button"
        data-testid="script-thread-lot"
        aria-expanded={drawerOpen}
        aria-controls={LOT_DRAWER_ID}
        aria-keyshortcuts="Control+Shift+Enter"
        onClick={onOpen}
        style={{ ...drawerLinkStyle, display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: redesignText.body }}
      >
        {`${LOT_LABELS.entry} ›`}
        <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', letterSpacing: '0.05em', color: redesignText.label }}>
          {LOT_LABELS.shortcut}
        </span>
      </button>
    )
  }

  const color = phase === 'interrupted' ? redesignState.pending : phase === 'done' ? redesignState.ok : redesignAccent.base
  const label =
    phase === 'running' ? LOT_LABELS.runningHeader : phase === 'interrupted' ? LOT_LABELS.interruptedHeader : LOT_LABELS.doneHeader
  return (
    <section
      aria-label="Lot"
      data-testid="script-thread-lot-state"
      style={{ display: 'flex', flexDirection: 'column', gap: 9, paddingTop: 14, borderTop: `1px solid ${redesignHairline.standard}` }}
    >
      <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
        <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: 99, background: color }} />
        <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', letterSpacing: '0.12em', color }}>{label}</span>
      </span>
      <span style={{ display: 'flex', alignItems: 'baseline', gap: 7, fontFamily: redesignFont.mono }}>
        <span style={{ fontSize: '19px', color: redesignText.strong }}>{okCount(job)}</span>
        <span style={{ fontSize: '11px', color: redesignText.muted }}>{LOT_LABELS.threadTotal(job.total)}</span>
      </span>
      {pending > 0 && (
        <button
          type="button"
          data-testid="script-thread-lot-review"
          onClick={() => useSceneLotStore.getState().openReview()}
          style={{ ...drawerLinkStyle, alignSelf: 'flex-start', fontSize: '12px', color: redesignState.pending }}
        >
          <span style={{ fontFamily: redesignFont.mono }}>{pending}</span> {LOT_LABELS.threadPending(pending)}
        </button>
      )}
      <button type="button" onClick={onOpen} style={{ ...drawerLinkStyle, alignSelf: 'flex-start', fontSize: '12px' }}>
        {LOT_LABELS.detail}
      </button>
    </section>
  )
}
