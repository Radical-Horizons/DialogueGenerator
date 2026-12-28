/**
 * État d'enregistrement du graphe tel que l'auteur le lit (story 18.8, board `Gestes` 01) :
 * une seule table de libellés pour l'indicateur et pour les annonces au lecteur d'écran.
 */

export type GraphSaveStatusKind = 'saved' | 'saving' | 'offline' | 'error'

export interface GraphSaveStatusInput {
  syncStatus: 'synced' | 'offline' | 'error'
  isSaving: boolean
  hasUnsavedChanges: boolean
  lastSavedAt: number | null
  lastSaveError: string | null
  online: boolean
  /** Le journal local (IndexedDB) garde les enregistrements en attente au-delà de l'onglet. */
  journalAvailable: boolean
}

export interface GraphSaveStatus {
  kind: GraphSaveStatusKind
  /** Libellé mono capitales affiché dans la barre d'état. */
  label: string
  /** Détail (attribut `title`, annonce d'erreur). */
  detail: string
  /** `hh:mm` du dernier enregistrement acquitté, s'il y en a un. */
  clock: string | null
}

const NETWORK_ERROR_CODES = new Set(['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT', 'ECONNREFUSED'])

/** Messages de `fetch` sans réponse : Chromium, Firefox, Safari. */
const FETCH_FAILURE_MESSAGE = /failed to fetch|networkerror|load failed/i

const LABELS: Record<GraphSaveStatusKind, string> = {
  saved: 'ENREGISTRÉ',
  saving: 'ENREGISTREMENT…',
  offline: 'HORS LIGNE — MODIFICATIONS GARDÉES',
  error: "ÉCHEC D'ENREGISTREMENT",
}

const OFFLINE_DETAIL =
  'Hors ligne : les modifications restent dans cet onglet et partiront au retour du réseau.'
/** Sans journal local, un plantage ou une fermeture de l'onglet perd la saisie. */
const OFFLINE_VOLATILE_LABEL = 'HORS LIGNE — NON ENREGISTRÉ'
const OFFLINE_VOLATILE_DETAIL =
  "Hors ligne : les modifications restent dans cet onglet tant qu'il est ouvert et partiront au retour du réseau."

const ERROR_FALLBACK_DETAIL =
  "Enregistrement refusé par le serveur. Modifier la scène relance l'enregistrement ; si l'échec revient, prévenir l'administrateur."

/** Coupure réseau : la requête n'a reçu aucune réponse HTTP. */
export function isNetworkSaveError(error: unknown): boolean {
  const status = (error as { response?: { status?: unknown } } | null)?.response?.status
  if (typeof status === 'number') return false
  // Un `TypeError` n'est une coupure que s'il vient de `fetch` : sinon c'est un bug du code.
  if (error instanceof TypeError) return FETCH_FAILURE_MESSAGE.test(error.message)
  const code = (error as { code?: unknown } | null)?.code
  return typeof code === 'string' && NETWORK_ERROR_CODES.has(code)
}

export function formatSaveClock(timestamp: number | null): string | null {
  if (timestamp == null) return null
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return null
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

export function deriveGraphSaveStatus(input: GraphSaveStatusInput): GraphSaveStatus {
  const clock = formatSaveClock(input.lastSavedAt)
  if (input.syncStatus === 'error') {
    return {
      kind: 'error',
      label: LABELS.error,
      detail: input.lastSaveError?.trim() || ERROR_FALLBACK_DETAIL,
      clock,
    }
  }
  if (input.syncStatus === 'offline' || !input.online) {
    return input.journalAvailable
      ? { kind: 'offline', label: LABELS.offline, detail: OFFLINE_DETAIL, clock }
      : { kind: 'offline', label: OFFLINE_VOLATILE_LABEL, detail: OFFLINE_VOLATILE_DETAIL, clock }
  }
  if (input.isSaving || input.hasUnsavedChanges) {
    return { kind: 'saving', label: LABELS.saving, detail: 'Enregistrement en cours', clock }
  }
  const label = clock ? `${LABELS.saved} · ${clock}` : LABELS.saved
  return {
    kind: 'saved',
    label,
    detail: clock ? `Enregistré à ${clock}` : 'Enregistré',
    clock,
  }
}

/**
 * Phrase lue au lecteur d'écran quand `status` s'est stabilisé, ou `null` s'il n'y a rien à dire.
 * « Enregistré » ne s'annonce qu'en sortie d'un état anormal déjà annoncé (hors ligne, erreur) :
 * chaque rafale de frappe enregistrée resterait sinon une annonce par pause.
 */
export function saveStatusAnnouncement(
  status: GraphSaveStatus,
  previouslyAnnounced: GraphSaveStatusKind | null,
): string | null {
  switch (status.kind) {
    case 'saving':
      return null
    case 'saved':
      if (previouslyAnnounced !== 'offline' && previouslyAnnounced !== 'error') return null
      return status.clock ? `Enregistré à ${status.clock}` : 'Enregistré'
    case 'offline':
      return status.label === OFFLINE_VOLATILE_LABEL
        ? 'Hors ligne — non enregistré'
        : 'Hors ligne — modifications gardées'
    case 'error':
      return `Échec d'enregistrement : ${status.detail}`
  }
}
