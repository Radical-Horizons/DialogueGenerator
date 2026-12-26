/** État du lot de la scène ouverte. Rien ici ne lit un autre store ; les gestes vivent dans les modules voisins. */
import type { StoreApi } from 'zustand'
import type { SceneLotJob, SceneLotPreviewResponse } from '../../api/sceneLots'
import { DEFAULT_LOT_SETTINGS, lotPhase, type LotAnchor, type LotSettings } from '../../utils/sceneLotModel'

export type LotSlot = SceneLotJob['slots'][number]

export interface LotLaunchError {
  message: string
  /** Budget mensuel atteint : plafond, pour `BudgetReachedNotice`. */
  budgetQuota?: number
}

interface SceneLotData {
  /** Dialogue de la scène ouverte, celui que suit le store. */
  dialogueId: string | null
  settings: LotSettings
  anchor: LotAnchor | null
  preview: SceneLotPreviewResponse | null
  previewLoading: boolean
  previewError: string | null
  launching: boolean
  launchError: LotLaunchError | null
  job: SceneLotJob | null
  /** Le lot reprend son sondage après une coupure ; message si le suivi a échoué. */
  pollError: string | null
  /** Marques du lot dans le Script. */
  marksVisible: boolean
  /** Lecture seule : le lot se suit (barre d'état) sans qu'aucun résultat soit posé. */
  readOnly: boolean
  /** Revue en série ouverte (mode de la scène, par-dessus la vue). */
  reviewOpen: boolean
  /** Ligne courante de la revue (clé d'emplacement) ; `null` = revue terminée. */
  reviewCurrent: string | null
  /** Emplacements rejetés pendant cette session (leur nœud est parti) : lignes REJETÉE. */
  reviewRejected: Set<string>
}

export interface SceneLotActions {
  setSettings: (patch: Partial<LotSettings>) => void
  setAnchor: (anchor: LotAnchor | null) => void
  setMarksVisible: (visible: boolean) => void
  refreshPreview: () => Promise<void>
  launch: () => Promise<void>
  cancel: () => Promise<void>
  resume: () => Promise<void>
  abandon: () => Promise<void>
  /** `guest` : les lots sont réservés aux comptes, rien n'est demandé au serveur (403). */
  resumeForDialogue: (dialogueId: string, options?: { readOnly?: boolean; guest?: boolean }) => Promise<void>
  /** Ouvre la revue sur la première réplique À VALIDER ; ferme le tiroir ouvert. */
  openReview: () => void
  closeReview: () => void
  setReviewCurrent: (slotKey: string | null) => void
  markReviewRejected: (slotKey: string) => void
  reset: () => void
}

export type SceneLotState = SceneLotData & SceneLotActions

export type LotStore = Pick<StoreApi<SceneLotState>, 'getState' | 'setState'>

export const emptyReview = () => ({ reviewOpen: false, reviewCurrent: null, reviewRejected: new Set<string>() })

/** Ce qui ne passe pas d'une scène à l'autre ; les réglages du tiroir et ses marques, si. */
export const emptyScene = () => ({
  anchor: null,
  preview: null,
  previewLoading: false,
  previewError: null,
  launching: false,
  launchError: null,
  job: null,
  pollError: null,
  ...emptyReview(),
})

export const initialLot = (): SceneLotData => ({
  dialogueId: null,
  settings: DEFAULT_LOT_SETTINGS,
  marksVisible: true,
  readOnly: false,
  ...emptyScene(),
})

/** À suivre : lot en cours, ou interrompu dont l'appel en cours n'est pas encore arrivé. */
export function isLive(job: SceneLotJob | null): boolean {
  return lotPhase(job) === 'running' || job?.busy === true
}
