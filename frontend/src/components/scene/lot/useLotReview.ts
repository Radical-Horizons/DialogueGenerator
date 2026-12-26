/** Revue d'un lot : la file dérivée du job et des nœuds, la réplique courante, garder, rejeter, parcourir. */
import { useCallback, useMemo, useRef, useState } from 'react'
import { useSceneSheet } from '../../../hooks/useSceneSheet'
import { useGraphStore } from '../../../store/graphStore'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import { useWriteSlotStore } from '../../../store/writeSlotStore'
import { LOT_LABELS, lotReviewQueue, nextPending, nodeStatusMap } from '../../../utils/sceneLotModel'
import { scriptNodeTitle, type ScriptNode } from '../../../utils/scriptPath'
import { useOpenSceneLot } from './useSceneLot'

export type LotReview = ReturnType<typeof useLotReview>

export function useLotReview() {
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

  // Gestes stables d'un rendu à l'autre : ils lisent la file du dernier rendu.
  const latest = useRef({ queue, current, index: currentIndex, busy })
  latest.current = { queue, current, index: currentIndex, busy }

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

  return {
    job,
    playerName,
    nodesById,
    queue,
    current,
    currentIndex,
    counts,
    busy,
    error,
    titleOf,
    select,
    keep,
    reject,
    move,
    jumpPending,
  }
}
