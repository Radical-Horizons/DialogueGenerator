/**
 * Emplacement à écrire (story 20.11 lot B) : consigne, génération diffusée et provenance « généré »,
 * le temps de la session. Le Script et le Graphe montrent le même emplacement : son état vit ici, pas
 * dans un composant, et une génération continue quand on change de vue ou qu'on quitte la scène.
 *
 * Un emplacement = `dialogue|parent|réponse|issue`. Un seul job par emplacement : l'état est posé
 * avant tout `await`, un second CTRL+↵ bute dessus. Le flux SSE (`draft`, `trace`) est coalescé :
 * un seul `set` par image, jamais un par événement. À `complete`, le résultat est posé par le front
 * (`applyGenerateNodeResponse`, liaisons par `connectNodes`) ; dialogue fermé ou rechargé entre-temps,
 * il attend dans l'emplacement (« Garder ce qui est écrit », « Retirer »).
 *
 * Rien n'est écrit dans le document hors de la réplique créée : ni consigne, ni brouillon, ni teinte.
 */
import { create } from 'zustand'
import { useGraphStore } from './graphStore'
import { useGraphViewStore } from './graphViewStore'
import { useLLMStore } from './llmStore'
import { buildGenerateNodeRequest } from './slices/generationSlice'
import {
  captureDialogueOrigin,
  isDialogueOpen,
  isOriginStillOpen,
  openDialogueId,
  type DialogueOrigin,
} from './utils/dialogueOrigin'
import {
  cancelGenerateNodeJob,
  createGenerateNodeJob,
  EMPTY_GENERATION_DRAFT,
  readGenerationDraft,
  type GenerationDraft,
  type GraphGenerationEvent,
} from '../api/graphGenerationJobs'
import { getBudget } from '../api/costs'
import type { BudgetResponse } from '../types/costs'
import type { GenerateNodeResponse } from '../types/graph'
import { getErrorMessage } from '../types/errors'
import { formatCost } from '../utils/formatCurrency'
import { isBudgetReached, isQuotaExceededError } from '../utils/budgetReached'
import { GRAPH_DEFAULT_REPLY_INSTRUCTION } from '../utils/sceneSheet'
import { TEST_RESULT_EDGE_CONFIG, type TestOutcomeHandle } from '../utils/graphEdgeBuilders'
import { choiceKeyOf, stableChoiceId } from '../utils/stableChoiceId'
import { isTextCardsWorkingLayout } from '../utils/syncDocLayout'
import { estimateTextCardHeight, textCardChildPosition, textCardsDirection } from '../utils/textCardLayout'
import { createStallWatchdog, SSE_HEARTBEAT_EVENT } from '../utils/sseStallWatchdog'
import { isPageUnloading } from '../utils/pageUnload'
import { writeContinuation, type WriteTarget } from '../components/scene/script/scriptModel'
import type { ScriptOutcome } from '../utils/scriptPath'

export interface WriteSlotTarget {
  /** Réplique dont on écrit la suite (la carte, jamais la barre de test). */
  parentNodeId: string
  /** `null` : suite directe (`nextNode`) d'une réplique sans réponses. */
  choiceIndex: number | null
  /** Issue seule d'une réponse testée. */
  outcome: TestOutcomeHandle | null
  /** Locuteur attendu de la suite. */
  speaker: string
}

/**
 * `starting` : job demandé ; `streaming` : flux suivi ; `interrupting` : interruption demandée ;
 * `interrupted` / `error` : texte et coût gardés ; `ready` : fini dialogue fermé, le résultat attend.
 */
export type WriteSlotStatus = 'starting' | 'streaming' | 'interrupting' | 'interrupted' | 'error' | 'ready'

export interface WriteSlotGeneration {
  runId: number
  status: WriteSlotStatus
  dialogueId: string
  target: WriteSlotTarget
  /** Consigne envoyée (celle du défaut si l'auteur n'en a pas écrit). */
  instructions: string
  jobId: string | null
  draft: GenerationDraft
  trace: string
  costEngagedUsd: number
  receivedTokens: number
  /** Tokens de réponse attendus d'après l'estimation, pour « n / ≈ N TOKENS REÇUS ». */
  expectedTokens: number | null
  startedAt: number
  /** `elapsedMs` : temps écoulé depuis la demande, pour « DÉLAI DÉPASSÉ APRÈS 60 S ». */
  error: { message: string; code: string; elapsedMs: number } | null
  /** Résultat arrivé dialogue fermé. */
  result: { response: GenerateNodeResponse; costUsd: number; durationMs: number } | null
  /** « Garder ce qui est écrit » pendant l'écriture : la réplique se crée à l'arrêt. */
  keepOnStop: boolean
}

/** Texte reçu d'une réplique générée, et ce qu'a coûté l'appel. */
export interface GeneratedProvenance {
  line: string
  /** Texte reçu de chaque réponse, par `choiceKeyOf`. */
  choices: Record<string, string>
  durationMs: number
  costUsd: number
}

export const ACTIVE_STATUSES: ReadonlySet<WriteSlotStatus> = new Set(['starting', 'streaming', 'interrupting'])

interface WriteSlotState {
  /** Consigne au repos, par emplacement. */
  instructions: Record<string, string>
  generations: Record<string, WriteSlotGeneration>
  /** Refus du serveur au POST (429 sous le plafond) : la raison, par emplacement. */
  blocked: Record<string, string>
  /** Plafond atteint : dit en place dans chaque emplacement. */
  reachedBudget: BudgetResponse | null
  /** Emplacement ouvert dans le Graphe par « À ÉCRIRE ». */
  graphSlot: { dialogueId: string; target: WriteSlotTarget } | null
  /** Provenance « généré », par `dialogue|nœud`. */
  generated: Record<string, GeneratedProvenance>

  setInstructions: (key: string, text: string) => void
  openGraphSlot: (target: WriteSlotTarget) => void
  closeGraphSlot: () => void
  refreshBudget: () => Promise<void>
  /** CTRL+↵ : vrai si un job est demandé. */
  generate: (target: WriteSlotTarget, options?: { expectedTokens?: number | null }) => Promise<boolean>
  interrupt: (key: string) => Promise<void>
  /** Réplique créée depuis le brouillon (ou le résultat en attente), reliée comme « taper ». */
  keepWritten: (key: string) => Promise<string | null>
  discard: (key: string) => void
  retry: (key: string) => Promise<boolean>
  reset: () => void
}

export function writeSlotKey(dialogueId: string, target: Pick<WriteSlotTarget, 'parentNodeId' | 'choiceIndex' | 'outcome'>): string {
  return `${dialogueId}|${target.parentNodeId}|${target.choiceIndex ?? '-'}|${target.outcome ?? '-'}`
}

export function generatedKey(dialogueId: string, nodeId: string): string {
  return `${dialogueId}|${nodeId}`
}

export function currentDialogueId(): string | null {
  return openDialogueId(useGraphStore.getState())
}

/** Cible de « taper » (même création reliée que l'emplacement du Script). */
export function toWriteTarget(target: WriteSlotTarget): WriteTarget {
  const outcome =
    target.outcome === null
      ? null
      : (TEST_RESULT_EDGE_CONFIG.findIndex(({ handleId }) => handleId === target.outcome) as ScriptOutcome)
  return { parentNodeId: target.parentNodeId, choiceIndex: target.choiceIndex, outcome, speaker: target.speaker }
}

/**
 * Place de la suite d'une réponse sur le canvas des cartes : à droite du parent, dans la rangée de
 * la réponse (mêmes calculs qu'une génération). Hors cartes : `undefined` (place par défaut).
 */
export function slotChildPosition(target: Pick<WriteSlotTarget, 'parentNodeId' | 'choiceIndex'>): { x: number; y: number } | undefined {
  const state = useGraphStore.getState()
  if (!isTextCardsWorkingLayout(state.layout)) return undefined
  const parent = state.nodes.find((node) => node.id === target.parentNodeId)
  if (!parent) return undefined
  const choices = (parent.data?.choices ?? []) as Array<{ targetNode?: string }>
  const heights = choices.map((choice) => {
    const existing = state.nodes.find((node) => node.id === choice?.targetNode)
    return estimateTextCardHeight(existing ?? { data: {} })
  })
  return textCardChildPosition({
    parent,
    siblingIndex: target.choiceIndex ?? 0,
    siblingHeights: heights,
    spacingMode: state.layoutSpacingMode,
    direction: textCardsDirection(state.layout),
  })
}

/** Texte reçu, réponse par réponse, de la réplique telle qu'elle est dans le graphe. */
function provenanceOf(nodeId: string, durationMs: number, costUsd: number): GeneratedProvenance | null {
  const node = useGraphStore.getState().nodes.find((n) => n.id === nodeId)
  if (!node) return null
  const data = (node.data ?? {}) as { line?: unknown; choices?: unknown }
  const choices: Record<string, string> = {}
  if (Array.isArray(data.choices)) {
    data.choices.forEach((choice, index) => {
      const text = (choice as { text?: unknown } | null)?.text
      if (typeof text === 'string') choices[choiceKeyOf(choice, index)] = text
    })
  }
  return { line: typeof data.line === 'string' ? data.line : '', choices, durationMs, costUsd }
}

// --- Flux SSE ------------------------------------------------------------------------------

/** Délai laissé à `EventSource` pour se reconnecter avant de déclarer le flux perdu. */
export const WRITE_SLOT_RECONNECT_GRACE_MS = 10_000
export const CONNECTION_LOST_MESSAGE = 'Connexion au serveur perdue.'
export const RESULT_NOT_APPLIED_MESSAGE =
  'La réplique reçue n’a pas pu être posée : sa réplique de départ a peut-être été supprimée.'

interface Runner {
  runId: number
  close: () => void
}

const runners = new Map<string, Runner>()
let nextRunId = 1

function closeRunner(key: string): void {
  const runner = runners.get(key)
  if (!runner) return
  runners.delete(key)
  runner.close()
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

export const useWriteSlotStore = create<WriteSlotState>((set, get) => {
  const generationOf = (key: string, runId: number): WriteSlotGeneration | null => {
    const generation = get().generations[key]
    return generation && generation.runId === runId ? generation : null
  }

  const patchGeneration = (key: string, runId: number, patch: Partial<WriteSlotGeneration>): void => {
    set((state) => {
      const generation = state.generations[key]
      if (!generation || generation.runId !== runId) return state
      return { generations: { ...state.generations, [key]: { ...generation, ...patch } } }
    })
  }

  const dropGeneration = (key: string): void => {
    set((state) => {
      if (!(key in state.generations)) return state
      const generations = { ...state.generations }
      delete generations[key]
      return { generations }
    })
  }

  /** Une génération posée : consigne effacée, teinte et coût gardés, emplacement du Graphe refermé. */
  const settle = (key: string, dialogueId: string, nodeId: string | null, durationMs: number, costUsd: number) => {
    const provenance = nodeId ? provenanceOf(nodeId, durationMs, costUsd) : null
    const { graphSlot } = get()
    // Ouvert dans le Graphe : la vue suit la carte posée à droite.
    if (nodeId && graphSlot && writeSlotKey(graphSlot.dialogueId, graphSlot.target) === key) {
      useGraphViewStore.getState().focusNode(nodeId)
    }
    set((state) => {
      const generations = { ...state.generations }
      delete generations[key]
      const instructions = { ...state.instructions }
      delete instructions[key]
      const graphSlotKey = state.graphSlot ? writeSlotKey(state.graphSlot.dialogueId, state.graphSlot.target) : null
      return {
        generations,
        instructions,
        graphSlot: graphSlotKey === key ? null : state.graphSlot,
        generated:
          provenance && nodeId
            ? { ...state.generated, [generatedKey(dialogueId, nodeId)]: provenance }
            : state.generated,
      }
    })
  }

  /** Pose le résultat d'un job dans le graphe ouvert ; faux si ce n'est pas le bon dialogue. */
  const applyResult = async (
    key: string,
    generation: WriteSlotGeneration,
    response: GenerateNodeResponse,
    origin: DialogueOrigin,
    durationMs: number,
    costUsd: number,
  ): Promise<boolean> => {
    if (!isOriginStillOpen(origin, useGraphStore.getState())) return false
    const applied = await useGraphStore.getState().applyGenerateNodeResponse(generation.target.parentNodeId, response, {
      // La consigne n'entre jamais dans le document (pas de `lastGenerationInstructions`).
      instructions: '',
      generate_all_choices: false,
      target_choice_index: generation.target.choiceIndex,
      _origin: origin,
    })
    settle(key, generation.dialogueId, applied.nodeId ?? null, durationMs, costUsd)
    return true
  }

  const onStopped = (key: string, runId: number, draft: GenerationDraft | null, costEngagedUsd: number | undefined) => {
    const generation = generationOf(key, runId)
    // `streaming` aussi : le POST d'annulation a pu échouer alors que le serveur s'est arrêté.
    if (!generation || (generation.status !== 'interrupting' && generation.status !== 'streaming')) return
    closeRunner(key)
    patchGeneration(key, runId, {
      status: 'interrupted',
      draft: draft ?? generation.draft,
      costEngagedUsd: costEngagedUsd ?? generation.costEngagedUsd,
    })
    if (generation.keepOnStop) void get().keepWritten(key)
  }

  const fail = (key: string, runId: number, message: string, code: string, draft?: GenerationDraft | null) => {
    const generation = generationOf(key, runId)
    if (!generation || !ACTIVE_STATUSES.has(generation.status)) return
    closeRunner(key)
    patchGeneration(key, runId, {
      status: 'error',
      error: { message, code, elapsedMs: Date.now() - generation.startedAt },
      ...(draft ? { draft } : {}),
    })
  }

  /** Suit le flux d'un job : brouillon et trace coalescés à l'image, terminal appliqué aussitôt. */
  const follow = (key: string, runId: number, streamUrl: string, origin: DialogueOrigin) => {
    closeRunner(key)
    const source = new EventSource(streamUrl)
    let pending: {
      draft?: GenerationDraft
      trace: string
      cost?: number
      received?: number
    } = { trace: '' }
    let cancelFrame: (() => void) | null = null
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null
    const clearReconnect = () => {
      if (reconnectTimer !== null) clearTimeout(reconnectTimer)
      reconnectTimer = null
    }

    const flush = () => {
      cancelFrame?.()
      cancelFrame = null
      const batch = pending
      pending = { trace: '' }
      const generation = generationOf(key, runId)
      if (!generation) return
      if (batch.draft === undefined && !batch.trace && batch.cost === undefined && batch.received === undefined) return
      patchGeneration(key, runId, {
        ...(batch.draft ? { draft: batch.draft } : {}),
        ...(batch.trace ? { trace: generation.trace + batch.trace } : {}),
        ...(batch.cost !== undefined ? { costEngagedUsd: batch.cost } : {}),
        ...(batch.received !== undefined ? { receivedTokens: batch.received } : {}),
      })
    }
    const schedule = () => {
      if (cancelFrame === null) cancelFrame = onNextFrame(flush)
    }

    const stall = createStallWatchdog(() => {
      if (runners.get(key)?.runId === runId && !isPageUnloading()) fail(key, runId, CONNECTION_LOST_MESSAGE, 'network')
    })

    runners.set(key, {
      runId,
      close: () => {
        clearReconnect()
        stall.stop()
        cancelFrame?.()
        cancelFrame = null
        if (source.readyState !== EventSource.CLOSED) source.close()
      },
    })

    source.addEventListener(SSE_HEARTBEAT_EVENT, stall.kick)
    source.onopen = () => {
      clearReconnect()
      stall.kick()
    }
    source.onmessage = (event: MessageEvent) => {
      clearReconnect()
      stall.kick()
      let data: GraphGenerationEvent
      try {
        data = JSON.parse(event.data) as GraphGenerationEvent
      } catch {
        return
      }
      if (typeof data.cost_engaged_usd === 'number') pending.cost = data.cost_engaged_usd
      if (typeof data.received_tokens === 'number') pending.received = data.received_tokens
      if (data.type === 'draft') {
        pending.draft = readGenerationDraft(data.draft) ?? pending.draft
        schedule()
        return
      }
      if (data.type === 'trace') {
        if (typeof data.delta === 'string') pending.trace += data.delta
        schedule()
        return
      }
      flush()
      if (data.type === 'complete') {
        closeRunner(key)
        const generation = generationOf(key, runId)
        if (!generation) return
        const durationMs = Date.now() - generation.startedAt
        const costUsd = typeof data.cost_usd === 'number' ? data.cost_usd : 0
        void (async () => {
          try {
            if (await applyResult(key, generation, data.result, origin, durationMs, costUsd)) return
          } catch (error) {
            console.error('Résultat de la génération non posé :', error)
            fail(key, runId, RESULT_NOT_APPLIED_MESSAGE, 'request', readGenerationDraft(data.result?.node))
            return
          }
          // Dialogue fermé ou rechargé : le résultat attend dans l'emplacement.
          const finalDraft = readGenerationDraft(data.result?.node) ?? generation.draft
          patchGeneration(key, runId, {
            status: 'ready',
            draft: { ...finalDraft, choices: draftChoicesOf(data.result) ?? finalDraft.choices },
            result: { response: data.result, costUsd, durationMs },
            costEngagedUsd: costUsd,
          })
        })()
        return
      }
      if (data.type === 'cancelled') {
        onStopped(key, runId, readGenerationDraft(data.draft), data.cost_engaged_usd)
        return
      }
      if (data.type === 'error') {
        fail(key, runId, data.message || 'La génération a échoué.', data.code || 'internal', readGenerationDraft(data.draft))
      }
    }
    source.onerror = () => {
      if (isPageUnloading() || runners.get(key)?.runId !== runId) return
      if (source.readyState === EventSource.CLOSED) {
        fail(key, runId, CONNECTION_LOST_MESSAGE, 'network')
        return
      }
      // `EventSource` se reconnecte seul ; le serveur reprend au dernier `id` reçu.
      if (reconnectTimer === null) {
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null
          if (runners.get(key)?.runId === runId) fail(key, runId, CONNECTION_LOST_MESSAGE, 'network')
        }, WRITE_SLOT_RECONNECT_GRACE_MS)
      }
    }
  }

  const start = async (key: string, generation: WriteSlotGeneration, origin: DialogueOrigin): Promise<void> => {
    const { runId, target } = generation
    try {
      const built = await buildGenerateNodeRequest(useGraphStore.getState, target.parentNodeId, generation.instructions, {
        llm_model_identifier: useLLMStore.getState().model,
        target_choice_index: target.choiceIndex,
        ...(target.outcome ? { target_outcome: target.outcome } : {}),
      })
      // Interrompu ou retiré pendant la préparation : aucun job, donc aucun appel.
      if (generationOf(key, runId)?.status !== 'starting') return
      const job = await createGenerateNodeJob(built.request)
      const current = generationOf(key, runId)
      if (!current || current.status !== 'starting') {
        // Interrompu ou retiré pendant la création : le job ne doit rien dépenser pour personne.
        void cancelGenerateNodeJob(job.job_id).catch(() => {})
        return
      }
      patchGeneration(key, runId, { status: 'streaming', jobId: job.job_id })
      follow(key, runId, job.stream_url, origin)
    } catch (error) {
      if (!generationOf(key, runId)) return
      if (isQuotaExceededError(error)) {
        dropGeneration(key)
        const budget = await getBudget().catch(() => null)
        if (isBudgetReached(budget)) set({ reachedBudget: budget })
        else set((state) => ({ blocked: { ...state.blocked, [key]: getErrorMessage(error) } }))
        return
      }
      fail(key, runId, getErrorMessage(error), 'request')
    }
  }

  let budgetRequest: Promise<void> | null = null

  return {
    instructions: {},
    generations: {},
    blocked: {},
    reachedBudget: null,
    graphSlot: null,
    generated: {},

    setInstructions: (key, text) =>
      set((state) => {
        const blocked = { ...state.blocked }
        delete blocked[key]
        return { instructions: { ...state.instructions, [key]: text }, blocked }
      }),

    openGraphSlot: (target) => {
      const dialogueId = currentDialogueId()
      if (!dialogueId) return
      set({ graphSlot: { dialogueId, target } })
    },

    closeGraphSlot: () => set({ graphSlot: null }),

    refreshBudget: () => {
      if (!budgetRequest) {
        budgetRequest = getBudget()
          .then((budget) => set({ reachedBudget: isBudgetReached(budget) ? budget : null }))
          .catch(() => {
            // Lecture impossible : le POST du job tranchera (429).
          })
          .finally(() => {
            budgetRequest = null
          })
      }
      return budgetRequest
    },

    generate: async (target, options = {}) => {
      const graph = useGraphStore.getState()
      const dialogueId = openDialogueId(graph)
      if (!dialogueId || get().reachedBudget) return false
      const key = writeSlotKey(dialogueId, target)
      const existing = get().generations[key]
      if (existing && ACTIVE_STATUSES.has(existing.status)) return false
      closeRunner(key)
      const written = (get().instructions[key] ?? '').trim()
      const generation: WriteSlotGeneration = {
        runId: nextRunId++,
        status: 'starting',
        dialogueId,
        target,
        instructions: written || GRAPH_DEFAULT_REPLY_INSTRUCTION,
        jobId: null,
        draft: EMPTY_GENERATION_DRAFT,
        trace: '',
        costEngagedUsd: 0,
        receivedTokens: 0,
        expectedTokens: options.expectedTokens ?? null,
        startedAt: Date.now(),
        error: null,
        result: null,
        keepOnStop: false,
      }
      // Avant tout `await` : un second CTRL+↵ voit déjà l'emplacement occupé.
      set((state) => {
        const blocked = { ...state.blocked }
        delete blocked[key]
        return { generations: { ...state.generations, [key]: generation }, blocked }
      })
      await start(key, generation, captureDialogueOrigin(graph))
      return true
    },

    interrupt: async (key) => {
      const generation = get().generations[key]
      if (!generation) return
      const { runId } = generation
      if (generation.status === 'starting') {
        // Le job n'existe pas encore : `start` l'annulera à sa création.
        patchGeneration(key, runId, { status: 'interrupted' })
        if (generation.keepOnStop) void get().keepWritten(key)
        return
      }
      if (generation.status !== 'streaming' || !generation.jobId) return
      patchGeneration(key, runId, { status: 'interrupting' })
      try {
        const response = await cancelGenerateNodeJob(generation.jobId)
        if (response.success) {
          onStopped(key, runId, readGenerationDraft(response.draft), response.cost_engaged_usd)
          return
        }
      } catch (error) {
        console.warn('Interruption de la génération refusée :', error)
      }
      // Appel déjà terminé (donc payé) : le `complete` qui suit pose le résultat.
      const current = generationOf(key, runId)
      if (current?.status === 'interrupting') patchGeneration(key, runId, { status: 'streaming', keepOnStop: false })
    },

    keepWritten: async (key) => {
      const generation = get().generations[key]
      if (!generation) return null
      if (ACTIVE_STATUSES.has(generation.status)) {
        patchGeneration(key, generation.runId, { keepOnStop: true })
        await get().interrupt(key)
        return null
      }
      const graph = useGraphStore.getState()
      if (!isDialogueOpen({ documentId: generation.dialogueId, label: '' }, graph)) return null
      if (generation.status === 'ready' && generation.result) {
        const { response, durationMs, costUsd } = generation.result
        let applied: { nodeId?: string | null }
        try {
          applied = await useGraphStore.getState().applyGenerateNodeResponse(generation.target.parentNodeId, response, {
            instructions: '',
            generate_all_choices: false,
            target_choice_index: generation.target.choiceIndex,
          })
        } catch (error) {
          console.error('Résultat de la génération non posé :', error)
          patchGeneration(key, generation.runId, {
            status: 'error',
            error: { message: RESULT_NOT_APPLIED_MESSAGE, code: 'request', elapsedMs: durationMs },
          })
          return null
        }
        settle(key, generation.dialogueId, applied.nodeId ?? null, durationMs, costUsd)
        return applied.nodeId ?? null
      }
      const { draft } = generation
      const choices = draft.choices.filter((text) => text.trim())
      if (!draft.line.trim() && choices.length === 0) return null
      const id = writeContinuation(toWriteTarget(generation.target), {
        position: slotChildPosition(generation.target),
        data: (nodeId) => ({
          title: draft.title,
          line: draft.line,
          choices: choices.map((text, index) => ({
            choiceId: stableChoiceId(nodeId, index),
            text,
            targetNode: 'END',
          })),
          status: 'pending',
        }),
      })
      if (!id) return null
      settle(key, generation.dialogueId, id, Date.now() - generation.startedAt, generation.costEngagedUsd)
      return id
    },

    discard: (key) => {
      const generation = get().generations[key]
      if (!generation) return
      closeRunner(key)
      if (ACTIVE_STATUSES.has(generation.status) && generation.jobId) {
        void cancelGenerateNodeJob(generation.jobId).catch(() => {})
      }
      dropGeneration(key)
    },

    retry: async (key) => {
      const generation = get().generations[key]
      if (!generation || ACTIVE_STATUSES.has(generation.status)) return false
      return get().generate(generation.target, { expectedTokens: generation.expectedTokens })
    },

    reset: () => {
      for (const key of [...runners.keys()]) closeRunner(key)
      set({ instructions: {}, generations: {}, blocked: {}, reachedBudget: null, graphSlot: null, generated: {} })
    },
  }
})

/** Textes des réponses du nœud rendu, pour le brouillon d'un résultat en attente. */
function draftChoicesOf(response: GenerateNodeResponse | undefined): string[] | null {
  const choices = (response?.node as { choices?: unknown } | undefined)?.choices
  if (!Array.isArray(choices)) return null
  return choices.map((choice) => {
    const text = (choice as { text?: unknown } | null)?.text
    return typeof text === 'string' ? text : ''
  })
}

/** « GÉNÉRÉ EN 11 S · 0,02 $ » : coût réel de l'appel, gardé même après retouche du texte. */
export function generatedCostLabel(generated: { durationMs: number; costUsd: number }): string {
  return `GÉNÉRÉ EN ${Math.max(1, Math.round(generated.durationMs / 1000))} S · ${formatCost(generated.costUsd, 'USD')}`
}

/** Génération de cet emplacement dans le dialogue ouvert. */
export function useWriteSlotGeneration(key: string | null): WriteSlotGeneration | null {
  return useWriteSlotStore((state) => (key ? state.generations[key] ?? null : null))
}

/** Provenance « généré » d'une réplique du dialogue ouvert. */
export function useGeneratedProvenance(nodeId: string): GeneratedProvenance | null {
  const dialogueId = useGraphStore((state) => openDialogueId(state))
  return useWriteSlotStore((state) => (dialogueId ? state.generated[generatedKey(dialogueId, nodeId)] ?? null : null))
}
