/**
 * Génération diffusée d'une réplique (story 20.11), suite ou ouverture d'une scène : création du
 * job, interruption, et les événements de son flux SSE (`stream_url`, jeton `sse_token` compris).
 *
 * Chaque événement porte `cost_engaged_usd` et `received_tokens`. `draft` est un instantané
 * complet du nœud en cours : il remplace le précédent, il ne s'y ajoute pas.
 */
import apiClient from './client'
import type { GenerateUnityDialogueRequest } from '../types/api'
import type { GenerateNodeRequest, GenerateNodeResponse } from '../types/graph'

const JOBS_PATH = '/api/v1/unity-dialogues/graph/generate-node/jobs'
const OPENING_JOBS_PATH = '/api/v1/unity-dialogues/graph/opening/jobs'

export interface GenerationDraft {
  title: string
  line: string
  /** Textes des réponses, dans l'ordre. */
  choices: string[]
}

export interface GenerateNodeJob {
  job_id: string
  stream_url: string
  status: string
}

export interface CancelGenerateNodeJobResponse {
  /** Faux : job déjà fini, ou appel LLM terminé (le `complete` suit). */
  success: boolean
  draft: GenerationDraft
  cost_engaged_usd: number
}

interface EventBase {
  cost_engaged_usd?: number
  received_tokens?: number
}

export type GraphGenerationEvent =
  /** Prompt parti : son coût est déjà engagé. */
  | (EventBase & { type: 'sent' })
  | (EventBase & { type: 'draft'; draft: GenerationDraft })
  | (EventBase & { type: 'trace'; delta: string })
  | (EventBase & {
      type: 'complete'
      result: GenerateNodeResponse
      /** Appel LLM du nœud créé (suivi d'usage de l'option gardée) ; `null` sans usage inscrit. */
      call_id?: string | null
      cost_usd?: number
      prompt_tokens?: number
      completion_tokens?: number
      trace?: string | null
    })
  | (EventBase & { type: 'cancelled'; draft?: GenerationDraft })
  | (EventBase & { type: 'error'; message?: string; code?: string; draft?: GenerationDraft })

/** 202 : job créé et lancé. 422 (plusieurs appels), 429 (budget) : aucun appel parti. */
export async function createGenerateNodeJob(request: GenerateNodeRequest): Promise<GenerateNodeJob> {
  const response = await apiClient.post<GenerateNodeJob>(JOBS_PATH, request)
  return response.data
}

/** Première réplique d'une scène : même job, même flux, même interruption qu'une suite. */
export async function createOpeningJob(request: GenerateUnityDialogueRequest): Promise<GenerateNodeJob> {
  const response = await apiClient.post<GenerateNodeJob>(OPENING_JOBS_PATH, request)
  return response.data
}

export async function cancelGenerateNodeJob(jobId: string): Promise<CancelGenerateNodeJobResponse> {
  const response = await apiClient.post<CancelGenerateNodeJobResponse>(
    `${JOBS_PATH}/${encodeURIComponent(jobId)}/cancel`,
  )
  return response.data
}

export const EMPTY_GENERATION_DRAFT: GenerationDraft = { title: '', line: '', choices: [] }

/** Brouillon lu tel quel dans un événement, `null` s'il n'en porte pas de lisible. */
export function readGenerationDraft(value: unknown): GenerationDraft | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as { title?: unknown; line?: unknown; choices?: unknown }
  return {
    title: typeof raw.title === 'string' ? raw.title : '',
    line: typeof raw.line === 'string' ? raw.line : '',
    choices: Array.isArray(raw.choices) ? raw.choices.filter((c): c is string => typeof c === 'string') : [],
  }
}
