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
import type { UseToastFn } from '../components/shared'
import { useBatchNodeGenerationJobStore } from '../store/batchNodeGenerationJobStore'
import { useGraphStore } from '../store/graphStore'
import { useLLMStore } from '../store/llmStore'
import { effectiveSceneSheet, openSceneGeneration } from '../store/slices/sceneSlice'
import { currentGraphGenerationSettings } from '../utils/graphGenerationSettings'
import { resolveSceneAuthorProfile } from '../store/sceneProfileStore'
import {
  captureDialogueOrigin,
  isDialogueOpen,
  isOriginStillOpen,
  openDialogueId,
  openDialogueRef,
  type DialogueRef,
} from '../store/utils/dialogueOrigin'
import { getErrorMessage } from '../types/errors'
import { serializeDialogueNodesForApi } from '../utils/dialoguePathContext'
import { choiceHasOpenSlot, type SlotChoice } from '../utils/graphChoiceLabels'
import { composeSceneInstructions, sceneAuthorProfileId, sceneTones } from '../utils/sceneSheet'
import { isTextCardsWorkingLayout } from '../utils/syncDocLayout'
import { withoutAbsentOutcomes } from '../utils/textCardGraph'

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

/** Parent tel que la vue le montre : sur les cartes, une suite vers une carte disparue est à écrire. */
function shownParent(parentId: string): Node | undefined {
  const { nodes, layout } = useGraphStore.getState()
  const node = nodes.find((n) => n.id === parentId)
  return node && isTextCardsWorkingLayout(layout)
    ? withoutAbsentOutcomes(node, new Set(nodes.map((n) => n.id)))
    : node
}

/** Contexte, PNJ, PJ et brief d'un parent du lot : ceux de la fiche de scène. */
function sceneGenerationFor(parentId: string) {
  return openSceneGeneration(useGraphStore.getState(), parentId)
}

function contextForParent(parentId: string): Record<string, unknown> {
  return sceneGenerationFor(parentId).contextSelections as unknown as Record<string, unknown>
}

function emptyLocalReport(partial: Partial<BatchGenerateReport> = {}): BatchGenerateReport {
  return {
    items: [],
    cancelled: false,
    started_at: new Date().toISOString(),
    finished_at: new Date().toISOString(),
    ok_count: 0,
    error_count: 0,
    skipped_count: 0,
    total_nodes_generated: 0,
    ...partial,
  }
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

function buildParentSpec(parentId: string): BatchGenerateParentSpec | null {
  const node = shownParent(parentId)
  if (!node) return null
  const generation = sceneGenerationFor(parentId)
  return {
    parent_node_id: parentId,
    parent_node_content: { ...(node.data as Record<string, unknown>) },
    context_selections: generation.contextSelections as unknown as Record<string, unknown>,
    user_instructions: composeSceneInstructions(generation.brief, ''),
    npc_speaker_id: generation.npcSpeakerId,
    player_character_id: generation.playerCharacterId,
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
  const cancelActiveJob = useBatchNodeGenerationJobStore((s) => s.cancelActiveJob)
  const clearPendingApply = useBatchNodeGenerationJobStore((s) => s.clearPendingApply)
  const dismissJobReport = useBatchNodeGenerationJobStore((s) => s.dismissReport)

  const isGenerating = isGeneratingLocal || jobIsPolling
  const openId = useGraphStore(openDialogueId)
  const isGraphLoading = useGraphStore((s) => s.isLoading)

  useEffect(() => {
    if (jobIsPolling) {
      setProgress({
        current: jobCurrent,
        total: jobTotal,
        detail: jobDetail || `Nœud ${jobCurrent}/${jobTotal}`,
      })
    }
  }, [jobIsPolling, jobCurrent, jobTotal, jobDetail])

  /** Le rapport d'un job attend que son dialogue soit rouvert : les ids se répètent ailleurs. */
  useEffect(() => {
    if (!pendingApplyReport || isGraphLoading) return
    const job = useBatchNodeGenerationJobStore.getState()
    // Effet rejoué au montage (StrictMode) : rapport déjà consommé.
    if (job.pendingApplyReport !== pendingApplyReport) return
    const target = job.dialogue ?? null
    const hasNodes = pendingApplyReport.items.some(
      (item) => item.status === 'ok' && item.nodes?.length
    )
    if (target && hasNodes && !isDialogueOpen(target, useGraphStore.getState())) {
      if (heldNoticeRef.current !== pendingApplyReport) {
        heldNoticeRef.current = pendingApplyReport
        setProgress(null)
        toast(
          `Lot terminé pour « ${target.label} » : rouvrez ce dialogue, sans recharger la page, pour y ajouter les nœuds.`,
          'warning',
          8000
        )
      }
      return
    }
    // Consommé avant d'appliquer : l'effet peut repasser pendant la boucle.
    clearPendingApply()
    reportDialogueRef.current = target
    void (async () => {
      const apply = useGraphStore.getState().applyGenerateNodeResponse
      for (const item of pendingApplyReport.items) {
        if (item.status !== 'ok' || !item.nodes?.length) continue
        try {
          await apply(
            item.parent_node_id,
            {
              nodes: item.nodes,
              suggested_connections: item.suggested_connections,
              generated_choices_count: item.generated_choices_count,
              connected_choices_count: item.connected_choices_count,
              failed_choices_count: item.failed_choices_count,
              total_choices_count: item.total_choices_count,
              context_gdd_content_fingerprint: item.context_gdd_content_fingerprint,
              batch_count: item.nodes.length,
            },
            {
              context_selections: contextForParent(item.parent_node_id),
              instructions: '',
              generate_all_choices: true,
            }
          )
        } catch (err) {
          console.error('[BatchGenerate] apply failed', item.parent_node_id, err)
        }
      }
      setReport(pendingApplyReport)
      setShowModal(true)
      setProgress(null)
    })()
  }, [pendingApplyReport, openId, isGraphLoading, clearPendingApply, toast])

  const requireDialogue = useCallback(
    (target: DialogueRef | null | undefined): boolean => {
      if (!target || isDialogueOpen(target, useGraphStore.getState())) return true
      toast(`Ce lot appartient à « ${target.label} » : rouvrez ce dialogue pour le relancer.`, 'warning')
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
      setProgress({ current: 0, total: parentIds.length, detail: 'Nœud 0/' + parentIds.length })
      setShowModal(true)

      const generateFromNode = useGraphStore.getState().generateFromNode
      const origin = captureDialogueOrigin(useGraphStore.getState())
      reportDialogueRef.current = origin
      const leftDialogue = () => !isOriginStillOpen(origin, useGraphStore.getState())
      const collected: BatchGenerateParentItem[] = []

      for (let index = 0; index < parentIds.length; index += 1) {
        const switched = leftDialogue()
        if (abortRef.current || switched) {
          for (const remaining of parentIds.slice(index)) {
            collected.push({
              parent_node_id: remaining,
              status: 'cancelled',
              nodes: [],
              suggested_connections: [],
              warning: switched ? 'Dialogue changé' : 'Annulé',
            })
          }
          break
        }

        const parentId = parentIds[index]
        const nParents = parentIds.length
        setProgress({
          current: index,
          total: nParents,
          detail: `Nœud ${index + 1}/${nParents}`,
        })

        const node = shownParent(parentId)
        if (!node) {
          collected.push({
            parent_node_id: parentId,
            status: 'error',
            nodes: [],
            suggested_connections: [],
            error: 'Nœud introuvable',
          })
          continue
        }
        if (!hasUnconnectedChoice(node)) {
          collected.push({
            parent_node_id: parentId,
            status: 'skipped',
            nodes: [],
            suggested_connections: [],
            warning: 'Aucun choix libre à générer',
          })
          continue
        }

        try {
          const result = await generateFromNode(parentId, '', {
            llm_model_identifier: useLLMStore.getState().model,
            generate_all_choices: true,
            choices_mode: 'capped',
            onBatchProgress: (j: number, k: number) => {
              setProgress({
                current: index,
                total: nParents,
                detail: `Nœud ${index + 1}/${nParents} — ${j}/${k}`,
              })
            },
          })
          const nodesAfter = useGraphStore.getState().nodes
          const parentAfter = nodesAfter.find((n) => n.id === parentId)
          const linkedTargets = new Set(
            ((parentAfter?.data?.choices || []) as Array<{ targetNode?: string }>)
              .map((c) => c.targetNode)
              .filter(Boolean)
          )
          const newNodes = nodesAfter
            .filter((n) => linkedTargets.has(n.id) && n.id !== parentId)
            .map((n) => ({ id: n.id, ...(n.data as object) })) as BatchGenerateParentItem['nodes']

          collected.push({
            parent_node_id: parentId,
            status: 'ok',
            nodes: newNodes.length
              ? newNodes
              : result.nodeId
                ? [{ id: result.nodeId }]
                : [],
            suggested_connections: [],
            generated_choices_count: result.batchInfo?.generatedChoices,
            connected_choices_count: result.batchInfo?.connectedChoices,
            failed_choices_count: result.batchInfo?.failedChoices,
            total_choices_count: result.batchInfo?.totalChoices,
          })
        } catch (err) {
          const message = getErrorMessage(err)
          const isSkip =
            /déjà connectés|aucun choix|aucun nœud à générer/i.test(message)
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
          detail: `Nœud ${index + 1}/${nParents} terminé`,
        })
      }

      const result = summarizeLocal(collected, abortRef.current)
      setReport(result)
      if (leftDialogue()) {
        toast(
          `Lot arrêté : vous avez changé de dialogue. ${result.total_nodes_generated} nœuds générés dans « ${origin.label} ».`,
          'warning',
          8000
        )
      } else {
        toast(
          abortRef.current
            ? 'Génération batch annulée'
            : `${result.total_nodes_generated} nœuds générés depuis ${result.ok_count} nœuds de départ`,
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
          `Le lot de « ${held.dialogue.label} » attend d’être ajouté : rouvrez ce dialogue avant d’en lancer un autre.`,
          'warning',
          8000
        )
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
        toast('Moins de 2 parents sélectionnés', 'warning')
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
      // Tons et profil sont ceux du dialogue : un seul envoi pour tous les parents.
      const sheet = effectiveSceneSheet(state)
      const tones = sceneTones(sheet)
      const created = await startBatchGenerateFromNodesJob({
        document_id: state.dialogueMetadata.filename || undefined,
        narrative_tags: tones.length > 0 ? tones : undefined,
        author_profile: await resolveSceneAuthorProfile(sceneAuthorProfileId(sheet)),
        parents: specs,
        dialogue_nodes: serializeDialogueNodesForApi(state.nodes),
        llm_model_identifier: useLLMStore.getState().model,
        choices_mode: 'capped',
        ...currentGraphGenerationSettings(sceneGenerationFor(specs[0].parent_node_id).maxContextTokens),
        ...(resumeJobId ? { resume_job_id: resumeJobId } : {}),
      })
      setProgress({
        current: 0,
        total: created.total,
        detail: resumeJobId ? 'Reprise du lot' : 'Job démarré',
      })
      startPolling(created.job_id, dialogue)
      // Relais vers `jobIsPolling` : ce hook n'est plus "local" une fois le
      // job accepté par le serveur — évite que `isGenerating` reste bloqué
      // à `true` une fois le job (et le polling) terminés.
      setIsGeneratingLocal(false)
      toast('Génération batch lancée en arrière-plan', 'info', 3000)
    },
    [startPolling, runSequential, toast]
  )

  const startBatchGenerate = useCallback(
    async (parentIds?: string[]) => {
      if (submittingRef.current || isGeneratingLocal || jobIsPolling) return
      const ids =
        parentIds && parentIds.length > 0
          ? [...parentIds]
          : [...useGraphStore.getState().selectedNodeIds]
      if (ids.length < 2) {
        toast('Sélectionnez au moins 2 nœuds', 'warning')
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
    if (!requireDialogue(dialogue)) return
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

export { emptyLocalReport, hasUnconnectedChoice }
