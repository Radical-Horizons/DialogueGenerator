/**
 * Hook génération batch depuis plusieurs nœuds parents (Story 8.9 / FR88).
 * N < 10 : boucle front séquentielle generateFromNode ; N ≥ 10 : job serveur + polling app-level.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Node } from 'reactflow'
import {
  BATCH_GENERATE_JOB_MIN,
  startBatchGenerateFromNodesJob,
  type BatchGenerateParentItem,
  type BatchGenerateParentSpec,
  type BatchGenerateReport,
} from '../api/batchNodeGeneration'
import type { UseToastFn } from '../store/toastStore'
import { useAuthStore } from '../store/authStore'
import { useBatchNodeGenerationJobStore } from '../store/batchNodeGenerationJobStore'
import { useGraphStore } from '../store/graphStore'
import { useLLMStore } from '../store/llmStore'
import type { BeforeApply } from '../store/slices/generationSlice'
import { choiceKeysOfNode, keepUnplacedNodes, placeBatchResult } from '../store/utils/batchPlacement'
import { isSceneReadOnly } from '../store/utils/sceneAccess'
import { savePendingEdits } from '../store/utils/versionOrigin'
import {
  captureDialogueOrigin,
  isDialogueOpen,
  isGraphLeft,
  isOriginStillOpen,
  openDialogueId,
  openDialogueRef,
  type DialogueRef,
} from '../store/utils/dialogueOrigin'
import { getErrorMessage } from '../types/errors'
import { generatedLotSummary } from '../utils/batchReportLabels'
import { countLabel } from '../utils/countLabel'
import { NOTHING_TO_GENERATE, hasErrorCode } from '../utils/errorCodes'
import { choiceHasOpenSlot, type SlotChoice } from '../utils/graphChoiceLabels'
import {
  buildParentSpec,
  buildSceneBatchCommonBody,
  shownParent,
} from '../utils/sceneLotRequest'

export interface BatchGenerateProgress {
  current: number
  total: number
  detail: string
}

export interface UseBatchGenerateFromNodesResult {
  isGenerating: boolean
  progress: BatchGenerateProgress | null
  report: BatchGenerateReport | null
  showModal: boolean
  setShowModal: (show: boolean) => void
  dismissReport: () => void
  startBatchGenerate: (parentIds?: string[]) => Promise<void>
  cancelBatchGenerate: () => void
  retryFailedParents: () => Promise<void>
}

function hasUnconnectedChoice(node: Node | undefined): boolean {
  const choices = node?.data?.choices
  return Array.isArray(choices) && (choices as SlotChoice[]).some(choiceHasOpenSlot)
}

function summarizeLocal(items: BatchGenerateParentItem[], cancelled: boolean): BatchGenerateReport {
  return {
    items,
    cancelled,
    started_at: items[0] ? new Date().toISOString() : new Date().toISOString(),
    finished_at: new Date().toISOString(),
    ok_count: items.filter((i) => i.status === 'ok').length,
    error_count: items.filter((i) => i.status === 'error').length,
    skipped_count: items.filter((i) => i.status === 'skipped' || i.status === 'cancelled')
      .length,
    total_nodes_generated: items
      .filter((i) => i.status === 'ok')
      .reduce((sum, i) => sum + (i.nodes?.length || 0), 0),
  }
}

export function useBatchGenerateFromNodes(
  toast: UseToastFn
): UseBatchGenerateFromNodesResult {
  const [isGeneratingLocal, setIsGeneratingLocal] = useState(false)
  const [progress, setProgress] = useState<BatchGenerateProgress | null>(null)
  const [report, setReport] = useState<BatchGenerateReport | null>(null)
  const [showModal, setShowModal] = useState(false)
  const abortRef = useRef(false)
  const lastParentIdsRef = useRef<string[]>([])
  /**
   * Verrou synchrone anti double-clic : `isGeneratingLocal` ne devient `true`
   * qu'après le premier `await` de `runJob` (appel réseau de création de
   * job), laissant une fenêtre où un second clic relance un job concurrent
   * sur les mêmes parents (coût LLM ×2, double application des nœuds).
   */
  const submittingRef = useRef(false)
  /** Dialogue du rapport affiché : « Réessayer les échecs » ne vaut que pour lui. */
  const reportDialogueRef = useRef<DialogueRef | null>(null)
  const heldNoticeRef = useRef<BatchGenerateReport | null>(null)

  const jobIsPolling = useBatchNodeGenerationJobStore((s) => s.isPolling)
  const jobCurrent = useBatchNodeGenerationJobStore((s) => s.current)
  const jobTotal = useBatchNodeGenerationJobStore((s) => s.total)
  const jobDetail = useBatchNodeGenerationJobStore((s) => s.detail)
  const jobReport = useBatchNodeGenerationJobStore((s) => s.report)
  const jobStatus = useBatchNodeGenerationJobStore((s) => s.status)
  const pendingApplyReport = useBatchNodeGenerationJobStore((s) => s.pendingApplyReport)
  const startPolling = useBatchNodeGenerationJobStore((s) => s.startPolling)
  const resumeKeptLot = useBatchNodeGenerationJobStore((s) => s.resumeKeptLot)
  const cancelActiveJob = useBatchNodeGenerationJobStore((s) => s.cancelActiveJob)
  const startApply = useBatchNodeGenerationJobStore((s) => s.startApply)
  const finishApply = useBatchNodeGenerationJobStore((s) => s.finishApply)
  const dismissJobReport = useBatchNodeGenerationJobStore((s) => s.dismissReport)

  const isGenerating = isGeneratingLocal || jobIsPolling
  const openId = useGraphStore(openDialogueId)
  const isGraphLoading = useGraphStore((s) => s.isLoading)

  useEffect(() => {
    if (jobIsPolling) {
      setProgress({
        current: jobCurrent,
        total: jobTotal,
        detail: jobDetail || `Réplique ${jobCurrent}/${jobTotal}`,
      })
    }
  }, [jobIsPolling, jobCurrent, jobTotal, jobDetail])

  // Session expirée puis page rechargée en invité : le serveur lui répondrait que le lot n'existe pas.
  const isGuest = useAuthStore((s) => s.user?.role === 'guest')
  useEffect(() => {
    if (!isGuest) resumeKeptLot()
  }, [isGuest, resumeKeptLot])

  /** Interrompu après un rechargement, ou fenêtre fermée : « Reprendre » doit rester à portée. */
  useEffect(() => {
    const { dialogue } = useBatchNodeGenerationJobStore.getState()
    if (jobStatus !== 'interrupted' || !jobReport || !dialogue) return
    if (isDialogueOpen(dialogue, useGraphStore.getState())) setShowModal(true)
  }, [jobStatus, jobReport, openId])

  /** Le rapport d'un job attend que son dialogue soit rouvert : les ids se répètent ailleurs. */
  useEffect(() => {
    if (!pendingApplyReport || isGraphLoading) return
    const job = useBatchNodeGenerationJobStore.getState()
    // Effet rejoué (StrictMode, autre scène ouverte pendant la pose) : rapport déjà pris ou posé.
    if (job.isApplying || job.pendingApplyReport !== pendingApplyReport) return
    const target = job.dialogue ?? null
    const hasNodes = pendingApplyReport.items.some(
      (item) => item.status === 'ok' && item.nodes?.length
    )
    if (target && hasNodes && !isDialogueOpen(target, useGraphStore.getState())) {
      // Page rechargée : la scène n'est pas encore ouverte.
      if (openId && heldNoticeRef.current !== pendingApplyReport) {
        heldNoticeRef.current = pendingApplyReport
        setProgress(null)
        toast(
          `Lot terminé pour « ${target.label} » : rouvrir cette scène pour y ajouter les répliques.`,
          'warning',
          8000
        )
      }
      return
    }
    startApply()
    reportDialogueRef.current = target
    void (async () => {
      const apply = useGraphStore.getState().applyGenerateNodeResponse
      const { choiceKeys, contexts } = job
      const documentId = target?.documentId ?? openDialogueId(useGraphStore.getState())
      const stillOpen = () => {
        const state = useGraphStore.getState()
        return !isGraphLeft(state) && (!target || isDialogueOpen(target, state))
      }
      const place = (item: BatchGenerateParentItem) =>
        placeBatchResult(item.parent_node_id, choiceKeys[item.parent_node_id] ?? [], item)
      let versionKept = false
      for (const item of pendingApplyReport.items) {
        if (item.status !== 'ok' || !item.nodes?.length) continue
        if (!versionKept && stillOpen() && place(item).placed.nodes.length > 0) await savePendingEdits()
        if (!stillOpen()) {
          keepUnplacedNodes(documentId, item.nodes, 'request')
          continue
        }
        const { placed, unplaced, reason } = place(item)
        keepUnplacedNodes(documentId, unplaced, reason)
        if (placed.nodes.length === 0) continue
        if (!versionKept) {
          versionKept = true
          useGraphStore.getState().markVersionOrigin('lot')
        }
        try {
          await apply(
            item.parent_node_id,
            {
              nodes: placed.nodes,
              suggested_connections: placed.suggested_connections,
              generated_choices_count: item.generated_choices_count,
              connected_choices_count: item.connected_choices_count,
              failed_choices_count: item.failed_choices_count,
              total_choices_count: item.total_choices_count,
              context_gdd_content_fingerprint: item.context_gdd_content_fingerprint,
              context_gdd_selections: item.context_gdd_selections,
              batch_count: placed.nodes.length,
            },
            {
              context_selections: contexts[item.parent_node_id],
              instructions: '',
              generate_all_choices: true,
            }
          )
        } catch (err) {
          console.error('[BatchGenerate] apply failed', item.parent_node_id, err)
          keepUnplacedNodes(documentId, placed.nodes, 'request')
        }
      }
      // Pas avant : la page se recharge parfois pendant `savePendingEdits`, et le rapport est payé.
      finishApply()
      setReport(pendingApplyReport)
      setShowModal(true)
      setProgress(null)
    })()
  }, [pendingApplyReport, openId, isGraphLoading, startApply, finishApply, toast])

  const requireDialogue = useCallback(
    (target: DialogueRef | null | undefined): boolean => {
      if (!target || isDialogueOpen(target, useGraphStore.getState())) return true
      toast(`Ce lot appartient à « ${target.label} » : rouvrir cette scène pour le relancer.`, 'warning')
      return false
    },
    [toast]
  )

  const dismissReport = useCallback(() => {
    setReport(null)
    dismissJobReport()
  }, [dismissJobReport])

  const cancelBatchGenerate = useCallback(() => {
    abortRef.current = true
    cancelActiveJob()
  }, [cancelActiveJob])

  const runSequential = useCallback(
    async (parentIds: string[]) => {
      abortRef.current = false
      setIsGeneratingLocal(true)
      setReport(null)
      setProgress({ current: 0, total: parentIds.length, detail: 'Réplique 0/' + parentIds.length })
      setShowModal(true)

      const generateFromNode = useGraphStore.getState().generateFromNode
      const origin = captureDialogueOrigin(useGraphStore.getState())
      reportDialogueRef.current = origin
      const leftDialogue = () => {
        const state = useGraphStore.getState()
        return isGraphLeft(state) || !isOriginStillOpen(origin, state) || isSceneReadOnly(state)
      }
      const collected: BatchGenerateParentItem[] = []
      let versionKept = false

      for (let index = 0; index < parentIds.length; index += 1) {
        const switched = leftDialogue()
        if (abortRef.current || switched) {
          for (const remaining of parentIds.slice(index)) {
            collected.push({
              parent_node_id: remaining,
              status: 'cancelled',
              nodes: [],
              suggested_connections: [],
              warning: switched ? 'Scène quittée' : 'Lot annulé',
            })
          }
          break
        }

        const parentId = parentIds[index]
        const nParents = parentIds.length
        setProgress({
          current: index,
          total: nParents,
          detail: `Réplique ${index + 1}/${nParents}`,
        })

        const node = shownParent(parentId)
        if (!node) {
          collected.push({
            parent_node_id: parentId,
            status: 'error',
            nodes: [],
            suggested_connections: [],
            error: 'Réplique introuvable',
          })
          continue
        }
        if (!hasUnconnectedChoice(node)) {
          collected.push({
            parent_node_id: parentId,
            status: 'skipped',
            nodes: [],
            suggested_connections: [],
            warning: 'Aucune réponse libre à générer',
          })
          continue
        }

        const choiceKeys = choiceKeysOfNode(parentId)
        /** Reçu et à poser : gardé sans place si la pose échoue, compté au rapport sinon. */
        let received: BatchGenerateParentItem['nodes'] = []
        const beforeApply: BeforeApply = async (response) => {
          const nodes = (response.nodes?.length ? response.nodes : response.node ? [response.node] : []) as typeof received
          const answer = { nodes, suggested_connections: response.suggested_connections ?? [] }
          received = nodes
          if (!versionKept && !leftDialogue() && placeBatchResult(parentId, choiceKeys, answer).placed.nodes.length > 0) {
            await savePendingEdits()
          }
          if (isGraphLeft(useGraphStore.getState())) {
            // Plus rien n'enregistre ce graphe, que la pose accepterait pourtant.
            keepUnplacedNodes(origin.documentId, nodes, 'request')
            received = []
            return null
          }
          // Autre dialogue ouvert : la pose refuse, et le texte reste gardé.
          if (leftDialogue()) return response
          const { placed, unplaced, reason } = placeBatchResult(parentId, choiceKeys, answer)
          keepUnplacedNodes(origin.documentId, unplaced, reason)
          received = placed.nodes
          if (!versionKept && placed.nodes.length > 0) {
            versionKept = true
            useGraphStore.getState().markVersionOrigin('lot')
          }
          return placed.nodes.length > 0 || nodes.length === 0
            ? ({ ...response, node: null, ...placed } as unknown as typeof response)
            : null
        }
        try {
          const result = await generateFromNode(parentId, '', {
            beforeApply,
            llm_model_identifier: useLLMStore.getState().model,
            generate_all_choices: true,
            onBatchProgress: (j: number, k: number) => {
              setProgress({
                current: index,
                total: nParents,
                detail: `Réplique ${index + 1}/${nParents} — ${j}/${k}`,
              })
            },
          })
          const placedNodes = received.length > 0 ? received : result.nodeId ? [{ id: result.nodeId }] : []
          collected.push({
            parent_node_id: parentId,
            // Rien de posé : ni compté, ni proposé à « Réessayer » (les textes sont déjà payés).
            status: placedNodes.length > 0 ? 'ok' : 'skipped',
            ...(placedNodes.length > 0 ? {} : { warning: 'Aucune réplique posée dans la scène ; tout texte reçu est gardé sans place' }),
            nodes: placedNodes,
            suggested_connections: [],
            generated_choices_count: placedNodes.length,
            connected_choices_count: result.batchInfo?.connectedChoices,
            failed_choices_count: result.batchInfo?.failedChoices,
            total_choices_count: result.batchInfo?.totalChoices,
          })
        } catch (err) {
          keepUnplacedNodes(origin.documentId, received, 'request')
          const message = getErrorMessage(err)
          const isSkip = hasErrorCode(err, NOTHING_TO_GENERATE)
          collected.push({
            parent_node_id: parentId,
            status: isSkip ? 'skipped' : 'error',
            nodes: [],
            suggested_connections: [],
            error: isSkip ? undefined : message,
            warning: isSkip ? message : undefined,
          })
        }

        setProgress({
          current: index + 1,
          total: nParents,
          detail: `Réplique ${index + 1}/${nParents} terminée`,
        })
      }

      const result = summarizeLocal(collected, abortRef.current)
      setReport(result)
      if (leftDialogue()) {
        toast(
          `Lot arrêté : scène quittée. ${countLabel(result.total_nodes_generated, 'réplique générée', 'répliques générées')} dans « ${origin.label} ».`,
          'warning',
          8000
        )
      } else {
        toast(
          abortRef.current
            ? 'Génération en lot annulée'
            : generatedLotSummary(result),
          abortRef.current || result.error_count > 0 ? 'warning' : 'success',
          4000
        )
      }
      setIsGeneratingLocal(false)
      setProgress(null)
    },
    [toast]
  )

  const runJob = useCallback(
    async (parentIds: string[], resumeJobId?: string) => {
      const held = useBatchNodeGenerationJobStore.getState()
      if (held.pendingApplyReport && held.dialogue) {
        // Un nouveau job effacerait ce rapport, déjà payé.
        toast(
          `Le lot de « ${held.dialogue.label} » attend d’être ajouté : rouvrir cette scène avant d’en lancer un autre.`,
          'warning',
          8000
        )
        setIsGeneratingLocal(false)
        return
      }
      if (resumeKeptLot()) {
        // Suivi coupé plus tôt : un nouveau job prendrait la place du lot gardé.
        toast('Un lot lancé plus tôt n’est pas encore arrivé : son suivi reprend d’abord.', 'warning', 8000)
        setIsGeneratingLocal(false)
        return
      }
      useGraphStore.getState().ensureSceneStored()
      const specs: BatchGenerateParentSpec[] = []
      for (const id of parentIds) {
        const spec = buildParentSpec(id)
        if (spec) specs.push(spec)
      }
      if (specs.length < 2) {
        toast('Sélectionner au moins 2 répliques.', 'warning')
        setIsGeneratingLocal(false)
        return
      }
      // Si après filtre introuvables on est sous le seuil job, basculer en séquentiel
      // (jamais pour une reprise : le serveur détient les parents déjà générés).
      if (specs.length < BATCH_GENERATE_JOB_MIN && !resumeJobId) {
        await runSequential(specs.map((s) => s.parent_node_id))
        return
      }

      setShowModal(true)
      setReport(null)
      const state = useGraphStore.getState()
      const dialogue = openDialogueRef(state)
      const choiceKeys = Object.fromEntries(specs.map(({ parent_node_id: id }) => [id, choiceKeysOfNode(id)]))
      const contexts = Object.fromEntries(specs.map((spec) => [spec.parent_node_id, spec.context_selections]))
      if (resumeJobId === held.jobId) {
        // Reprise : les répliques déjà écrites l'ont été sur les réponses et le contexte du premier départ.
        Object.assign(choiceKeys, held.choiceKeys)
        for (const item of held.report?.items ?? []) {
          if (item.status === 'ok') contexts[item.parent_node_id] = held.contexts[item.parent_node_id]
        }
      }
      // Tons et profil sont ceux du dialogue : un seul envoi pour tous les parents.
      const created = await startBatchGenerateFromNodesJob({
        document_id: state.dialogueMetadata.filename || undefined,
        ...(await buildSceneBatchCommonBody(specs[0].parent_node_id)),
        parents: specs,
        ...(resumeJobId ? { resume_job_id: resumeJobId } : {}),
      })
      setProgress({
        current: 0,
        total: created.total,
        detail: resumeJobId ? 'Reprise du lot' : 'Lot démarré',
      })
      startPolling(created.job_id, dialogue, choiceKeys, contexts)
      // Relais vers `jobIsPolling` : ce hook n'est plus "local" une fois le
      // job accepté par le serveur — évite que `isGenerating` reste bloqué
      // à `true` une fois le job (et le polling) terminés.
      setIsGeneratingLocal(false)
      toast('Génération en lot lancée en arrière-plan', 'info', 3000)
    },
    [resumeKeptLot, startPolling, runSequential, toast]
  )

  const startBatchGenerate = useCallback(
    async (parentIds?: string[]) => {
      if (submittingRef.current || isGeneratingLocal || jobIsPolling || isSceneReadOnly(useGraphStore.getState())) return
      const ids =
        parentIds && parentIds.length > 0
          ? [...parentIds]
          : [...useGraphStore.getState().selectedNodeIds]
      if (ids.length < 2) {
        toast('Sélectionner au moins 2 répliques.', 'warning')
        return
      }
      lastParentIdsRef.current = ids
      submittingRef.current = true
      setIsGeneratingLocal(true)
      try {
        if (ids.length < BATCH_GENERATE_JOB_MIN) {
          await runSequential(ids)
        } else {
          await runJob(ids)
        }
      } catch (err) {
        toast(getErrorMessage(err), 'error')
        setIsGeneratingLocal(false)
      } finally {
        submittingRef.current = false
      }
    },
    [runJob, runSequential, toast, isGeneratingLocal, jobIsPolling]
  )

  const resumeInterruptedJob = useCallback(async () => {
    const { jobId, report: partial, dialogue } = useBatchNodeGenerationJobStore.getState()
    const parentIds = partial?.items.map((i) => i.parent_node_id) ?? []
    if (!jobId || parentIds.length === 0) return
    if (submittingRef.current || jobIsPolling) return
    if (!requireDialogue(dialogue) || isSceneReadOnly(useGraphStore.getState())) return
    submittingRef.current = true
    setIsGeneratingLocal(true)
    try {
      await runJob(parentIds, jobId)
    } catch (err) {
      toast(getErrorMessage(err), 'error')
      setIsGeneratingLocal(false)
    } finally {
      submittingRef.current = false
    }
  }, [jobIsPolling, requireDialogue, runJob, toast])

  /** « Réessayer les échecs », ou « Reprendre » quand le lot a été interrompu. */
  const retryFailedParents = useCallback(async () => {
    if (jobStatus === 'interrupted') {
      await resumeInterruptedJob()
      return
    }
    const failed =
      report?.items
        .filter((i) => i.status === 'error')
        .map((i) => i.parent_node_id) || []
    if (failed.length === 0 || !requireDialogue(reportDialogueRef.current)) return
    await startBatchGenerate(failed)
  }, [jobStatus, report, requireDialogue, resumeInterruptedJob, startBatchGenerate])

  return {
    isGenerating,
    progress,
    report: report || jobReport,
    showModal,
    setShowModal,
    dismissReport,
    startBatchGenerate,
    cancelBatchGenerate,
    retryFailedParents,
  }
}
