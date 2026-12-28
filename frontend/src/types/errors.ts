/**
 * Erreurs de l'API, lues à un seul endroit : l'enveloppe du serveur (`readApiError`), la phrase
 * montrée à l'auteur (`getErrorMessage`) et la même mise après ce qui a échoué (`failureMessage`,
 * « Aperçu indisponible : serveur injoignable. »).
 *
 * Un comportement se décide sur `code` ou `status`, jamais sur un texte. Ce qui est technique
 * (détails, type d'exception, texte d'axios) va à la console, jamais à l'écran.
 */
import type { AxiosError } from 'axios'

/** Structure d'erreur API standard. */
export interface APIErrorResponse {
  error?: {
    message?: string
    details?: unknown
    code?: string
    request_id?: string
  }
}

/** Type d'erreur API avec réponse. */
export type APIError = AxiosError<APIErrorResponse>

/** Échec dont la phrase s'adresse à l'auteur ; celle d'une `Error` nue est un détail interne. */
export class AuthorError extends Error {}

export interface ApiErrorInfo {
  status?: number
  code?: string
  message?: string
  details?: Record<string, unknown>
}

const text = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() ? value : undefined)

/** Statut, code, message et détails d'une erreur de l'API (`{ error: { code, message, details } }`). */
export function readApiError(error: unknown): ApiErrorInfo {
  const response = (error as { response?: { status?: number; data?: unknown } } | null | undefined)?.response
  const data = (response?.data as { error?: Record<string, unknown> } | null | undefined)?.error
  const details = data?.details
  return {
    status: response?.status,
    code: text(data?.code),
    message: text(data?.message),
    details: details && typeof details === 'object' ? (details as Record<string, unknown>) : undefined,
  }
}

const UNREACHABLE_CODES = new Set(['ERR_NETWORK', 'ECONNREFUSED'])
const TIMEOUT_CODES = new Set(['ECONNABORTED', 'ETIMEDOUT'])

type NoAnswer = 'unreachable' | 'timeout'

/** Le serveur n'a rien répondu : injoignable, ou trop lent. `null` : il a répondu, ou l'erreur est d'ici. */
function noAnswerOf(error: unknown): NoAnswer | null {
  if (!error || typeof error !== 'object') return null
  const { code, response } = error as { code?: unknown; response?: unknown }
  if (response || typeof code !== 'string') return null
  if (TIMEOUT_CODES.has(code)) return 'timeout'
  return UNREACHABLE_CODES.has(code) ? 'unreachable' : null
}

/** Serveur injoignable ou trop lent : la demande n'a pas eu de réponse. */
export function isServerSilent(error: unknown): boolean {
  return noAnswerOf(error) !== null
}

const NO_ANSWER: Record<NoAnswer, { sentence: string; cause: string }> = {
  unreachable: {
    sentence: 'Serveur injoignable. Vérifier la connexion, puis réessayer.',
    cause: 'serveur injoignable',
  },
  timeout: {
    sentence: "Le serveur n'a pas répondu à temps. Réessayer dans un instant.",
    cause: "le serveur n'a pas répondu à temps",
  },
}

/** Phrases des codes dont le serveur n'écrit pas le message. */
const CODE_MESSAGES: Record<string, string> = {
  dialogue_access_denied: "Droits insuffisants sur cette scène. Demander l'accès à son propriétaire.",
}

const SERVER_FAILURE_CAUSE = 'le serveur a rencontré une erreur'

const sentence = (value: string): string => (/[.!?…]$/.test(value.trim()) ? value.trim() : `${value.trim()}.`)

/** Phrases d'une liste d'erreurs : `validation_errors` d'un export refusé, `validationReport` d'un document. */
function listedMessages(error: unknown, info: ApiErrorInfo): string[] {
  const flat = (error as { response?: { data?: { validationReport?: unknown } } } | null)?.response?.data?.validationReport
  if (Array.isArray(flat)) {
    return flat.map((row) => text((row as { message?: unknown } | null)?.message)).filter((m): m is string => Boolean(m))
  }
  const listed = info.details?.validation_errors
  return Array.isArray(listed) ? listed.filter((m): m is string => Boolean(text(m))) : []
}

const LISTED_MAX = 5

function logTechnicalDetails(info: ApiErrorInfo): void {
  if (!import.meta.env.DEV || import.meta.env.MODE === 'test' || !info.details) return
  console.debug("[API] détails de l'erreur", info.code, info.details)
}

/** Ce que le serveur a écrit pour l'auteur, ou `null` : page du proxy, route inconnue, réponse vide. */
function serverSentence(error: unknown): string | null {
  const info = readApiError(error)
  if (info.code && CODE_MESSAGES[info.code]) return CODE_MESSAGES[info.code]
  const flat = text((error as { response?: { data?: { message?: unknown } } } | null)?.response?.data?.message)
  const message = info.message ?? flat
  if (!message) return null
  logTechnicalDetails(info)
  const listed = listedMessages(error, info)
  return listed.length > 0 ? `${message}\n\n${listed.slice(0, LISTED_MAX).join('\n')}` : message
}

/**
 * Phrase d'une erreur pour l'auteur : cause vraie, sans détail interne.
 *
 * @param fallback Ce qui a échoué, dit quand l'erreur n'apprend rien à l'auteur.
 */
export function getErrorMessage(error: unknown, fallback = 'La demande a échoué'): string {
  const noAnswer = noAnswerOf(error)
  if (noAnswer) return NO_ANSWER[noAnswer].sentence
  const server = serverSentence(error)
  if (server) return server
  if (error instanceof AuthorError) return error.message
  if (readApiError(error).status) return `${sentence(fallback)} Réessayer dans un instant.`
  if (error instanceof Error && import.meta.env.DEV && import.meta.env.MODE !== 'test') console.debug('[erreur]', error)
  return fallback
}

/** « le serveur… », mais « GDD… », « « x »… » et « Notion… » (nom propre après deux points) restent tels quels. */
function lowerFirst(value: string): string {
  return /^(?:Notion|Réglages|Unity)\b|^\p{Lu}{2}/u.test(value) ? value : value.charAt(0).toLowerCase() + value.slice(1)
}

/** Cause d'un échec, à mettre après deux points : sans majuscule ni point final. */
export function getErrorCause(error: unknown): string {
  const noAnswer = noAnswerOf(error)
  if (noAnswer) return NO_ANSWER[noAnswer].cause
  if (readApiError(error).code === 'INTERNAL_ERROR') return SERVER_FAILURE_CAUSE
  const server = serverSentence(error) ?? (error instanceof AuthorError ? error.message : null)
  if (server) return lowerFirst(server.trim().replace(/\.$/, ''))
  return readApiError(error).status ? SERVER_FAILURE_CAUSE : "erreur inattendue de l'application"
}

/** « {Ce qui a échoué} : {cause}. » — la seule tournure d'un échec dont le geste est à côté. */
export function failureMessage(what: string, error: unknown): string {
  return sentence(`${what} : ${getErrorCause(error)}`)
}
