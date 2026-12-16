/**
 * Client factice des jobs de génération diffusée (emplacement à écrire, story 20.11) : POST de
 * création, flux SSE et annulation sont simulés avec `page.route`, aucun appel LLM ne part.
 *
 * Deux régimes de flux :
 * - `instant` : tous les événements d'un job dans une seule réponse (le client les lit d'un bloc).
 * - `progressive` : UN événement par réponse, `retry: 50` et `id:` ; le client (`EventSource`) se
 *   reconnecte avec `Last-Event-ID` et le gestionnaire sert l'événement suivant. Le brouillon
 *   apparaît alors avant `complete`, ce qui laisse le temps de voir « TRACE ▸ » ou d'interrompre.
 *   Après le dernier événement d'un job « tenu » (`hold`), le flux reste ouvert à vide.
 */
import type { Page, Route } from '@playwright/test'

/** Délai de reconnexion annoncé au client entre deux événements d'un flux progressif. */
export const SSE_RETRY_MS = 50

/** Flux tenu à vide : une reconnexion par seconde, loin de la tolérance du client. */
const HOLD_RETRY_MS = 1_000

export const GRAPH_JOBS_PATH = '/api/v1/unity-dialogues/graph/generate-node/jobs'
export const OPENING_JOBS_PATH = '/api/v1/dialogues/generate/jobs'

export type JobEvent = Record<string, unknown>

export interface WriteSlotJobOptions {
  /** `graph` (défaut) : `generate-node/jobs` ; `opening` : première réplique d'une scène vide. */
  kind?: 'graph' | 'opening'
  /** Événements du job n° `index` (0 pour le premier), selon le corps de sa requête. */
  events: (index: number, request: Record<string, unknown>) => JobEvent[]
  /** Un événement par réponse, reprise par `Last-Event-ID`. */
  progressive?: boolean
  /** Progressif : le flux reste ouvert (à vide) après ses événements, jusqu'à l'annulation. */
  hold?: boolean | ((index: number) => boolean)
  /** Refus à la création (429 budget, 422…) : aucun job n'existe. */
  reject?: { status: number; body: unknown } | ((index: number, request: Record<string, unknown>) => { status: number; body: unknown } | null)
  /** Réponse à l'annulation (défaut : succès, brouillon vide). */
  cancelResponse?: Record<string, unknown>
}

export interface WriteSlotJobMock {
  /** Corps JSON de chaque POST de création, dans l'ordre d'arrivée. */
  requests: Array<Record<string, unknown>>
  /** Identifiants des jobs créés (même ordre que `requests`, refus exclus). */
  jobIds: string[]
  /** Identifiants des jobs annulés (POST …/cancel). */
  cancelled: string[]
  /**
   * Ajoute un événement au job n° `index` (progressif) : un flux tenu le sert à sa reconnexion
   * suivante (≤ 1 s). Sert à finir un job après avoir vérifié son état intermédiaire.
   */
  append: (index: number, event: JobEvent) => void
}

export const sseEvent = (payload: JobEvent, id: number, retry?: number): string =>
  `${retry === undefined ? '' : `retry: ${retry}\n`}id: ${id}\ndata: ${JSON.stringify(payload)}\n\n`

export const draftEvent = (
  line: string,
  extra: { title?: string; choices?: string[]; costUsd?: number; tokens?: number } = {},
): JobEvent => ({
  type: 'draft',
  draft: { title: extra.title ?? '', line, choices: extra.choices ?? [] },
  cost_engaged_usd: extra.costUsd ?? 0,
  received_tokens: extra.tokens ?? line.length,
})

export const traceEvent = (delta: string): JobEvent => ({ type: 'trace', delta, cost_engaged_usd: 0, received_tokens: 0 })

export const completeEvent = (result: JobEvent, extra: { costUsd?: number; callId?: string | null } = {}): JobEvent => ({
  type: 'complete',
  cost_usd: extra.costUsd ?? 0,
  received_tokens: 12,
  ...(extra.callId === undefined ? {} : { call_id: extra.callId }),
  result,
})

/** Résultat `generate-node` d'un seul nœud relié à la réponse (ou à `nextNode`) du parent. */
export function singleNodeResult(
  parentNodeId: string,
  node: { id: string; speaker?: string; line: string; choices?: unknown[] },
  link: { choiceIndex?: number | null; connectionType?: string } = {},
): JobEvent {
  const viaChoice = typeof link.choiceIndex === 'number'
  return {
    node: { speaker: 'E2E', choices: [], ...node },
    suggested_connections: [
      {
        from: parentNodeId,
        to: node.id,
        ...(viaChoice ? { via_choice_index: link.choiceIndex } : {}),
        connection_type: link.connectionType ?? (viaChoice ? 'choice' : 'nextNode'),
      },
    ],
    parent_node_id: parentNodeId,
  }
}

const jsonRoute = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

/**
 * Installe les routes du job (création, flux, annulation) et renvoie ce qu'elles ont reçu.
 * À appeler avant l'ouverture de la scène.
 */
export async function mockWriteSlotJobs(page: Page, options: WriteSlotJobOptions): Promise<WriteSlotJobMock> {
  const base = options.kind === 'opening' ? OPENING_JOBS_PATH : GRAPH_JOBS_PATH
  const mock: WriteSlotJobMock = {
    requests: [],
    jobIds: [],
    cancelled: [],
    append: (index, event) => {
      const jobId = mock.jobIds[index]
      if (jobId === undefined) throw new Error(`Aucun job n° ${index}`)
      eventsByJob.get(jobId)?.push(event)
    },
  }
  const eventsByJob = new Map<string, JobEvent[]>()
  const holdByJob = new Map<string, boolean>()
  const servedByJob = new Map<string, number>()
  let attempts = 0

  await page.route(`**${base}`, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    const index = attempts
    attempts += 1
    const request = (route.request().postDataJSON() ?? {}) as Record<string, unknown>
    mock.requests.push(request)
    const reject = typeof options.reject === 'function' ? options.reject(index, request) : options.reject ?? null
    if (reject) return jsonRoute(route, reject.status, reject.body)
    const jobId = `job-e2e-${mock.jobIds.length}`
    mock.jobIds.push(jobId)
    eventsByJob.set(jobId, options.events(mock.jobIds.length - 1, request))
    holdByJob.set(
      jobId,
      typeof options.hold === 'function' ? options.hold(mock.jobIds.length - 1) : Boolean(options.hold),
    )
    return jsonRoute(route, 202, { job_id: jobId, stream_url: `${base}/${jobId}/stream`, status: 'running' })
  })

  await page.route(`**${base}/*/stream**`, async (route) => {
    const jobId = route.request().url().match(/\/jobs\/([^/]+)\/stream/)?.[1] ?? ''
    const events = eventsByJob.get(jobId) ?? []
    const body = (text: string) =>
      route.fulfill({ status: 200, headers: { 'cache-control': 'no-cache' }, contentType: 'text/event-stream', body: text })
    if (!options.progressive) {
      return body(events.map((event, id) => sseEvent(event, id)).join(''))
    }
    // Chromium n'expose pas `Last-Event-ID` aux routes (ni `headers()` ni `allHeaders()`, constaté
    // en 20.11 lot D) : on lit l'en-tête s'il est là, sinon on compte les événements déjà servis.
    // Le compteur n'avance que sur un événement réellement servi : un flux tenu qui reçoit un
    // événement par `append` le sert à la reconnexion suivante.
    const lastId = (await route.request().allHeaders())['last-event-id']
    const served = servedByJob.get(jobId) ?? 0
    const next = lastId === undefined ? served : Number(lastId) + 1
    if (next < events.length) servedByJob.set(jobId, next + 1)
    if (next < events.length) return body(sseEvent(events[next], next, SSE_RETRY_MS))
    // Plus rien à envoyer : flux tenu (en attente d'annulation) ou fini (le client a déjà fermé).
    return body(holdByJob.get(jobId) ? `retry: ${HOLD_RETRY_MS}\n\n` : '')
  })

  await page.route(`**${base}/*/cancel`, async (route) => {
    const jobId = route.request().url().match(/\/jobs\/([^/]+)\/cancel/)?.[1] ?? ''
    mock.cancelled.push(jobId)
    return jsonRoute(
      route,
      200,
      options.cancelResponse ?? {
        success: true,
        message: 'cancelled',
        job_id: jobId,
        draft: { title: '', line: '', choices: [] },
        cost_engaged_usd: 0,
      },
    )
  })

  return mock
}
