/**
 * Copies de reprise d'un emplacement : consignes tapées et jobs en cours (`sessionStorage`, le temps
 * de l'onglet), textes payés pas encore posés (`localStorage`, story 20.29).
 */
import type { GenerationDraft } from '../../api/graphGenerationJobs'
import type { GenerateNodeResponse } from '../../types/graph'
import { ACTIVE_STATUSES, holdsText, lostStream, type WriteSlotGeneration } from './model'
import { omitKey, type WriteSlotData } from './state'

/** Ce qu'il faut garder d'un job en cours pour rouvrir son flux après un rechargement. */
export type PersistedJob = Pick<
  WriteSlotGeneration,
  | 'kind'
  | 'opening'
  | 'choiceKey'
  | 'nodeId'
  | 'replaceIndex'
  | 'dialogueId'
  | 'target'
  | 'instructions'
  | 'model'
  | 'jobId'
  | 'expectedTokens'
  | 'startedAt'
> & { streamUrl: string }

export const JOBS_STORAGE_KEY = 'dialogueGenerator.writeSlotJobs.v1'

/** Flux d'ouverture d'avant la chaîne unique : son adresse n'existe plus, la rouvrir dirait « connexion perdue ». */
const RETIRED_STREAMS = '/api/v1/dialogues/generate/jobs/'

export function readPersistedJobs(): Record<string, PersistedJob> {
  try {
    const raw = sessionStorage.getItem(JOBS_STORAGE_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : null
    if (!parsed || typeof parsed !== 'object') return {}
    const jobs = Object.entries(parsed as Record<string, PersistedJob>)
    return Object.fromEntries(jobs.filter(([, job]) => !job.streamUrl.includes(RETIRED_STREAMS)))
  } catch {
    return {}
  }
}

export function writePersistedJobs(jobs: Record<string, PersistedJob>): void {
  try {
    if (Object.keys(jobs).length === 0) sessionStorage.removeItem(JOBS_STORAGE_KEY)
    else sessionStorage.setItem(JOBS_STORAGE_KEY, JSON.stringify(jobs))
  } catch {
    // Stockage refusé : pas de reprise, la génération en cours continue.
  }
}

export function persistedJobOf(generation: WriteSlotGeneration): PersistedJob | null {
  if (!generation.jobId || !generation.streamUrl) return null
  if (!ACTIVE_STATUSES.has(generation.status) && !lostStream(generation)) return null
  return {
    kind: generation.kind,
    opening: generation.opening,
    choiceKey: generation.choiceKey,
    nodeId: generation.nodeId,
    replaceIndex: generation.replaceIndex,
    dialogueId: generation.dialogueId,
    target: generation.target,
    instructions: generation.instructions,
    ...(generation.model ? { model: generation.model } : {}),
    jobId: generation.jobId,
    expectedTokens: generation.expectedTokens,
    startedAt: generation.startedAt,
    streamUrl: generation.streamUrl,
  }
}

const RESULTS_STORAGE_KEY = 'dialogueGenerator.writeSlotResults.v1'

/** Texte payé (résultat, ou texte partiel d'un arrêt), gardé jusqu'à ce qu'il soit posé, retiré ou sans place. */
export type PersistedResult = Omit<PersistedJob, 'streamUrl'> & {
  draft: GenerationDraft
  result: WriteSlotGeneration['result']
  /** Absent d'un résultat gardé avant ces champs : `ready`. */
  status?: WriteSlotGeneration['status']
  error?: WriteSlotGeneration['error']
  costEngagedUsd?: number
}

/** Ouverture payée, gardée avant la chaîne unique : son dialogue en texte devient le nœud reçu. */
function withReceivedNode(stored: PersistedResult): PersistedResult {
  const former = stored.result?.response as { json_content?: string; title?: string } | undefined
  if (!stored.result || !former?.json_content) return stored
  const [node] = JSON.parse(former.json_content) as Record<string, unknown>[]
  return {
    ...stored,
    result: { ...stored.result, response: { node: { title: former.title, ...node } } as unknown as GenerateNodeResponse },
  }
}

export function readPersistedResults(): Record<string, PersistedResult> {
  try {
    const raw = localStorage.getItem(RESULTS_STORAGE_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : null
    if (!parsed || typeof parsed !== 'object') return {}
    const results = Object.entries(parsed as Record<string, PersistedResult>)
    return Object.fromEntries(results.map(([key, stored]) => [key, withReceivedNode(stored)]))
  } catch {
    return {}
  }
}

export function writePersistedResults(results: Record<string, PersistedResult>): void {
  try {
    if (Object.keys(results).length === 0) localStorage.removeItem(RESULTS_STORAGE_KEY)
    else localStorage.setItem(RESULTS_STORAGE_KEY, JSON.stringify(results))
  } catch (error) {
    console.warn('Résultat reçu non gardé sur ce poste :', error)
  }
}

export function persistedResultOf(generation: WriteSlotGeneration): PersistedResult | null {
  if (!(generation.status === 'ready' && generation.result) && !holdsText(generation)) return null
  return {
    kind: generation.kind,
    opening: generation.opening,
    choiceKey: generation.choiceKey,
    nodeId: generation.nodeId,
    replaceIndex: generation.replaceIndex,
    dialogueId: generation.dialogueId,
    target: generation.target,
    instructions: generation.instructions,
    ...(generation.model ? { model: generation.model } : {}),
    jobId: generation.jobId,
    expectedTokens: generation.expectedTokens,
    startedAt: generation.startedAt,
    draft: generation.draft,
    result: generation.result,
    status: generation.status,
    error: generation.error,
    costEngagedUsd: generation.costEngagedUsd,
  }
}

const INSTRUCTIONS_STORAGE_KEY = 'dialogueGenerator.writeSlotInstructions.v1'

/** Consignes tapées et pas encore envoyées, par emplacement. */
export function readPersistedInstructions(): Record<string, string> {
  try {
    const raw = sessionStorage.getItem(INSTRUCTIONS_STORAGE_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : null
    if (!parsed || typeof parsed !== 'object') return {}
    return Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
  } catch {
    return {}
  }
}

export function writePersistedInstructions(instructions: Record<string, string>): void {
  const written = Object.entries(instructions).filter(([, text]) => text.trim() !== '')
  try {
    if (written.length === 0) sessionStorage.removeItem(INSTRUCTIONS_STORAGE_KEY)
    else sessionStorage.setItem(INSTRUCTIONS_STORAGE_KEY, JSON.stringify(Object.fromEntries(written)))
  } catch {
    // Stockage refusé : la consigne ne vit que dans la page.
  }
}

/** Vrai si chaque consigne tapée survivrait à un rechargement. */
export function areInstructionsKept(instructions: Record<string, string>): boolean {
  const kept = readPersistedInstructions()
  return Object.entries(instructions).every(([key, text]) => text.trim() === '' || kept[key] === text)
}

/**
 * Recopie ce qui change : un job tant qu'il suit son flux, un texte payé tant qu'il attend, les
 * consignes tapées. Seules les clés qui changent sont touchées : un état vide au chargement n'efface
 * rien de ce qui attend sa reprise.
 */
export function persistSlots(state: WriteSlotData, previous: WriteSlotData): void {
  if (state.instructions !== previous.instructions) writePersistedInstructions(state.instructions)
  if (state.generations === previous.generations) return
  let jobs: Record<string, PersistedJob> | null = null
  let results: Record<string, PersistedResult> | null = null
  for (const key of new Set([...Object.keys(state.generations), ...Object.keys(previous.generations)])) {
    const before: WriteSlotGeneration | undefined = previous.generations[key]
    const after: WriteSlotGeneration | undefined = state.generations[key]
    if (before === after) continue
    const jobBefore = before ? persistedJobOf(before) : null
    const job = after ? persistedJobOf(after) : null
    if (jobBefore?.jobId !== job?.jobId) {
      jobs ??= readPersistedJobs()
      jobs = job ? { ...jobs, [key]: job } : omitKey(jobs, key)
    }
    const result = after ? persistedResultOf(after) : null
    if (result || (before && persistedResultOf(before))) {
      results ??= readPersistedResults()
      results = result ? { ...results, [key]: result } : omitKey(results, key)
    }
  }
  if (jobs) writePersistedJobs(jobs)
  if (results) writePersistedResults(results)
}
