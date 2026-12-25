/**
 * Revue en série des répliques d'un lot (story 20.12 lot C, board `Lot`, état « INTERROMPU +
 * REVUE ») : un mode de la scène posé à la place de la vue. À gauche la réplique courante avec le
 * contexte de son parent, réplique et réponses corrigeables au clic ; à droite la file des
 * répliques du lot. J / K parcourent, G garde, R rejette, TAB va à la suivante À VALIDER, ÉCHAP
 * revient au Script. La file se dérive du job et des nœuds à chaque rendu (`lotReviewQueue`).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useCommandPaletteStore } from '../../../store/commandPaletteStore'
import { useGraphStore } from '../../../store/graphStore'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import { useRewriteStore } from '../../../store/rewriteStore'
import { useWriteSlotStore } from '../../../store/writeSlotStore'
import { useSceneSheet } from '../../../hooks/useSceneSheet'
import {
  redesignAccent,
  redesignControl,
  redesignDim,
  redesignFont,
  redesignHairline,
  redesignState,
  redesignText,
} from '../../../theme/redesignTokens'
import {
  choiceState,
  pad2,
  scriptChoiceChips,
  scriptNodeTitle,
  SCRIPT_OUTCOME_LABELS,
  type ScriptChoice,
  type ScriptNode,
} from '../../../utils/scriptPath'
import { choiceKeyOf } from '../../../utils/stableChoiceId'
import { DialogueLineText } from '../../shared/DialogueLineText'
import { DialogueChoiceField } from '../DialogueChoiceField'
import { DialogueLineField } from '../DialogueLineField'
import { OUTCOME_COLORS } from '../play/playModel'
import { isControlFocused, isModalOpen } from '../script/scriptKeyboard'
import { monoText } from '../script/scriptModel'
import {
  clockOf,
  interruptionReason,
  LOT_LABELS,
  lotPhase,
  lotReviewQueue,
  lotSlotChoiceKey,
  nextPending,
  nodeStatusMap,
  okCount,
  remainingCount,
  slotPath,
  type LotReviewRow,
} from '../../../utils/sceneLotModel'
import { useOpenSceneLot } from './useSceneLot'
import { registerRewriteFallback, rewriteFieldWithin } from '../rewrite/rewriteRegistry'
import { REWRITE_LABELS } from '../rewrite/rewriteLabels'
import { useRewriteAvailable } from '../rewrite/useRewriteAvailable'
import { focusIsInTextEntry } from '../../../utils/keyboardTargets'
import { theme } from '../../../theme'

export interface SceneLotReviewProps {
  /** « Revenir au script » et ÉCHAP. */
  onClose: () => void
}

/** Un champ de texte a le focus : les lettres et TAB lui appartiennent. */
const focusIsInTextField = focusIsInTextEntry

const outlineButton: CSSProperties = {
  height: 34,
  display: 'flex',
  alignItems: 'center',
  gap: 9,
  padding: '0 12px',
  borderRadius: 6,
  border: `1px solid ${redesignControl.border}`,
  background: 'transparent',
  color: redesignText.body,
  fontFamily: redesignFont.sans,
  fontSize: '12.5px',
  cursor: 'pointer',
}

const linkButton: CSSProperties = {
  border: 'none',
  background: 'transparent',
  padding: 0,
  fontFamily: redesignFont.sans,
  fontSize: '12.5px',
  color: redesignText.secondary,
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  gap: 9,
}

const keyHint: CSSProperties = { ...monoText(10, '0.05em'), color: redesignText.label }

function statusLabel(status: LotReviewRow['status']): string {
  return status === 'accepted' ? LOT_LABELS.stateKept : status === 'rejected' ? LOT_LABELS.stateRejected : LOT_LABELS.statePending
}

function statusColor(status: LotReviewRow['status']): string {
  return status === 'accepted' ? redesignState.ok : status === 'rejected' ? redesignState.error : redesignState.pending
}

function statusAria(status: LotReviewRow['status']): string {
  return status === 'accepted' ? LOT_LABELS.ariaKept : status === 'rejected' ? LOT_LABELS.ariaRejected : LOT_LABELS.ariaPending
}

function choicesOf(node: ScriptNode | undefined): ScriptChoice[] {
  return Array.isArray(node?.choices) ? (node.choices as ScriptChoice[]) : []
}

/** Fin de la réplique parente, sans marques de didascalie, sur une ligne. */
function parentTail(line: unknown): string {
  const text = typeof line === 'string' ? line.replace(/\*/g, '').replace(/\s+/g, ' ').trim() : ''
  if (!text) return ''
  return text.length > 140 ? `« …${text.slice(-140).trimStart()} »` : `« ${text} »`
}

export function SceneLotReview({ onClose }: SceneLotReviewProps) {
  const job = useOpenSceneLot()
  const graphNodes = useGraphStore((s) => s.nodes)
  const rejected = useSceneLotStore((s) => s.reviewRejected)
  const reviewCurrent = useSceneLotStore((s) => s.reviewCurrent)
  const { sheet } = useSceneSheet()
  const playerName = (sheet.pc?.name ?? 'PJ').toLocaleUpperCase('fr-FR')

  const nodesById = useMemo(
    () => new Map(graphNodes.map((node) => [node.id, { id: node.id, ...(node.data as object) } as ScriptNode])),
    [graphNodes],
  )
  const queue = useMemo(() => lotReviewQueue(job, nodeStatusMap(graphNodes), rejected), [job, graphNodes, rejected])
  const explicit = reviewCurrent === null ? -1 : queue.findIndex((row) => row.slot.key === reviewCurrent)
  // Ligne courante partie (nœud supprimé ailleurs) ou revue terminée puis nouvelle arrivée : la 1re À VALIDER.
  const currentIndex = explicit >= 0 ? explicit : nextPending(queue, -1, 1)
  const current = currentIndex >= 0 ? queue[currentIndex] : null

  const counts = useMemo(() => {
    let kept = 0
    let rejectedCount = 0
    for (const row of queue) {
      if (row.status === 'accepted') kept += 1
      else if (row.status === 'rejected') rejectedCount += 1
    }
    return { kept, rejected: rejectedCount, pending: queue.length - kept - rejectedCount }
  }, [queue])

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const titleOf = useCallback(
    (nodeId: string) => {
      const node = nodesById.get(nodeId)
      return node ? scriptNodeTitle(node) : nodeId
    },
    [nodesById],
  )

  const select = useCallback((index: number) => {
    const row = latest.current.queue[index]
    if (!row) return
    setError(null)
    useSceneLotStore.getState().setReviewCurrent(row.slot.key)
  }, [])

  /** Après G ou R : la suivante À VALIDER (en boucle), sinon la revue est terminée. */
  const advanceFrom = useCallback((index: number) => {
    const store = useSceneLotStore.getState()
    const fresh = lotReviewQueue(job, nodeStatusMap(useGraphStore.getState().nodes), store.reviewRejected)
    const next = nextPending(fresh, index, 1)
    store.setReviewCurrent(next < 0 ? null : fresh[next].slot.key)
  }, [job])

  const keep = useCallback(async () => {
    const { current: row, index } = latest.current
    if (!row || row.status !== 'pending' || latest.current.busy) return
    setBusy(true)
    setError(null)
    try {
      await useWriteSlotStore.getState().keepOption(row.nodeId)
    } finally {
      setBusy(false)
    }
    const node = useGraphStore.getState().nodes.find((n) => n.id === row.nodeId)
    if ((node?.data as { status?: unknown } | undefined)?.status === 'pending') {
      setError(LOT_LABELS.keepFailed)
      return
    }
    advanceFrom(index)
  }, [advanceFrom])

  const reject = useCallback(async () => {
    const { current: row, index } = latest.current
    if (!row || row.status !== 'pending' || latest.current.busy) return
    setBusy(true)
    setError(null)
    let removed: boolean
    try {
      removed = await useWriteSlotStore.getState().rejectReply(row.nodeId)
    } finally {
      setBusy(false)
    }
    if (!removed) {
      setError(LOT_LABELS.rejectFailed)
      return
    }
    useSceneLotStore.getState().markReviewRejected(row.slot.key)
    advanceFrom(index)
  }, [advanceFrom])

  const move = useCallback(
    (dir: 1 | -1) => {
      const { queue: rows, index } = latest.current
      if (rows.length === 0) return
      const next = index < 0 ? (dir > 0 ? 0 : rows.length - 1) : Math.max(0, Math.min(rows.length - 1, index + dir))
      select(next)
    },
    [select],
  )

  const jumpPending = useCallback(
    (dir: 1 | -1) => {
      const { queue: rows, index } = latest.current
      const next = nextPending(rows, index, dir)
      if (next >= 0 && next !== index) select(next)
    },
    [select],
  )

  const latest = useRef({ queue, current, index: currentIndex, busy })
  latest.current = { queue, current, index: currentIndex, busy }

  // Réécrire (story 20.13) : la sélection de la réplique ou d'une réponse courante, sinon toute la réplique.
  const reviewRef = useRef<HTMLDivElement>(null)
  const rewriteCurrent = useCallback((): boolean => {
    const root = reviewRef.current?.querySelector<HTMLElement>('[data-testid="lot-review-item"]')
    const row = latest.current.current
    if (!root || !row || row.status === 'rejected' || latest.current.busy) return false
    for (const container of root.querySelectorAll<HTMLElement>('[data-testid$="-field"]')) {
      const entry = rewriteFieldWithin(container, (c) => c === container)
      const range = entry?.selection()
      if (entry && range && range[0] < range[1] && entry.openRange(range[0], range[1])) return true
    }
    const line = rewriteFieldWithin(root, (c) => c.dataset.testid === 'dialogue-line-field')
    return line?.openWhole() ?? false
  }, [])
  const rewriteAvailable = useRewriteAvailableForReview()
  useEffect(() => {
    if (!rewriteAvailable) return
    return registerRewriteFallback(rewriteCurrent)
  }, [rewriteAvailable, rewriteCurrent])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return
      if (useCommandPaletteStore.getState().isOpen || isModalOpen()) return
      // Une réécriture ouverte garde ses touches : G, R, J, K, TAB et ÉCHAP n'agissent pas ici.
      const rewriteStatus = useRewriteStore.getState().active?.status
      if (rewriteStatus === 'compose' || rewriteStatus === 'loading' || rewriteStatus === 'proposal') return
      if (focusIsInTextField()) return
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key === 'Tab') {
        // Comme au Script : TAB ne quitte pas un bouton ou un lien focalisé.
        if (isControlFocused(document.activeElement)) return
        event.preventDefault()
        jumpPending(event.shiftKey ? -1 : 1)
        return
      }
      if (event.shiftKey) return
      const key = event.key.toLowerCase()
      if (key === 'j') {
        event.preventDefault()
        move(1)
      } else if (key === 'k') {
        event.preventDefault()
        move(-1)
      } else if (key === 'g' && !event.repeat) {
        event.preventDefault()
        void keep()
      } else if (key === 'r' && !event.repeat) {
        event.preventDefault()
        void reject()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, jumpPending, move, keep, reject])

  const queueRef = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const row = queueRef.current?.querySelector<HTMLElement>('[aria-current="true"]')
    if (row && typeof row.scrollIntoView === 'function') {
      row.scrollIntoView({ block: 'nearest' })
    }
  }, [currentIndex])

  if (!job) return null
  const phase = lotPhase(job)
  const done = okCount(job)
  const rest = remainingCount(job)
  const lotColor = phase === 'interrupted' ? redesignState.pending : phase === 'done' ? redesignState.ok : redesignAccent.base
  const bannerLabel =
    phase === 'running'
      ? `${LOT_LABELS.runningHeader} · ${done} / ${job.total}`
      : phase === 'interrupted'
        ? `${LOT_LABELS.interruptedHeader} · ${done} / ${job.total}`
        : `${LOT_LABELS.doneHeader} · ${done} / ${job.total}`
  const bannerText =
    phase === 'running'
      ? LOT_LABELS.bannerRunning
      : phase === 'interrupted'
        ? interruptionReason(job) + (rest > 0 ? LOT_LABELS.resumeLine(rest) : '')
        : LOT_LABELS.doneLine
  const total = Math.max(1, queue.length)
  const reviewed = counts.kept + counts.rejected

  return (
    <div ref={reviewRef} data-testid="scene-lot-review" style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex' }}>
      <section
        aria-label={LOT_LABELS.reviewAria}
        style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column' }}
      >
        <div
          data-testid="lot-review-banner"
          style={{
            flex: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: 9,
            padding: '9px 40px',
            borderBottom: `1px solid ${redesignHairline.standard}`,
            background: phase === 'interrupted' ? redesignState.pendingTint : 'transparent',
          }}
        >
          <span aria-hidden="true" style={{ width: 6, height: 6, flex: 'none', borderRadius: 99, background: lotColor }} />
          <span style={{ ...monoText(10, '0.06em'), flex: 'none', color: lotColor }}>{bannerLabel}</span>
          <span
            style={{
              minWidth: 0,
              fontSize: '12.5px',
              color: redesignText.secondary,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {bannerText}
          </span>
          <span style={{ flex: 1 }} />
          {phase === 'interrupted' && rest > 0 && (
            <button
              type="button"
              data-testid="lot-review-resume"
              disabled={job.busy === true}
              onClick={() => void useSceneLotStore.getState().resume()}
              style={{ ...linkButton, color: redesignText.body, opacity: job.busy ? 0.55 : 1 }}
            >
              {LOT_LABELS.bannerResume}
            </button>
          )}
        </div>

        <div style={{ flex: 'none', padding: '11px 40px 5px' }}>
          <div style={{ maxWidth: 680, margin: '0 auto', display: 'flex', alignItems: 'center', gap: 14 }}>
            <span style={{ ...monoText(10, '0.12em'), color: redesignText.label }}>{LOT_LABELS.reviewTitle}</span>
            <span data-testid="lot-review-position" style={{ ...monoText(11, '0.04em'), color: redesignText.strong }}>
              {current
                ? `${pad2(currentIndex + 1)} / ${pad2(queue.length)}`
                : `${pad2(queue.length)} / ${pad2(queue.length)}`}
            </span>
            <span
              role="img"
              aria-label={LOT_LABELS.reviewedAria(reviewed, queue.length)}
              style={{
                width: 64,
                height: 3,
                flex: 'none',
                borderRadius: 2,
                background: redesignHairline.strong,
                display: 'flex',
                overflow: 'hidden',
              }}
            >
              <span style={{ width: `${((counts.kept / total) * 100).toFixed(1)}%`, background: redesignState.ok }} />
              <span style={{ width: `${((counts.rejected / total) * 100).toFixed(1)}%`, background: redesignState.error }} />
            </span>
            <span
              data-testid="lot-review-path"
              style={{
                ...monoText(10, '0.06em'),
                minWidth: 0,
                color: redesignText.secondary,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {current ? slotPath(current.slot, titleOf) : ''}
            </span>
            <span style={{ flex: 1 }} />
            <button type="button" data-testid="lot-review-close" onClick={onClose} style={linkButton}>
              {LOT_LABELS.back}
              <span style={keyHint}>{LOT_LABELS.escape}</span>
            </button>
          </div>
        </div>

        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0 40px' }}>
          {current ? (
            <ReviewItem
              row={current}
              parent={nodesById.get(current.slot.parent_node_id)}
              node={nodesById.get(current.nodeId)}
              playerName={playerName}
            />
          ) : (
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
          )}
        </div>

        {current && (
          <div style={{ flex: 'none', padding: '9px 40px', borderTop: `1px solid ${redesignHairline.standard}` }}>
            {error && (
              <p
                role="alert"
                data-testid="lot-review-error"
                style={{ maxWidth: 680, margin: '0 auto 9px', fontSize: '12px', color: redesignState.error }}
              >
                {error}
              </p>
            )}
            <div style={{ maxWidth: 680, margin: '0 auto', display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
              <button
                type="button"
                data-testid="lot-review-keep"
                aria-keyshortcuts="G"
                disabled={busy || current.status !== 'pending'}
                onClick={() => void keep()}
                style={{
                  ...outlineButton,
                  border: 'none',
                  padding: '0 14px',
                  background: redesignAccent.fill,
                  color: theme.button.primary.color,
                  fontSize: '13px',
                  fontWeight: 600,
                  opacity: busy || current.status !== 'pending' ? 0.55 : 1,
                  cursor: busy || current.status !== 'pending' ? 'not-allowed' : 'pointer',
                }}
              >
                {LOT_LABELS.keep}
                <span style={{ ...monoText(10, '0.05em'), fontWeight: 400, opacity: redesignDim.onFill }}>G</span>
              </button>
              <button
                type="button"
                data-testid="lot-review-reject"
                aria-keyshortcuts="R"
                disabled={busy || current.status !== 'pending'}
                onClick={() => void reject()}
                style={{
                  ...outlineButton,
                  opacity: busy || current.status !== 'pending' ? 0.55 : 1,
                  cursor: busy || current.status !== 'pending' ? 'not-allowed' : 'pointer',
                }}
              >
                {LOT_LABELS.reject}
                <span style={keyHint}>R</span>
              </button>
              {rewriteAvailable && (
                <button
                  type="button"
                  data-testid="lot-review-rewrite"
                  aria-keyshortcuts="Control+K"
                  disabled={busy || current.status === 'rejected'}
                  // Garder la sélection du texte : sans elle, la réécriture prend toute la réplique.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => void rewriteCurrent()}
                  style={{
                    ...outlineButton,
                    opacity: busy || current.status === 'rejected' ? 0.55 : 1,
                    cursor: busy || current.status === 'rejected' ? 'not-allowed' : 'pointer',
                  }}
                >
                  {REWRITE_LABELS.reviewButton}
                  <span style={keyHint}>CTRL+K</span>
                </button>
              )}
              <span style={{ flex: 1 }} />
              <span style={{ fontSize: '12px', color: redesignText.muted }}>{LOT_LABELS.correctHint}</span>
              <span aria-hidden="true" style={{ width: 1, height: 16, background: redesignHairline.strong }} />
              <button
                type="button"
                data-testid="lot-review-prev"
                aria-label={LOT_LABELS.prevAria}
                aria-keyshortcuts="K"
                onClick={() => move(-1)}
                style={{ ...outlineButton, ...monoText(10, '0.06em'), padding: '0 10px' }}
              >
                ‹ K
              </button>
              <button
                type="button"
                data-testid="lot-review-next"
                aria-label={LOT_LABELS.nextAria}
                aria-keyshortcuts="J"
                onClick={() => move(1)}
                style={{ ...outlineButton, ...monoText(10, '0.06em'), padding: '0 10px' }}
              >
                J ›
              </button>
            </div>
          </div>
        )}
      </section>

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
            const isCurrent = index === currentIndex && current !== null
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
    </div>
  )
}

function ReviewItem({
  row,
  parent,
  node,
  playerName,
}: {
  row: LotReviewRow
  parent: ScriptNode | undefined
  node: ScriptNode | undefined
  playerName: string
}) {
  const parentChoices = choicesOf(parent)
  const key = lotSlotChoiceKey(row.slot)
  const followedIndex = parentChoices.findIndex((choice, i) => choiceKeyOf(choice, i) === key)
  const followed = followedIndex >= 0 ? parentChoices[followedIndex] : undefined
  const followedText = typeof followed?.text === 'string' ? followed.text.trim() : ''
  const outcome = row.slot.outcome_rank ?? null
  const tail = parentTail(parent?.line)
  // Rejetée : le nœud est parti, la file montre le texte reçu du lot, atténué.
  const received = (row.result.response?.node ?? {}) as ScriptNode
  const shown = row.status === 'rejected' ? received : node ?? received
  const speaker = typeof shown.speaker === 'string' ? shown.speaker : ''
  const choices = choicesOf(shown)
  const live = row.status !== 'rejected' && node !== undefined
  const arrival = clockOf(row.result.finished_at)

  return (
    <div data-testid="lot-review-item" data-node-id={row.nodeId} style={{ maxWidth: 680, margin: '0 auto', padding: '9px 0 5px' }}>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 7,
          paddingBottom: 14,
          borderBottom: `1px solid ${redesignHairline.standard}`,
        }}
      >
        <p
          data-testid="lot-review-parent"
          style={{
            margin: 0,
            fontFamily: redesignFont.serif,
            fontSize: '16px',
            lineHeight: 1.5,
            color: redesignText.secondary,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          <span style={{ ...monoText(10, '0.09em'), color: redesignText.label }}>
            {`${(parent?.speaker ?? '').toLocaleUpperCase('fr-FR')}   `}
          </span>
          {parent ? tail : LOT_LABELS.outsideParent}
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: '64px minmax(0, 1fr)', alignItems: 'baseline' }}>
          <span style={{ ...monoText(10, '0.09em'), color: redesignText.label, overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {playerName}
          </span>
          <span
            data-testid="lot-review-followed"
            data-absent={followed ? undefined : 'true'}
            style={{ minWidth: 0, fontSize: '14.5px', lineHeight: 1.6 }}
          >
            {followed && followedText && <span style={{ color: redesignText.body }}>{followedText}</span>}
            {followed && !followedText && (
              <span style={{ fontStyle: 'italic', color: redesignText.muted }}>{LOT_LABELS.emptyResponse}</span>
            )}
            {followed && (scriptChoiceChips(followed).length > 0 || outcome !== null) && (
              <span style={{ display: 'inline-flex', gap: 5, marginLeft: 9, verticalAlign: 1 }}>
                {scriptChoiceChips(followed).map((chip) => (
                  <span key={chip} style={chipStyle(redesignHairline.chip, redesignText.muted)}>
                    {chip}
                  </span>
                ))}
                {outcome !== null && (
                  <span style={chipStyle(OUTCOME_COLORS[outcome], OUTCOME_COLORS[outcome])}>
                    {SCRIPT_OUTCOME_LABELS[outcome as 0 | 1 | 2 | 3]}
                  </span>
                )}
              </span>
            )}
          </span>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 9, margin: '14px 0 9px' }}>
        <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: 99, background: redesignText.label }} />
        <span style={{ ...monoText(10.5, '0.09em'), color: redesignText.secondary }}>
          {speaker.toLocaleUpperCase('fr-FR')}
        </span>
        <span data-testid="lot-review-status" data-status={row.status} style={{ ...monoText(10, '0.06em'), color: statusColor(row.status) }}>
          {statusLabel(row.status)}
        </span>
        <span style={{ flex: 1 }} />
        <span data-testid="lot-review-arrival" style={{ ...monoText(10, '0.05em'), color: redesignText.muted }}>
          {LOT_LABELS.arrivedAt(arrival)}
        </span>
      </div>

      <div style={{ opacity: row.status === 'rejected' ? redesignDim.rejected : 1 }}>
        {live ? (
          <DialogueLineField
            nodeId={row.nodeId}
            readOnly={false}
            variant="script"
            label={`Réplique de ${speaker || 'locuteur à préciser'}`}
          />
        ) : (
          <p style={{ margin: 0, fontFamily: redesignFont.serif, fontSize: 'var(--dg-reading-size, 19px)', lineHeight: 'var(--dg-reading-line, 1.6)', color: redesignText.dialogue }}>
            <DialogueLineText text={typeof shown.line === 'string' ? shown.line : ''} />
          </p>
        )}
        <div style={{ marginTop: 14 }}>
          <span style={{ display: 'block', marginBottom: 7, ...monoText(10, '0.12em'), color: row.status === 'rejected' ? redesignText.secondary : redesignText.label }}>
            {choices.length > 0 ? LOT_LABELS.responsesProposed(playerName, choices.length) : LOT_LABELS.noResponses}
          </span>
          {choices.length > 0 && (
            <ol style={{ listStyle: 'none', margin: 0, padding: 0, borderTop: `1px solid ${redesignHairline.standard}` }}>
              {choices.map((choice, index) => {
                const choiceKey = choiceKeyOf(choice, index)
                const chips = scriptChoiceChips(choice)
                return (
                  <li
                    key={choiceKey}
                    data-testid="lot-review-choice"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '28px minmax(0, 1fr) auto',
                      columnGap: 9,
                      alignItems: 'baseline',
                      padding: '6px 12px 6px 10px',
                      borderBottom: `1px solid ${redesignHairline.standard}`,
                    }}
                  >
                    <span style={{ ...monoText(11, '0'), color: redesignText.muted }}>{pad2(index + 1)}</span>
                    <span style={{ minWidth: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 9, rowGap: 5 }}>
                      <span style={{ flex: '1 1 auto', minWidth: 0 }}>
                        {live ? (
                          <DialogueChoiceField
                            nodeId={row.nodeId}
                            choiceKey={choiceKey}
                            readOnly={false}
                            variant="script"
                            label={`Réponse ${pad2(index + 1)}`}
                          />
                        ) : (
                          <span style={{ fontSize: '14.5px', lineHeight: 1.45, color: redesignText.body }}>
                            {typeof choice.text === 'string' ? choice.text : ''}
                          </span>
                        )}
                      </span>
                      {chips.map((chip) => (
                        <span key={chip} style={chipStyle(redesignHairline.chip, redesignText.muted, 18)}>
                          {chip}
                        </span>
                      ))}
                    </span>
                    <span style={{ ...monoText(10, '0.06em'), color: redesignText.muted, whiteSpace: 'nowrap' }}>
                      {choiceState(choice).label}
                    </span>
                  </li>
                )
              })}
            </ol>
          )}
        </div>
      </div>
    </div>
  )
}

function chipStyle(border: string, color: string, height = 20): CSSProperties {
  return {
    height,
    display: 'inline-flex',
    alignItems: 'center',
    padding: '0 7px',
    borderRadius: 99,
    border: `1px solid ${border}`,
    ...monoText(10, '0.06em'),
    color,
    whiteSpace: 'nowrap',
  }
}

/** Pas de réécriture au téléphone ; la revue n'est jamais ouverte en lecture seule. */
function useRewriteAvailableForReview(): boolean {
  return useRewriteAvailable(false)
}
