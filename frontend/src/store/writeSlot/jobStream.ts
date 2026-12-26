/**
 * Flux SSE d'un job de génération, sans rien savoir de l'emplacement : brouillon et trace coalescés à
 * l'image, un seul événement terminal, et la perte déclarée une fois. `EventSource` se reconnecte seul
 * et le serveur reprend au dernier `id` reçu : une coupure n'est une perte qu'après le délai de grâce.
 */
import {
  readGenerationDraft,
  type GenerationDraft,
  type GraphGenerationEvent,
} from '../../api/graphGenerationJobs'
import { createStallWatchdog, SSE_HEARTBEAT_EVENT } from '../../utils/sseStallWatchdog'
import { isPageUnloading } from '../../utils/pageUnload'

/** Délai laissé à `EventSource` pour se reconnecter avant de déclarer le flux perdu. */
export const WRITE_SLOT_RECONNECT_GRACE_MS = 10_000

/** Ce qui est arrivé depuis la dernière image. */
export interface JobProgress {
  draft?: GenerationDraft
  trace: string
  costEngagedUsd?: number
  receivedTokens?: number
}

export type JobEnd = Extract<GraphGenerationEvent, { type: 'complete' | 'error' | 'cancelled' }>

/** Seules ces fins ferment le flux : un événement d'avancement de plus au serveur ne coupe rien. */
const JOB_ENDS: ReadonlySet<string> = new Set<JobEnd['type']>(['complete', 'error', 'cancelled'])
const isJobEnd = (event: GraphGenerationEvent): event is JobEnd => JOB_ENDS.has(event.type)

export interface JobStreamHandlers {
  onProgress: (progress: JobProgress) => void
  /** Le flux est déjà refermé. */
  onEnd: (event: JobEnd) => void
  /** Serveur injoignable ou muet ; le flux est déjà refermé. */
  onLost: () => void
}

export interface JobStream {
  close: () => void
}

/** Une image : `requestAnimationFrame`, ou ~16 ms là où il n'existe pas. */
function onNextFrame(callback: () => void): () => void {
  if (typeof requestAnimationFrame === 'function') {
    const id = requestAnimationFrame(callback)
    return () => cancelAnimationFrame(id)
  }
  const timer = setTimeout(callback, 16)
  return () => clearTimeout(timer)
}

export function openJobStream(url: string, handlers: JobStreamHandlers): JobStream {
  const source = new EventSource(url)
  let closed = false
  let pending: JobProgress | null = null
  let cancelFrame: (() => void) | null = null
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null

  const clearReconnect = () => {
    if (reconnectTimer !== null) clearTimeout(reconnectTimer)
    reconnectTimer = null
  }
  const flush = () => {
    cancelFrame?.()
    cancelFrame = null
    const progress = pending
    pending = null
    if (progress) handlers.onProgress(progress)
  }
  const close = () => {
    closed = true
    clearReconnect()
    stall.stop()
    cancelFrame?.()
    cancelFrame = null
    source.close()
  }
  const lose = () => {
    // Onglet masqué : aucune image ne passe, le texte déjà reçu attend encore ici.
    flush()
    close()
    handlers.onLost()
  }
  const stall = createStallWatchdog(() => {
    if (!isPageUnloading()) lose()
  })

  source.addEventListener(SSE_HEARTBEAT_EVENT, stall.kick)
  source.onopen = () => {
    clearReconnect()
    stall.kick()
  }
  source.onmessage = (message: MessageEvent) => {
    clearReconnect()
    stall.kick()
    let event: GraphGenerationEvent
    try {
      event = JSON.parse(message.data) as GraphGenerationEvent
    } catch {
      return
    }
    pending ??= { trace: '' }
    if (typeof event.cost_engaged_usd === 'number') pending.costEngagedUsd = event.cost_engaged_usd
    if (typeof event.received_tokens === 'number') pending.receivedTokens = event.received_tokens
    if (!isJobEnd(event)) {
      if (event.type === 'draft') pending.draft = readGenerationDraft(event.draft) ?? pending.draft
      else if (event.type === 'trace' && typeof event.delta === 'string') pending.trace += event.delta
      cancelFrame ??= onNextFrame(flush)
      return
    }
    flush()
    close()
    handlers.onEnd(event)
  }
  source.onerror = () => {
    if (closed || isPageUnloading()) return
    if (source.readyState === EventSource.CLOSED) lose()
    else reconnectTimer ??= setTimeout(lose, WRITE_SLOT_RECONNECT_GRACE_MS)
  }
  return { close }
}
