/**
 * Store app-level pour le polling des jobs de génération batch FR88.
 * Permet le toast de fin même si l'utilisateur quitte la page graphe.
 */
import { create } from 'zustand'
import {
  cancelBatchGenerateFromNodesJob,
  getBatchGenerateFromNodesJob,
  type BatchGenerateJobStatus,
  type BatchGenerateReport,
} from '../api/batchNodeGeneration'
import { toastManager } from './toastStore'
import {
  MAX_TRANSIENT_POLL_FAILURES,
  TRANSIENT_POLL_DELAY_MS,
  isTransientPollError,
  isLotForgotten,
  pollErrorMessage,
} from './batchJobPolling'
import { isLotKept, keepLot, readKeptLot } from './keptSelectionLot'
import { useAuthStore } from './authStore'
import type { ContextSelection } from '../types/api'
import type { DialogueRef } from './utils/dialogueOrigin'
import { generatedLotSummary } from '../utils/batchReportLabels'
import { countLabel } from '../utils/countLabel'

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export interface BatchNodeGenerationJobState {
  jobId: string | null
  /** Dialogue pour lequel le lot a été lancé : le seul où son rapport s'applique. */
  dialogue: DialogueRef | null
  status: BatchGenerateJobStatus['status'] | null
  current: number
  total: number
  detail: string
  report: BatchGenerateReport | null
  error: string | null
  /** True tant que le polling tourne (hors graphe inclus). */
  isPolling: boolean
  /** « Annuler » demandé : le polling continue jusqu'au rapport des nœuds déjà facturés. */
  cancelRequested: boolean
  /** Rapport à poser dans sa scène ; il y reste jusqu'à la fin de sa pose, qui attend un enregistrement. */
  pendingApplyReport: BatchGenerateReport | null
  /** Pose du rapport en cours : un second passage le poserait deux fois. */
  isApplying: boolean
  /** Clés des réponses de chaque réplique au départ du lot : à l'arrivée, une réponse a pu changer de rang. */
  choiceKeys: Record<string, string[]>
  /** Contexte envoyé pour chaque réplique : celui à noter sur ses suites, même si la fiche a changé depuis. */
  contexts: Record<string, ContextSelection>
  startPolling: (
    jobId: string,
    dialogue: DialogueRef,
    choiceKeys: Record<string, string[]>,
    contexts: Record<string, ContextSelection>
  ) => void
  /**
   * Reprend le lot gardé que la page ne suit plus (rechargement, suivi coupé), ou le rapport qui
   * attendait. Faux s'il n'y en a pas.
   */
  resumeKeptLot: () => boolean
  cancelActiveJob: () => void
  startApply: () => void
  finishApply: () => void
  dismissReport: () => void
}

let pollGeneration = 0

const CANCELLING_DETAIL = 'Annulation : la réplique de départ en cours se termine…'

export const useBatchNodeGenerationJobStore = create<BatchNodeGenerationJobState>(
  (set, get) => ({
    jobId: null,
    dialogue: null,
    status: null,
    current: 0,
    total: 0,
    detail: '',
    report: null,
    error: null,
    isPolling: false,
    cancelRequested: false,
    pendingApplyReport: null,
    isApplying: false,
    choiceKeys: {},
    contexts: {},

    startApply: () => set({ isApplying: true }),

    finishApply: () => {
      keepLot(null)
      set({ pendingApplyReport: null, isApplying: false })
    },

    dismissReport: () => {
      // « Fermer » d'un lot interrompu l'abandonne ; un lot en cours ou à poser reste gardé.
      if (get().status === 'interrupted') keepLot(null)
      set({ report: null })
    },

    resumeKeptLot: () => {
      const kept = readKeptLot()
      if (!kept || get().jobId) return false
      const { jobId, dialogue, choiceKeys, contexts, report } = kept
      if (report) set({ jobId, dialogue, choiceKeys, contexts, pendingApplyReport: report })
      else get().startPolling(jobId, dialogue, choiceKeys, contexts)
      return true
    },

    cancelActiveJob: () => {
      const { jobId, isPolling, cancelRequested } = get()
      if (!jobId || !isPolling || cancelRequested) return
      set({ cancelRequested: true, detail: CANCELLING_DETAIL })
      void cancelBatchGenerateFromNodesJob(jobId).catch(() => {
        if (get().jobId !== jobId || !get().isPolling) return
        set({ cancelRequested: false })
        toastManager.show("L'annulation n'a pas atteint le serveur : le lot continue. Réessayer l'annulation.", 'error', 8000)
      })
    },

    startPolling: (jobId, dialogue, choiceKeys, contexts) => {
      pollGeneration += 1
      const generation = pollGeneration
      const lot = { jobId, dialogue, choiceKeys, contexts }
      keepLot(lot)
      set({
        jobId,
        dialogue,
        status: 'queued',
        current: 0,
        total: 0,
        detail: '',
        report: null,
        error: null,
        isPolling: true,
        cancelRequested: false,
        pendingApplyReport: null,
        choiceKeys,
        contexts,
      })

      void (async () => {
        let failures = 0
        while (generation === pollGeneration) {
          let status: BatchGenerateJobStatus
          try {
            status = await getBatchGenerateFromNodesJob(jobId)
            failures = 0
          } catch (err) {
            if (generation !== pollGeneration) return
            if (isTransientPollError(err) && failures < MAX_TRANSIENT_POLL_FAILURES) {
              failures += 1
              set({ detail: 'Serveur injoignable, nouvelle tentative…' })
              await sleep(TRANSIENT_POLL_DELAY_MS)
              continue
            }
            // Déconnecté en cours de lot : l'invité reçoit « introuvable », le lot attend le compte.
            if (useAuthStore.getState().user?.role === 'guest') {
              set({ jobId: null, isPolling: false, status: null })
              return
            }
            const message = pollErrorMessage(err, 'Suivi du lot interrompu')
            // Sans `jobId`, `resumeKeptLot` reprend le lot : bouton, retour dans la scène, lot suivant.
            set({ jobId: null, isPolling: false, status: 'error', error: message })
            if (isLotForgotten(err)) {
              keepLot(null)
              toastManager.show(message, 'error', 8000)
              return
            }
            toastManager.show(
              `${message}\nSes répliques ne sont pas perdues : le serveur les garde une heure.`,
              'error',
              undefined,
              [{ label: 'Reprendre le suivi', action: () => void get().resumeKeptLot() }]
            )
            return
          }
          if (generation !== pollGeneration) return
          const cancelling = get().cancelRequested
          set({
            status: status.status,
            current: status.current,
            total: status.total,
            detail: cancelling ? CANCELLING_DETAIL : status.detail || '',
            error: status.error ?? null,
          })
          // Un lot que l'auteur annulait n'a pas à être repris : ses acquis s'appliquent.
          if (status.status === 'interrupted' && !cancelling) {
            // Rien n'est appliqué au graphe : la reprise renverra le rapport
            // complet (acquis + restants), appliqué une seule fois.
            const report = status.report ?? null
            set({ report, isPolling: false, pendingApplyReport: null })
            toastManager.show(
              `Génération interrompue par un redémarrage du serveur (${
                report?.ok_count ?? 0
              }/${countLabel(status.total, 'réplique')} de départ déjà faites). « Reprendre » relance les restantes.`,
              'warning',
              8000
            )
            return
          }
          const outcome = status.status === 'interrupted' ? 'cancelled' : status.status
          // Le serveur se dit « cancelled » dès la demande ; le rapport n'arrive qu'une fois
          // terminé le nœud de départ en cours.
          if (
            outcome === 'completed' ||
            outcome === 'error' ||
            (outcome === 'cancelled' && status.report)
          ) {
            const report =
              status.status === 'interrupted' && status.report
                ? { ...status.report, cancelled: true }
                : (status.report ?? null)
            const kept = report?.total_nodes_generated ?? 0
            // Un lot en erreur ou annulé garde ses nœuds : ils sont déjà facturés.
            const pendingApplyReport = outcome === 'error' && kept === 0 ? null : report
            keepLot(pendingApplyReport && { ...lot, report: pendingApplyReport })
            set({
              status: outcome,
              report,
              isPolling: false,
              cancelRequested: false,
              pendingApplyReport,
            })
            if (outcome === 'error') {
              const message = status.error || "Le lot s'est arrêté sur une erreur. Relancer les répliques restantes."
              toastManager.show(
                kept > 0 ? `${message} — ${countLabel(kept, 'réplique déjà générée est conservée', 'répliques déjà générées sont conservées')}` : message,
                'error',
                8000
              )
            } else if (outcome === 'cancelled') {
              toastManager.show(
                `Lot annulé : ${countLabel(kept, 'réplique générée', 'répliques générées')}`,
                'warning',
                5000
              )
            } else if (report) {
              toastManager.show(
                generatedLotSummary(report),
                report.error_count > 0 ? 'warning' : 'success',
                5000
              )
            }
            return
          }
          await sleep(800)
        }
      })()
    },
  })
)

/** Vrai si recharger la page perdrait un lot payé : en route, interrompu, ou rapport qui attend sa scène. */
export function wouldLoseSelectionLot(): boolean {
  const { jobId, isPolling, status, report, pendingApplyReport } = useBatchNodeGenerationJobStore.getState()
  const held = isPolling || pendingApplyReport !== null || (status === 'interrupted' && report !== null)
  return held && !isLotKept(jobId, pendingApplyReport !== null)
}
