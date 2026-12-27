/**
 * Tiroir Lot (story 20.12 lot B, board `Lot`) : réglage (portée, filtres, estimation), puis
 * lot en cours, interrompu ou terminé. Comptes, tokens et euros viennent du serveur (aperçu et
 * job) ; aucun appel de génération avant « Générer n suites » / CTRL+↵.
 */
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { useModalDrawer } from '../../../hooks/useModalDrawer'
import { useGraphStore } from '../../../store/graphStore'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import { redesignFont, redesignHairline, redesignState, redesignText } from '../../../theme/redesignTokens'
import {
  errorCount,
  interruptionReason,
  LOT_DRAWER_ID,
  LOT_LABELS,
  lotPhase,
  okCount,
  remainingCount,
  scopeCounts,
  slotPath,
} from '../../../utils/sceneLotModel'
import { groupThousands } from '../../../utils/scriptPath'
import { monoCaps } from '../shell/contextDrawerStyles'
import { DrawerFrame } from '../shell/DrawerFrame'
import { LotProgress } from './LotProgress'
import { LotSetup } from './LotSetup'

const LOT_DRAWER_WIDTH = 380

export interface SceneLotDrawerProps {
  onClose: () => void
  returnFocusRef: RefObject<HTMLElement>
  inertRootRef?: RefObject<HTMLElement>
}

function useNodeTitle(): (nodeId: string) => string {
  const nodes = useGraphStore((s) => s.nodes)
  return useMemo(() => {
    const titles = new Map(
      nodes.map((node) => {
        const title = (node.data as { title?: unknown } | undefined)?.title
        return [node.id, typeof title === 'string' && title.trim() ? title.trim() : node.id]
      }),
    )
    return (nodeId: string) => titles.get(nodeId) ?? nodeId
  }, [nodes])
}

function useHeader(titleOf: (id: string) => string) {
  const job = useSceneLotStore((s) => s.job)
  const preview = useSceneLotStore((s) => s.preview)
  const phase = lotPhase(job)
  if (!job || phase === 'setup') {
    const raw = scopeCounts(preview, 'scene')?.raw_count ?? null
    return {
      label: LOT_LABELS.setupHeader,
      labelColor: redesignText.secondary,
      num: raw === null ? '—' : groupThousands(raw),
      title: LOT_LABELS.setupTitle(raw ?? 0),
      sub: LOT_LABELS.setupSub,
    }
  }
  const done = okCount(job)
  const rest = remainingCount(job)
  if (phase === 'running') {
    const slot = job.slots.find((entry) => entry.key === job.detail)
    return {
      label: LOT_LABELS.runningHeader,
      labelColor: redesignText.secondary,
      num: `${done} / ${job.total}`,
      title: LOT_LABELS.lotTitle,
      sub: LOT_LABELS.runningLine(slot ? slotPath(slot, titleOf) : ''),
    }
  }
  if (phase === 'interrupted') {
    const reason = interruptionReason(job)
    return {
      label: LOT_LABELS.interruptedHeader,
      labelColor: redesignState.pending,
      num: `${done} / ${job.total}`,
      title: LOT_LABELS.lotTitle,
      sub: reason + (rest > 0 ? LOT_LABELS.resumeLine(rest) : ''),
    }
  }
  const errors = errorCount(job)
  return {
    label: LOT_LABELS.doneHeader,
    labelColor: redesignText.secondary,
    num: `${done} / ${job.total}`,
    title: LOT_LABELS.lotTitle,
    sub: LOT_LABELS.doneLine + (errors > 0 ? LOT_LABELS.errorsLine(errors) : ''),
  }
}

export function SceneLotDrawer({ onClose, returnFocusRef, inertRootRef }: SceneLotDrawerProps) {
  const panelRef = useRef<HTMLElement>(null)
  useModalDrawer({ panelRef, onClose, returnFocusRef, inertRootRef, active: true })
  const titleOf = useNodeTitle()
  const header = useHeader(titleOf)
  const phase = useSceneLotStore((s) => lotPhase(s.job))

  // CTRL+↵ dans le tiroir : lancer (réglage) ou reprendre (interrompu).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || !event.ctrlKey || event.shiftKey || event.altKey) return
      const panel = panelRef.current
      if (!panel || !(event.target instanceof Node) || !panel.contains(event.target)) return
      event.preventDefault()
      const store = useSceneLotStore.getState()
      const current = lotPhase(store.job)
      if (current === 'setup') void store.launch()
      else if (current === 'interrupted') void store.resume()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [])

  return (
    <DrawerFrame
      panelRef={panelRef}
      id={LOT_DRAWER_ID}
      label={LOT_LABELS.drawerAria}
      testId="scene-lot-drawer"
      width={LOT_DRAWER_WIDTH}
      data-phase={phase}
    >
      <div
        style={{
          flex: 'none',
          padding: '20px 20px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: 9,
          borderBottom: `1px solid ${redesignHairline.standard}`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span data-testid="lot-drawer-label" style={monoCaps(10, '0.12em', header.labelColor)}>
            {header.label}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label={LOT_LABELS.closeAria}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              border: 'none',
              background: 'transparent',
              padding: 0,
              ...monoCaps(10, '0.06em'),
              cursor: 'pointer',
            }}
          >
            {LOT_LABELS.escape}
            <span aria-hidden="true" style={{ fontFamily: redesignFont.sans, fontSize: '15px', lineHeight: 1 }}>
              ×
            </span>
          </button>
        </div>
        <h2 data-testid="lot-drawer-title" style={{ margin: 0, fontSize: '17px', fontWeight: 500, lineHeight: 1.3, color: redesignText.strong }}>
          <span style={{ fontFamily: redesignFont.mono, fontSize: '16px', fontWeight: 400 }}>{header.num}</span> {header.title}
        </h2>
        <p data-testid="lot-drawer-sub" style={{ margin: 0, fontSize: '12.5px', lineHeight: 1.45, color: redesignText.secondary }}>
          {header.sub}
        </p>
      </div>
      {phase === 'setup' ? <LotSetup titleOf={titleOf} /> : <LotProgress titleOf={titleOf} />}
    </DrawerFrame>
  )
}
