/**
 * Fil de la lecture (board `Main`) : le chemin suivi bloc par bloc et les compteurs de la
 * scène. Aside de 220 px à partir de 1280 px ; en dessous, popover ouvert par « FIL ▾ ».
 */
import { MenuChevron } from '../../shared/MenuChevron'
import { isComparingReplies } from '../../../store/replyComparisonStore'
import { useRewriteStore } from '../../../store/rewriteStore'
import { REWRITE_LABELS } from '../rewrite/rewriteLabels'
import { useEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react'
import {
  redesignAccent,
  redesignControl,
  redesignHairline,
  redesignPalette,
  redesignState,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import { layer } from '../../../theme/layers'
import { groupThousands, type ScriptCounters } from '../../../utils/scriptPath'
import { monoText } from './scriptModel'
import { useScenePhone, useSceneTargetHeight } from '../../../hooks/useSceneBinderLayout'
import { SCENE_TOUCH_TARGET_PX } from '../shell/binderStyles'

export interface ThreadEntry {
  key: string
  name: string
  sub: string
  /** Suite à écrire : pastille pointillée. */
  open: boolean
  onSelect: () => void
}

interface ThreadProps {
  entries: ThreadEntry[]
  counters: ScriptCounters
  /** Entrée du lot (story 20.12 lot B) ; absente sans droit au tiroir. */
  lotEntry?: ReactNode
  /** Sens de TAB : « TAB · À VALIDER SUIVANTE » tant qu'une réplique du lot attend (lot C). */
  tabHint?: string
}

function ThreadContent({ entries, counters, lotEntry, tabHint = 'TAB · SUITE VIDE SUIVANTE' }: ThreadProps) {
  // Proposition de réécriture ouverte (story 20.13) : TAB et ÉCHAP lui appartiennent.
  const rewriteProposed = useRewriteStore((state) => state.active?.status === 'proposal')
  const phone = useScenePhone()
  const rows: Array<[string, string, boolean]> = [
    ['RÉPLIQUES', groupThousands(counters.replies), false],
    ['MOTS', groupThousands(counters.words), false],
    ['LECTURE', `≈ ${groupThousands(counters.minutes)} MIN`, false],
    ['SUITES À ÉCRIRE', groupThousands(counters.openSlots), false],
    ['RÉPONSES VIDES', groupThousands(counters.emptyResponses), true],
  ]
  return (
    <>
      <span style={{ ...monoText(10, '0.12em'), color: redesignText.label }}>FIL — CHEMIN SUIVI</span>
      <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {entries.map((entry) => (
          <li key={entry.key} style={{ paddingBottom: phone ? 0 : 12 }}>
            <button
              type="button"
              onClick={entry.onSelect}
              style={{
                width: '100%',
                minHeight: phone ? SCENE_TOUCH_TARGET_PX : undefined,
                alignItems: phone ? 'center' : undefined,
                display: 'grid',
                gridTemplateColumns: '14px minmax(0, 1fr)',
                columnGap: 9,
                padding: 0,
                border: 'none',
                background: 'transparent',
                textAlign: 'left',
                fontFamily: 'inherit',
                cursor: 'pointer',
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  marginTop: 4,
                  width: 9,
                  height: 9,
                  boxSizing: 'border-box',
                  borderRadius: 99,
                  border: `1.5px ${entry.open ? 'dashed' : 'solid'} ${entry.open ? redesignText.label : redesignAccent.base}`,
                  background: entry.open ? 'transparent' : redesignAccent.base,
                }}
              />
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                <span
                  style={{
                    fontSize: '12.5px',
                    color: entry.open ? redesignText.secondary : redesignText.strong,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {entry.name}
                </span>
                <span style={{ ...monoText(10, '0.04em'), color: redesignText.muted }}>{entry.sub}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
      <span aria-hidden="true" style={{ height: 1, flex: 'none', background: redesignHairline.standard }} />
      <dl
        aria-label="Compteurs de la scène"
        style={{
          ...monoText(10, '0.04em'),
          margin: 0,
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) auto',
          gap: '7px 9px',
        }}
      >
        {rows.map(([label, value, pending]) => (
          <div key={label} style={{ display: 'contents' }}>
            <dt style={{ color: redesignText.label }}>{label}</dt>
            <dd style={{ margin: 0, color: pending ? redesignState.pending : redesignText.body }}>{value}</dd>
          </div>
        ))}
      </dl>
      {lotEntry}
      {/* Touches du clavier : rien à en dire au téléphone (story 20.18 lot A). */}
      {!phone && (
      <span
        data-testid="script-thread-keys"
        style={{ ...monoText(10, '0.05em'), lineHeight: 1.5, color: redesignText.label }}
      >
        {rewriteProposed ? (
          <>
            {REWRITE_LABELS.threadAccept}
            <br />
            {REWRITE_LABELS.threadRefuse}
          </>
        ) : (
          <>
            {tabHint}
            <br />
            CTRL+CLIC · OUVRIR DANS LE GRAPHE
          </>
        )}
      </span>
      )}
    </>
  )
}

export function ScriptThreadAside(props: ThreadProps) {
  return (
    <aside
      aria-label="Fil de la lecture"
      style={{
        width: 220,
        flex: 'none',
        boxSizing: 'border-box',
        padding: '34px 20px',
        borderLeft: `1px solid ${redesignHairline.standard}`,
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        overflowY: 'auto',
      }}
    >
      <ThreadContent {...props} />
    </aside>
  )
}

export const SCRIPT_THREAD_POPOVER_ID = 'script-thread-popover'

export function ScriptThreadButton({
  open,
  onToggle,
  buttonRef,
}: {
  open: boolean
  onToggle: () => void
  buttonRef: RefObject<HTMLButtonElement>
}) {
  const height = useSceneTargetHeight(28)
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-expanded={open}
      aria-haspopup="dialog"
      aria-controls={SCRIPT_THREAD_POPOVER_ID}
      onClick={onToggle}
      style={{
        ...monoText(10, '0.08em'),
        flex: 'none',
        height,
        padding: '0 10px',
        borderRadius: 6,
        border: `1px solid ${redesignControl.border}`,
        background: open ? redesignSurface.nodeHeader : 'transparent',
        color: redesignText.body,
        whiteSpace: 'nowrap',
        cursor: 'pointer',
      }}
    >
      FIL <MenuChevron />
    </button>
  )
}

/**
 * Même contenu que l'aside ; ÉCHAP ou le choix d'une ligne ferment et rendent le focus au
 * bouton, un clic dehors ferme.
 */
export function ScriptThreadPopover({
  entries,
  counters,
  lotEntry,
  tabHint,
  onClose,
  returnFocusRef,
}: ThreadProps & {
  onClose: () => void
  returnFocusRef: RefObject<HTMLButtonElement>
}) {
  const panelRef = useRef<HTMLDivElement>(null)
  const closingEntries = useMemo(
    () =>
      entries.map((entry) => ({
        ...entry,
        onSelect: () => {
          onClose()
          returnFocusRef.current?.focus()
          entry.onSelect()
        },
      })),
    [entries, onClose, returnFocusRef],
  )
  useEffect(() => {
    panelRef.current?.focus()
    const close = () => {
      onClose()
      returnFocusRef.current?.focus()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || isComparingReplies()) return
      event.preventDefault()
      event.stopPropagation()
      close()
    }
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (!target) return
      if (panelRef.current?.contains(target) || returnFocusRef.current?.contains(target)) return
      onClose()
    }
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('pointerdown', onPointerDown, true)
    }
  }, [onClose, returnFocusRef])

  return (
    <div
      ref={panelRef}
      id={SCRIPT_THREAD_POPOVER_ID}
      role="dialog"
      aria-label="Fil de la lecture"
      tabIndex={-1}
      className="dg-focus-panel"
      style={{
        position: 'absolute',
        top: 9,
        right: 14,
        zIndex: layer.inlinePopover,
        width: 260,
        maxWidth: 'calc(100% - 28px)',
        maxHeight: 'calc(100% - 18px)',
        overflowY: 'auto',
        boxSizing: 'border-box',
        padding: '20px',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        borderRadius: 8,
        border: `1px solid ${redesignPalette.border}`,
        background: redesignSurface.panel,
        boxShadow: redesignPalette.shadow,
      }}
    >
      <ThreadContent entries={closingEntries} counters={counters} lotEntry={lotEntry} tabHint={tabHint} />
    </div>
  )
}
