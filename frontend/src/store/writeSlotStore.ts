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
 *
 * Options d'une réplique générée (lot C) : par `dialogue|nœud`, en mémoire de session. L'option
 * affichée est le contenu du nœud ; les autres sont des instantanés hors du document. Changer
 * d'option recopie d'abord le nœud dans l'option quittée (retouches et liens gardés), puis écrit
 * l'autre sans étape d'undo. Variante, Réessayer et Régénérer passent par le même job diffusé, à la
 * clé `dialogue|nœud|variant` : un seul job par réplique. La première réplique d'une scène vide
 * passe par le job de génération d'un dialogue (`/dialogues/generate/jobs`).
 *
 * « 4 ISSUES » (lot D) : emplacement de groupe d'une réponse testée, à la clé de la réponse sans
 * issue. Sa consigne est commune ; CTRL+↵ lance un job par issue vide, chacun à la clé de son
 * issue : chaque issue arrive dans son propre emplacement. On n'y tape pas.
 *
 * Reprise (lot D) : un job en cours est gardé pour la session (`sessionStorage`, par clé) ; au
 * retour dans la scène, son flux est rouvert et rejoue ce qui est arrivé. Job introuvable ou fini
 * sans résultat : la clé est oubliée sans bruit.
 *
 * Aucun texte payé perdu (story 20.29) : un résultat fini scène fermée est gardé sur le poste
 * (`localStorage`) et rendu à la réouverture ; un texte dont la réponse a disparu ou a été reliée
 * ailleurs va aux textes sans place (`receivedTexts.ts`). Une suite n'est jamais payée deux fois :
 * `busySlotRefs` les sort des lots, et `registerLotSlotGuard` refuse celles qu'un lot doit écrire.
 */
import { create } from 'zustand'
import { useGraphStore } from './graphStore'
import { useGraphViewStore } from './graphViewStore'
import { useLLMStore } from './llmStore'
import { installEditJournalReplies, useEditJournalStore } from './editJournalStore'
import { useReceivedTextsStore, type UnplacedReason } from './receivedTexts'
import { buildGenerateNodeRequest } from './slices/generationSlice'
import { openSceneGeneration } from './slices/sceneSlice'
import { resolveSceneAuthorProfile } from './sceneProfileStore'
import {
  captureDialogueOrigin,
  isDialogueOpen,
  isGraphLeft,
  isOriginStillOpen,
  openDialogueId,
  type DialogueOrigin,
} from './utils/dialogueOrigin'
import { savePendingEdits } from './utils/versionOrigin'
import {
  cancelGenerateNodeJob,
  createGenerateNodeJob,
  EMPTY_GENERATION_DRAFT,
  readGenerationDraft,
  type CancelGenerateNodeJobResponse,
  type GenerationDraft,
  type GraphGenerationEvent,
} from '../api/graphGenerationJobs'
import { getBudget } from '../api/costs'
import { cancelGenerationJob, createGenerationJob } from '../api/dialogues'
import { postOptionKept } from '../api/llmUsage'
import type { GenerateUnityDialogueRequest, GenerateUnityDialogueResponse } from '../types/api'
import type { BudgetResponse } from '../types/costs'
import type { GenerateNodeResponse } from '../types/graph'
import type { GraphState } from './types/graphState'
import type { SceneLotSlotRef } from '../api/sceneLots'
import { getErrorMessage } from '../types/errors'
import { renameMechanicInDocument, type MechanicKind } from '../utils/mechanicsOccurrences'
import { formatCost, formatPercent } from '../utils/formatCurrency'
import { toastManager } from '../components/shared/Toast'
import { isBudgetReached, isQuotaExceededError } from '../utils/budgetReached'
import { composeSceneInstructions, GRAPH_DEFAULT_REPLY_INSTRUCTION } from '../utils/sceneSheet'
import { currentGraphGenerationSettings, GRAPH_AUTO_CONTEXT_TOKENS } from '../utils/graphGenerationSettings'
import { choiceHasNonemptyTest, isIntendedEnd, isOpenTarget } from '../utils/graphChoiceLabels'
import { firstUnityNode } from '../utils/generationOptionDiagnostics'
import { TEST_RESULT_EDGE_CONFIG, type TestOutcomeHandle } from '../utils/graphEdgeBuilders'
import { MAX_REPLY_OPTIONS } from '../utils/editJournalModel'
import { choiceKeyOf, stableChoiceId } from '../utils/stableChoiceId'
import { isTextCardsWorkingLayout } from '../utils/syncDocLayout'
import { normalizeDialogueFilenameKey } from '../utils/formatDialogueTitle'
import { estimateTextCardHeight, textCardChildPosition, textCardsDirection } from '../utils/textCardLayout'
import { createStallWatchdog, SSE_HEARTBEAT_EVENT } from '../utils/sseStallWatchdog'
import { isPageUnloading } from '../utils/pageUnload'
import { writeContinuation, writeOpening, type WriteTarget } from '../components/scene/script/scriptModel'
import { OPENING_NODE_ID } from '../utils/scriptPath'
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

/**
 * `continuation` : suite d'une réponse (job du graphe) ; `opening` : première réplique d'une scène
 * vide (job d'ouverture, `/dialogues/generate/jobs`) ; `variant` : nouvelle option d'une réplique existante.
 */
export type WriteSlotJobKind = 'continuation' | 'opening' | 'variant'

export interface WriteSlotGeneration {
  runId: number
  kind: WriteSlotJobKind
  /** Requête du job d'ouverture `/dialogues/generate/jobs` (ouverture, ou variante d'une ouverture). */
  opening: boolean
  /** Réponse visée (`choiceKeyOf`) : son index se résout à l'application, pas à la demande. */
  choiceKey: string | null
  /** Variante : réplique dont on ajoute une option. */
  nodeId: string | null
  /** Réessayer : rang (à partir de 0) de l'option remplacée ; `null` = option ajoutée. */
  replaceIndex: number | null
  status: WriteSlotStatus
  dialogueId: string
  target: WriteSlotTarget
  /** Consigne envoyée (celle du défaut si l'auteur n'en a pas écrit). */
  instructions: string
  /** Modèle demandé (`api_identifier`), cité par la version au journal d'édition. */
  model?: string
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
  result: { response: JobResult; costUsd: number; durationMs: number; callId: string | null } | null
  /** « Garder ce qui est écrit » pendant l'écriture : la réplique se crée à l'arrêt. */
  keepOnStop: boolean
  /** Flux du job (jeton compris), gardé pour la reprise. */
  streamUrl: string | null
  /** Rouvert après un rechargement : une fin sans résultat s'oublie sans bruit. */
  resumed: boolean
}

/** Ce qu'il faut garder d'un job en cours pour rouvrir son flux après un rechargement. */
type PersistedJob = Pick<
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

/** Demande d'emplacement venue d'hors de la scène, servie quand la scène a chargé ce dialogue. */
export interface PendingSlotRequest {
  filename: string
  nodeId: string
  /** Absent : première cible ouverte de la réplique. */
  choiceIndex?: number | null
  outcome?: TestOutcomeHandle | null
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

/** Résultat d'un job : nœud du graphe, ou dialogue du job d'ouverture. */
type JobResult = GenerateNodeResponse | GenerateUnityDialogueResponse

/** Durée, coût réel et appel d'une génération finie. */
interface JobMeta {
  durationMs: number
  costUsd: number
  callId: string | null
  /** Intention déclarée à la génération (story 20.23), si le serveur en a demandé une. */
  intention?: string
}

/** Titre, réplique et réponses d'une réplique : ce qu'une option remplace dans le nœud. */
export interface ReplyContent {
  title: string
  line: string
  choices: Record<string, unknown>[]
}

/** Une option d'une réplique générée ; celle qui est affichée vit dans le nœud. */
export interface ReplyOption extends ReplyContent {
  /** Consigne de la génération, reprise par Variante et Réessayer. */
  instructions: string
  costUsd: number
  durationMs: number
  /** Appel LLM qui l'a écrite (suivi d'usage de l'option gardée). */
  callId: string | null
  /** Modèle qui l'a écrite (journal d'édition, 20.17). */
  model?: string
  /** Intention déclarée par le modèle avant d'écrire cette option (story 20.23). */
  intention?: string
  /** Texte reçu, pour la teinte « généré » ; `null` : texte qui n'a pas été généré ici. */
  received: Pick<GeneratedProvenance, 'line' | 'choices'> | null
  /** Texte de la réplique avant « Régénérer » (sa provenance n'a pas été posée par une variante). */
  seed?: true
}

/**
 * Variante, Réessayer, Régénérer. Consigne : celle donnée ici, sinon le champ « Consigne » ouvert,
 * sinon celle de l'option affichée ; vide = la consigne par défaut.
 */
export interface RedoOptions {
  expectedTokens?: number | null
  instructions?: string
}

/** D'où vient la réplique : ce que Variante redemande. */
export type ReplySource =
  | {
      kind: 'continuation'
      parentNodeId: string
      /** `null` : suite directe (`nextNode`). */
      choiceKey: string | null
      outcome: TestOutcomeHandle | null
      speaker: string
    }
  | { kind: 'opening'; speaker: string }

export interface ReplyOptions {
  dialogueId: string
  nodeId: string
  source: ReplySource
  options: ReplyOption[]
  /** Rang (à partir de 0) de l'option affichée, celle qui est dans le nœud. */
  shown: number
  /** ÉCHAP : options repliées, gardées. */
  folded: boolean
}

export { MAX_REPLY_OPTIONS }

export const TARGET_CHANGED_MESSAGE =
  'La réponse visée a changé : rien n’a été généré.'
/** Suite déjà demandée sous un autre rang (réponse déplacée pendant l'écriture) : pas de second appel. */
export const SLOT_BUSY_MESSAGE = 'Cette suite est déjà en cours de génération : rien n’est relancé.'
/** Consigne d'une première réplique quand l'auteur n'en écrit pas. */
export const OPENING_DEFAULT_INSTRUCTION = 'Écris la première réplique de la scène, celle qui l’ouvre.'

/** Résultat `ok` d'un lot, tel que le job le rend. */
export interface LotArrival {
  dialogueId: string
  parentNodeId: string
  /** Clé de la réponse au lancement (`choice_key` du serveur) : la réponse est retrouvée par elle, jamais par l'index. */
  choiceKey: string
  outcome: TestOutcomeHandle | null
  response: GenerateNodeResponse
  costUsd: number
  callId: string | null
  /** Modèle du lot (`model_id` du job) : la version « Générée » cite celui-là, pas le réglage courant. */
  model?: string | null
  /** Aucune réplique du lot n'est encore posée : la pose marque la version « Avant un lot », puis le dit. */
  onFirstPose?: () => void
}

/** `applied` : posé ; `exists` : nœud déjà là (déjà posé) ; `target` : plus rien à écrire là ; `closed` : autre dialogue. */
export type LotArrivalOutcome = 'applied' | 'exists' | 'target' | 'closed'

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
  /** Provenance « généré » de l'option affichée, par `dialogue|nœud`. */
  generated: Record<string, GeneratedProvenance>
  /** Options d'une réplique générée, par `dialogue|nœud`. */
  replies: Record<string, ReplyOptions>
  /** Résultats posés depuis le chargement : les coûts affichés se relisent à chaque arrivée. */
  arrivals: number
  pendingSlot: PendingSlotRequest | null

  setInstructions: (key: string, text: string) => void
  /** Ouvre le champ « Consigne » de la prochaine variante, prérempli par celle de l'option affichée. */
  openRedoInstructions: (nodeId: string) => void
  closeRedoInstructions: (nodeId: string) => void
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
  /** Scène vide, CTRL+↵ : première réplique écrite par le job d'ouverture, nourrie par la fiche. */
  generateOpening: (speaker: string, options?: { expectedTokens?: number | null }) => Promise<boolean>
  /** Affiche l'option `index` de la réplique (dialogue ouvert). */
  showOption: (nodeId: string, index: number) => void
  /** Ajoute une option (même emplacement) ; faux si refusé. */
  variant: (nodeId: string, options?: RedoOptions) => Promise<boolean>
  /** Remplace l'option affichée par une nouvelle génération. */
  retryOption: (nodeId: string, options?: RedoOptions) => Promise<boolean>
  /** Garde l'option affichée : réplique validée, autres options écartées, rang inscrit. */
  keepOption: (nodeId: string) => Promise<void>
  /** Retire l'option affichée ; la dernière retire la réplique. */
  rejectOption: (nodeId: string) => Promise<void>
  /**
   * Revue en série (20.12 lot C) : la réplique entière part, options comprises ; l'emplacement
   * redevient une suite à écrire. Vrai si le nœud n'est plus dans le graphe.
   */
  rejectReply: (nodeId: string) => Promise<boolean>
  fold: (nodeId: string) => void
  unfold: (nodeId: string) => void
  /** Régénérer une réplique existante : son texte devient l'option 1, une variante s'ajoute. */
  regenerate: (nodeId: string, options?: RedoOptions) => Promise<boolean>
  /** Oublie options et provenance d'une réplique écrite à la main (ouverture tapée). */
  forgetReply: (nodeId: string) => void
  /** Rouvre le flux des jobs gardés pour ce dialogue (rechargement, retour dans la scène). */
  resumeJobs: (dialogueId: string) => void
  /** Textes en attente du dialogue ouvert, replacés ou mis sans place après un changement de la scène. */
  settleWaiting: () => void
  requestPendingSlot: (request: PendingSlotRequest) => void
  /**
   * Résultat d'un lot (story 20.12) posé comme une arrivée d'emplacement : À VALIDER, une étape
   * d'undo, option et provenance « généré ». Rien n'est posé (ni effacé) si le dialogue n'est pas
   * ouvert, si le nœud existe déjà ou si la cible n'attend plus de suite.
   */
  applyLotArrival: (arrival: LotArrival) => Promise<LotArrivalOutcome>
  /** Retire et rend la demande différée si elle vise ce dialogue. */
  takePendingSlot: (filename: string) => PendingSlotRequest | null
  reset: () => void
}

export function writeSlotKey(dialogueId: string, target: Pick<WriteSlotTarget, 'parentNodeId' | 'choiceIndex' | 'outcome'>): string {
  return `${dialogueId}|${target.parentNodeId}|${target.choiceIndex ?? '-'}|${target.outcome ?? '-'}`
}

export function generatedKey(dialogueId: string, nodeId: string): string {
  return `${dialogueId}|${nodeId}`
}

/** Job de variante d'une réplique : un seul à la fois. */
export function variantKey(dialogueId: string, nodeId: string): string {
  return `${dialogueId}|${nodeId}|variant`
}

/** Emplacement de la première réplique d'une scène vide. */
export function openingSlotKey(dialogueId: string): string {
  return writeSlotKey(dialogueId, { parentNodeId: '', choiceIndex: null, outcome: null })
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

/** Titre, réplique et réponses du nœud, copiés (une option quittée garde ses retouches et liens). */
function nodeContentOf(nodeId: string): ReplyContent | null {
  const node = useGraphStore.getState().nodes.find((n) => n.id === nodeId)
  if (!node || node.type !== 'dialogueNode') return null
  const data = (node.data ?? {}) as { title?: unknown; line?: unknown; choices?: unknown }
  return {
    title: typeof data.title === 'string' ? data.title : '',
    line: typeof data.line === 'string' ? data.line : '',
    choices: Array.isArray(data.choices)
      ? (JSON.parse(JSON.stringify(data.choices)) as Record<string, unknown>[])
      : [],
  }
}

function receivedOf(content: ReplyContent): Pick<GeneratedProvenance, 'line' | 'choices'> {
  const choices: Record<string, string> = {}
  content.choices.forEach((choice, index) => {
    if (typeof choice.text === 'string') choices[choiceKeyOf(choice, index)] = choice.text
  })
  return { line: content.line, choices }
}

/** Intention d'une génération pour la version du journal ; rien si elle n'en a pas. */
function intentionField(intention: string | undefined): { intention?: string } {
  return intention ? { intention } : {}
}

/**
 * Intention que le serveur a rendue pour la réplique `nodeId` (`intentions` de `generate-node`,
 * story 20.23) ; jamais lue dans le nœud, où elle n'entre pas.
 */
export function intentionForNode(response: GenerateNodeResponse | null | undefined, nodeId: string | null | undefined): string | undefined {
  if (!nodeId) return undefined
  const text = response?.intentions?.[nodeId]
  return typeof text === 'string' && text.trim() ? text.trim() : undefined
}

/** Consigne écrite par l'auteur, citée par la version ; rien pour la consigne par défaut. */
function authorInstruction(instructions: string | undefined): { instruction?: string } {
  const text = instructions?.trim() ?? ''
  if (!text || text === GRAPH_DEFAULT_REPLY_INSTRUCTION || text === OPENING_DEFAULT_INSTRUCTION) return {}
  return { instruction: text }
}

/** La même, pour préremplir un champ : vide pour la consigne par défaut. */
const writtenInstruction = (instructions: string | undefined): string => authorInstruction(instructions).instruction ?? ''

/** Champ « Consigne » ouvert et non retouché : il suit l'option affichée ; une saisie de l'auteur reste. */
function followShownInstructions(
  instructions: Record<string, string>,
  reply: ReplyOptions,
  next: ReplyOption,
): Record<string, string> {
  const key = variantKey(reply.dialogueId, reply.nodeId)
  if (instructions[key] !== writtenInstruction(reply.options[reply.shown]?.instructions)) return instructions
  return { ...instructions, [key]: writtenInstruction(next.instructions) }
}

function provenanceForOption(option: ReplyOption): GeneratedProvenance | null {
  return option.received ? { ...option.received, durationMs: option.durationMs, costUsd: option.costUsd } : null
}

/**
 * Ce qu'une option remet dans le nœud : titre, réplique et réponses seulement ; une suite ou une
 * issue retirée depuis que l'option a été quittée ne se relie plus (suite → `END`, issue vidée).
 */
function restorableContent(option: ReplyContent): ReplyContent {
  const ids = new Set(useGraphStore.getState().nodes.map((node) => node.id))
  const gone = (value: unknown) => typeof value === 'string' && value !== 'END' && !ids.has(value)
  return {
    title: option.title,
    line: option.line,
    choices: option.choices.map((choice) => {
      const next: Record<string, unknown> = { ...choice }
      if (gone(next.targetNode)) next.targetNode = 'END'
      for (const { field } of TEST_RESULT_EDGE_CONFIG) if (gone(next[field])) delete next[field]
      return next
    }),
  }
}

/**
 * Contenu d'une option reçue pour la réplique `nodeId` : réponses neuves (`choiceId` stables du
 * nœud), aucune suite écrite, issues vides.
 */
function receivedContent(nodeId: string, raw: Record<string, unknown> | null | undefined): ReplyContent {
  const choices = Array.isArray(raw?.choices) ? (raw.choices as unknown[]) : []
  return {
    title: typeof raw?.title === 'string' ? raw.title : '',
    line: typeof raw?.line === 'string' ? raw.line : '',
    choices: choices
      .filter((choice): choice is Record<string, unknown> => Boolean(choice) && typeof choice === 'object')
      .map((choice, index) => {
        const next: Record<string, unknown> = { ...choice, choiceId: stableChoiceId(nodeId, index), targetNode: 'END' }
        for (const { field } of TEST_RESULT_EDGE_CONFIG) delete next[field]
        return next
      }),
  }
}

/** Premier nœud d'un dialogue du job d'ouverture (tableau nu ou document). */
function openingNodeOf(result: JobResult | undefined): Record<string, unknown> | null {
  const json = (result as GenerateUnityDialogueResponse | undefined)?.json_content
  if (typeof json !== 'string') return null
  const node = firstUnityNode(json) as Record<string, unknown> | null
  if (!node) return null
  const title = (result as GenerateUnityDialogueResponse).title
  return typeof node.title === 'string' || typeof title !== 'string' ? node : { ...node, title }
}

/** Nœud reçu d'un job, quelle que soit sa voie. */
function resultNodeOf(generation: Pick<WriteSlotGeneration, 'opening'>, result: JobResult | undefined): Record<string, unknown> | null {
  if (generation.opening) return openingNodeOf(result)
  const node = (result as GenerateNodeResponse | undefined)?.node
  return node && typeof node === 'object' ? (node as Record<string, unknown>) : null
}

/** Intention du nœud reçu d'un job du graphe (l'ouverture n'en a pas), en champ de `JobMeta`. */
function resultIntention(generation: Pick<WriteSlotGeneration, 'opening'>, result: JobResult | undefined): { intention?: string } {
  if (generation.opening) return {}
  const node = resultNodeOf(generation, result)
  const nodeId = typeof node?.id === 'string' ? node.id : null
  return intentionField(intentionForNode(result as GenerateNodeResponse | undefined, nodeId))
}

/** La cible d'une réponse est-elle encore à écrire ? Une carte absente compte comme vide. */
function isFreeTarget(target: unknown): boolean {
  if (typeof target !== 'string' || isOpenTarget(target)) return true
  return !useGraphStore.getState().nodes.some((node) => node.id === target)
}

/**
 * Index de la réponse visée, résolu dans le graphe actuel : `undefined` si elle a disparu, ou si
 * elle n'attend plus de suite (`expected` = id de la réplique qu'elle doit porter, pour une variante).
 */
export function resolveTargetIndex(
  parentNodeId: string,
  choiceKey: string | null,
  outcome: TestOutcomeHandle | null,
  expected: string | null = null,
): number | null | undefined {
  const parent = useGraphStore.getState().nodes.find((node) => node.id === parentNodeId)
  if (!parent) return undefined
  const data = (parent.data ?? {}) as { choices?: unknown; nextNode?: unknown }
  const choices = Array.isArray(data.choices) ? (data.choices as Record<string, unknown>[]) : []
  const holds = (value: unknown) => (expected === null ? isFreeTarget(value) : value === expected)
  if (choiceKey === null) {
    if (choices.length > 0) return undefined
    return holds(data.nextNode) ? null : undefined
  }
  let index = choices.findIndex((choice, i) => choiceKeyOf(choice, i) === choiceKey)
  if (index < 0) {
    // Réponse alors sans identifiant : une version restaurée la rend avec celui que
    // l'enregistrement lui a donné.
    const unnamed = /^__idx_(\d+)$/.exec(choiceKey)
    const savedKey = unnamed ? stableChoiceId(parentNodeId, Number(unnamed[1])) : null
    index = choices.findIndex((choice) => savedKey !== null && choice?.choiceId === savedKey)
  }
  if (index < 0) return undefined
  const choice = choices[index]
  if (outcome) {
    const field = TEST_RESULT_EDGE_CONFIG.find(({ handleId }) => handleId === outcome)?.field
    return field && choiceHasNonemptyTest(choice) && holds(choice[field]) ? index : undefined
  }
  if (choiceHasNonemptyTest(choice)) return undefined
  return holds(choice.targetNode) ? index : undefined
}

function choicesOf(nodeId: string): Record<string, unknown>[] | null {
  const node = useGraphStore.getState().nodes.find((n) => n.id === nodeId)
  if (!node || node.type !== 'dialogueNode') return null
  const choices = node.data?.choices
  return Array.isArray(choices) ? (choices as Record<string, unknown>[]) : []
}

/** « 4 ISSUES » : la réponse visée est testée et aucune issue n'est nommée. */
export function isGroupTarget(target: Pick<WriteSlotTarget, 'parentNodeId' | 'choiceIndex' | 'outcome'>): boolean {
  if (target.choiceIndex === null || target.outcome !== null) return false
  const choice = choicesOf(target.parentNodeId)?.[target.choiceIndex]
  return Boolean(choice) && choiceHasNonemptyTest(choice as Record<string, unknown>)
}

/** Issues encore à écrire d'une réponse testée, dans l'ordre des issues. */
export function freeOutcomesOf(parentNodeId: string, choiceIndex: number): TestOutcomeHandle[] {
  const choice = choicesOf(parentNodeId)?.[choiceIndex]
  if (!choice || !choiceHasNonemptyTest(choice)) return []
  return TEST_RESULT_EDGE_CONFIG.filter(({ field }) => isFreeTarget(choice[field])).map(({ handleId }) => handleId)
}

/**
 * Première cible ouverte d'une réplique : réponse sans suite, sinon issue vide (« 4 ISSUES » si
 * aucune n'est écrite), sinon « SUITE » d'une réplique sans réponse ; `null` : rien à écrire.
 */
export function firstOpenTarget(nodeId: string): WriteSlotTarget | null {
  const node = useGraphStore.getState().nodes.find((n) => n.id === nodeId)
  const choices = choicesOf(nodeId)
  if (!node || !choices) return null
  const speaker = typeof node.data?.speaker === 'string' ? node.data.speaker : ''
  const open = choices.findIndex(
    (choice) => !choiceHasNonemptyTest(choice) && !isIntendedEnd(choice) && isFreeTarget(choice.targetNode),
  )
  if (open >= 0) return { parentNodeId: nodeId, choiceIndex: open, outcome: null, speaker }
  for (const [index, choice] of choices.entries()) {
    if (!choiceHasNonemptyTest(choice)) continue
    const free = freeOutcomesOf(nodeId, index)
    if (free.length === 0) continue
    const outcome = free.length === TEST_RESULT_EDGE_CONFIG.length ? null : free[0]
    return { parentNodeId: nodeId, choiceIndex: index, outcome, speaker }
  }
  if (choices.length === 0 && isFreeTarget(node.data?.nextNode)) {
    return { parentNodeId: nodeId, choiceIndex: null, outcome: null, speaker }
  }
  return null
}

const JOBS_STORAGE_KEY = 'dialogueGenerator.writeSlotJobs.v1'

function readPersistedJobs(): Record<string, PersistedJob> {
  try {
    const raw = sessionStorage.getItem(JOBS_STORAGE_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : null
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, PersistedJob>) : {}
  } catch {
    return {}
  }
}

function writePersistedJobs(jobs: Record<string, PersistedJob>): void {
  try {
    if (Object.keys(jobs).length === 0) sessionStorage.removeItem(JOBS_STORAGE_KEY)
    else sessionStorage.setItem(JOBS_STORAGE_KEY, JSON.stringify(jobs))
  } catch {
    // Stockage refusé : pas de reprise, la génération en cours continue.
  }
}

/** Flux perdu, job peut-être fini et payé : il se rouvre au lieu de se relancer. */
const lostStream = (generation: WriteSlotGeneration) =>
  generation.status === 'error' && generation.error?.code === 'network' && Boolean(generation.jobId && generation.streamUrl)

function persistedJobOf(generation: WriteSlotGeneration): PersistedJob | null {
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
type PersistedResult = Omit<PersistedJob, 'streamUrl'> & {
  draft: GenerationDraft
  result: WriteSlotGeneration['result']
  /** Absent d'un résultat gardé avant ces champs : `ready`. */
  status?: WriteSlotGeneration['status']
  error?: WriteSlotGeneration['error']
  costEngagedUsd?: number
}

function readPersistedResults(): Record<string, PersistedResult> {
  try {
    const raw = localStorage.getItem(RESULTS_STORAGE_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : null
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, PersistedResult>) : {}
  } catch {
    return {}
  }
}

function writePersistedResults(results: Record<string, PersistedResult>): void {
  try {
    if (Object.keys(results).length === 0) localStorage.removeItem(RESULTS_STORAGE_KEY)
    else localStorage.setItem(RESULTS_STORAGE_KEY, JSON.stringify(results))
  } catch (error) {
    console.warn('Résultat reçu non gardé sur ce poste :', error)
  }
}

function persistedResultOf(generation: WriteSlotGeneration): PersistedResult | null {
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

const hasDraftText = (draft: GenerationDraft) =>
  Boolean(draft.line.trim()) || draft.choices.some((text) => text.trim())

/** Texte arrivé (entier ou interrompu) qui attend la décision de l'auteur dans son emplacement. */
const holdsText = (generation: WriteSlotGeneration) =>
  !ACTIVE_STATUSES.has(generation.status) && hasDraftText(generation.draft)

/** Une suite désignée par sa réponse, pas par sa position. */
export interface SlotIdentity {
  dialogueId: string
  parentNodeId: string
  choiceKey: string | null
  outcome: TestOutcomeHandle | null
}

/** Raison de refuser une génération isolée, si le lot en cours doit encore écrire cette suite. */
type LotSlotGuard = (slot: SlotIdentity) => string | null
let lotSlotGuard: LotSlotGuard = () => null

/** Posé par `sceneLotStore`, qui importe ce module : pas d'import circulaire. */
export function registerLotSlotGuard(guard: LotSlotGuard): void {
  lotSlotGuard = guard
}

function slotRef(parentNodeId: string, choiceKey: string, outcome: TestOutcomeHandle | null): SceneLotSlotRef {
  return {
    parent_node_id: parentNodeId,
    choice_key: choiceKey,
    outcome_rank: outcome === null ? null : TEST_RESULT_EDGE_CONFIG.findIndex(({ handleId }) => handleId === outcome),
  }
}

/** Suites du dialogue en génération, ou dont le texte reçu attend : un lot ne les refait pas. */
export function busySlotRefs(dialogueId: string): SceneLotSlotRef[] {
  const refs = Object.values(useWriteSlotStore.getState().generations)
    .filter(
      (generation) =>
        generation.kind === 'continuation' &&
        generation.dialogueId === dialogueId &&
        generation.choiceKey !== null &&
        (ACTIVE_STATUSES.has(generation.status) || holdsText(generation)),
    )
    .map(({ target, choiceKey }) => slotRef(target.parentNodeId, choiceKey as string, target.outcome))
  const known = new Set(refs.map((ref) => JSON.stringify(ref)))
  // « 4 ISSUES » dont le premier job se crée : les suivantes vont partir.
  for (const group of groupsInFlight.values()) {
    if (group.dialogueId !== dialogueId) continue
    for (const outcome of group.outcomes) {
      const ref = slotRef(group.parentNodeId, group.choiceKey, outcome)
      if (!known.has(JSON.stringify(ref))) refs.push(ref)
    }
  }
  return refs
}

/** Consigne qu'une réplique d'avant l'emplacement à écrire porte dans le document. */
function lastInstructionsOf(nodeId: string): string {
  const data = useGraphStore.getState().nodes.find((n) => n.id === nodeId)?.data
  return typeof data?.lastGenerationInstructions === 'string' ? data.lastGenerationInstructions : ''
}

/** D'où vient une réplique existante : la réponse, l'issue ou la suite qui y mène. */
export function sourceOfNode(nodeId: string): ReplySource | null {
  const { nodes } = useGraphStore.getState()
  const node = nodes.find((n) => n.id === nodeId)
  if (!node) return null
  const speaker = typeof node.data?.speaker === 'string' ? node.data.speaker : ''
  for (const parent of nodes) {
    if (parent.type !== 'dialogueNode' || parent.id === nodeId) continue
    const data = (parent.data ?? {}) as { choices?: unknown; nextNode?: unknown }
    const choices = Array.isArray(data.choices) ? (data.choices as Record<string, unknown>[]) : []
    if (choices.length === 0 && data.nextNode === nodeId) {
      return { kind: 'continuation', parentNodeId: parent.id, choiceKey: null, outcome: null, speaker }
    }
    for (const [index, choice] of choices.entries()) {
      const choiceKey = choiceKeyOf(choice, index)
      if (choice?.targetNode === nodeId) {
        return { kind: 'continuation', parentNodeId: parent.id, choiceKey, outcome: null, speaker }
      }
      const outcome = TEST_RESULT_EDGE_CONFIG.find(({ field }) => choice?.[field] === nodeId)
      if (outcome) {
        return { kind: 'continuation', parentNodeId: parent.id, choiceKey, outcome: outcome.handleId, speaker }
      }
    }
  }
  return nodeId === OPENING_NODE_ID ? { kind: 'opening', speaker } : null
}

/**
 * Requête de la première réplique d'une scène (job d'ouverture) : fiche de scène, Réglages, modèle de
 * session, et le dialogue ouvert pour rattacher l'appel au nœud créé.
 */
export async function buildOpeningRequest(instructions: string): Promise<GenerateUnityDialogueRequest> {
  const graph = useGraphStore.getState()
  graph.ensureSceneStored()
  const current = useGraphStore.getState()
  const generation = openSceneGeneration({ scene: current.scene, nodes: current.nodes }, OPENING_NODE_ID)
  const model = useLLMStore.getState().model
  const settings = currentGraphGenerationSettings(generation.maxContextTokens, model)
  const authorProfile = generation.authorProfileId
    ? await resolveSceneAuthorProfile(generation.authorProfileId)
    : undefined
  return {
    ...settings,
    user_instructions: composeSceneInstructions(generation.brief, instructions),
    context_selections: generation.contextSelections,
    npc_speaker_id: generation.npcSpeakerId,
    player_character_id: generation.playerCharacterId,
    narrative_tags: generation.narrativeTags,
    author_profile: authorProfile,
    max_context_tokens: settings.max_context_tokens ?? GRAPH_AUTO_CONTEXT_TOKENS,
    choices_mode: settings.choices_mode ?? 'free',
    llm_model_identifier: model,
    reasoning_summary: 'auto',
    dialogue_id: openDialogueId(current),
  } as GenerateUnityDialogueRequest
}

// --- Flux SSE ------------------------------------------------------------------------------

/** Délai laissé à `EventSource` pour se reconnecter avant de déclarer le flux perdu. */
export const WRITE_SLOT_RECONNECT_GRACE_MS = 10_000
export const CONNECTION_LOST_MESSAGE = 'Connexion au serveur perdue.'

/** Résultat reçu mais non posé : cible changée, réplique retirée, options déjà au plafond. */
type UnappliedOutcome = Exclude<UnplacedReason, 'request'>

interface Runner {
  runId: number
  close: () => void
}

const runners = new Map<string, Runner>()
let nextRunId = 1
/** « 4 ISSUES » : les jobs d'un même groupe, qui gardent ensemble une version de la scène (10.5). */
interface SlotGroup {
  kept: boolean
  saving: Promise<void> | null
}
const groupOf = new Map<number, SlotGroup>()
/** Emplacements de groupe dont le premier job est en cours de création. */
const groupsInFlight = new Map<
  string,
  { dialogueId: string; parentNodeId: string; choiceKey: string; outcomes: TestOutcomeHandle[] }
>()
/** « Réessayer » sur un flux perdu : si le serveur ne connaît plus le job, une nouvelle génération part. */
const relaunchIfUnknown = new Set<number>()
/** Emplacements dont le texte est en train d'être posé : leur cible change parce qu'on la remplit. */
const placing = new Set<string>()

/** Fenêtre où un second lancement (les 4 issues d'un groupe) ne répète pas l'avertissement. */
const BUDGET_WARNING_WINDOW_MS = 10_000
let lastBudgetWarningAt = Number.NEGATIVE_INFINITY

/**
 * Avertissement à 90 % du quota (gouvernance de coût, repris de la page Générer retirée en 20.11
 * lot D) : lu après le départ du job, il ne retarde ni ne bloque rien ; le plafond reste au 429.
 */
function warnIfBudgetNear(): void {
  const now = Date.now()
  if (now - lastBudgetWarningAt < BUDGET_WARNING_WINDOW_MS) return
  lastBudgetWarningAt = now
  void getBudget()
    .then((budget) => {
      if (budget.percentage < 90 || budget.percentage >= 100) return
      toastManager.show(
        `Budget atteint à ${formatPercent(budget.percentage)} — ${formatCost(budget.remaining, 'USD')} restants`,
        'warning',
        5000,
        undefined,
        { placement: 'scene' },
      )
    })
    .catch(() => {})
}

/** Tests : l'avertissement de budget repart de zéro. */
export function resetBudgetWarningForTests(): void {
  lastBudgetWarningAt = Number.NEGATIVE_INFINITY
}

function omitKey<T>(record: Record<string, T>, key: string): Record<string, T> {
  const next = { ...record }
  delete next[key]
  return next
}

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

  const patchReply = (gk: string, patch: Partial<ReplyOptions>): void => {
    set((state) => {
      const reply = state.replies[gk]
      return reply ? { replies: { ...state.replies, [gk]: { ...reply, ...patch } } } : state
    })
  }

  const dropInstructions = (key: string): void =>
    set((state) => (key in state.instructions ? { instructions: omitKey(state.instructions, key) } : state))

  const dropReply = (gk: string): void => {
    set((state) => {
      if (!(gk in state.replies)) return state
      const replies = { ...state.replies }
      delete replies[gk]
      return { replies }
    })
  }

  /**
   * Réplique créée par l'emplacement (suite ou ouverture) : sa première option, la teinte de son
   * texte reçu ; consigne effacée, emplacement du Graphe refermé.
   */
  const settleCreated = (
    key: string,
    generation: Pick<WriteSlotGeneration, 'kind' | 'opening' | 'dialogueId' | 'target' | 'instructions' | 'choiceKey' | 'model'>,
    nodeId: string | null,
    meta: JobMeta,
  ) => {
    const content = nodeId ? nodeContentOf(nodeId) : null
    const model = generation.model ?? useLLMStore.getState().model
    const { graphSlot } = get()
    // Ouvert dans le Graphe : la vue suit la carte posée à droite (l'ouverture : la première carte).
    if (nodeId && (generation.kind === 'opening' || (graphSlot && writeSlotKey(graphSlot.dialogueId, graphSlot.target) === key))) {
      useGraphViewStore.getState().focusNode(nodeId)
    }
    const { target } = generation
    const option: ReplyOption | null = content
      ? { ...content, instructions: generation.instructions, ...meta, model, received: receivedOf(content) }
      : null
    if (option && nodeId) {
      useEditJournalStore.getState().recordVersion(generation.dialogueId, nodeId, {
        by: 'llm',
        kind: 'generee',
        model,
        ...authorInstruction(generation.instructions),
        ...intentionField(meta.intention),
        optionRank: 1,
        optionCount: 1,
        text: option.line,
      })
    }
    set((state) => {
      const generations = { ...state.generations }
      delete generations[key]
      const instructions = { ...state.instructions }
      delete instructions[key]
      const graphSlotKey = state.graphSlot ? writeSlotKey(state.graphSlot.dialogueId, state.graphSlot.target) : null
      if (!option || !nodeId) {
        return { generations, instructions, graphSlot: graphSlotKey === key ? null : state.graphSlot }
      }
      const gk = generatedKey(generation.dialogueId, nodeId)
      const source: ReplySource = generation.opening
        ? { kind: 'opening', speaker: target.speaker }
        : {
            kind: 'continuation',
            parentNodeId: target.parentNodeId,
            choiceKey: generation.choiceKey,
            outcome: target.outcome,
            speaker: target.speaker,
          }
      return {
        generations,
        instructions,
        arrivals: state.arrivals + 1,
        graphSlot: graphSlotKey === key ? null : state.graphSlot,
        generated: { ...state.generated, [gk]: provenanceForOption(option) as GeneratedProvenance },
        replies: {
          ...state.replies,
          [gk]: { dialogueId: generation.dialogueId, nodeId, source, options: [option], shown: 0, folded: false },
        },
      }
    })
  }

  /**
   * Option reçue d'une variante, dialogue ouvert : ajoutée (ou à la place de celle que Réessayer
   * vise) puis affichée, l'option quittée gardant le nœud tel qu'il est.
   */
  const applyVariant = (
    key: string,
    generation: WriteSlotGeneration,
    content: ReplyContent,
    meta: JobMeta,
  ): 'applied' | 'gone' | 'target' | 'full' => {
    const nodeId = generation.nodeId as string
    const gk = generatedKey(generation.dialogueId, nodeId)
    const reply = get().replies[gk]
    if (!reply) return 'gone'
    const model = generation.model ?? useLLMStore.getState().model
    const option: ReplyOption = { ...content, instructions: generation.instructions, ...meta, model, received: receivedOf(content) }
    const graph = useGraphStore.getState()
    const current = nodeContentOf(nodeId)
    if (!current) return 'gone'
    const { source } = reply
    if (
      source.kind === 'continuation' &&
      resolveTargetIndex(source.parentNodeId, source.choiceKey, source.outcome, nodeId) === undefined
    ) {
      return 'target'
    }
    const options = reply.options.map((existing, index) => (index === reply.shown ? { ...existing, ...current } : existing))
    let shown: number
    if (generation.replaceIndex !== null && generation.replaceIndex < options.length) {
      options[generation.replaceIndex] = option
      shown = generation.replaceIndex
    } else if (options.length < MAX_REPLY_OPTIONS) {
      options.push(option)
      shown = options.length - 1
    } else {
      return 'full'
    }
    graph.showNodeContent(nodeId, restorableContent(option))
    useEditJournalStore.getState().recordVersion(
      generation.dialogueId,
      nodeId,
      {
        by: 'llm',
        kind: 'regeneree',
        model,
        ...authorInstruction(generation.instructions),
        ...intentionField(meta.intention),
        optionRank: shown + 1,
        optionCount: options.length,
        text: option.line,
      },
      { before: current.line },
    )
    set((state) => {
      const generations = { ...state.generations }
      delete generations[key]
      // La consigne posée referme le champ ; une autre, tapée depuis pour l'essai suivant, reste.
      const instructions = followShownInstructions(state.instructions, reply, option)
      const posed = writtenInstruction(instructions[key]) === writtenInstruction(option.instructions)
      return {
        generations,
        instructions: posed ? omitKey(instructions, key) : instructions,
        arrivals: state.arrivals + 1,
        replies: { ...state.replies, [gk]: { ...reply, options, shown, folded: false } },
        generated: { ...state.generated, [gk]: provenanceForOption(option) as GeneratedProvenance },
      }
    })
    return 'applied'
  }

  /**
   * Variante ou Réessayer finis scène fermée, au retour : une option de plus. La réplique affichée
   * ne change pas et aucune option n'est remplacée, l'auteur n'a pas vu ce texte arriver.
   */
  const proposeWaitingOption = (generation: WriteSlotGeneration): 'applied' | UnappliedOutcome => {
    const nodeId = generation.nodeId as string
    const result = generation.result
    if (!result || !nodeContentOf(nodeId) || !seedReply(generation.dialogueId, nodeId)) return 'gone'
    const gk = generatedKey(generation.dialogueId, nodeId)
    const reply = get().replies[gk]
    if (reply.options.length >= MAX_REPLY_OPTIONS) return 'full'
    const content = receivedContent(nodeId, resultNodeOf(generation, result.response))
    const option: ReplyOption = {
      ...content,
      instructions: generation.instructions,
      costUsd: result.costUsd,
      durationMs: result.durationMs,
      callId: result.callId,
      ...resultIntention(generation, result.response),
      model: generation.model ?? useLLMStore.getState().model,
      received: receivedOf(content),
    }
    patchReply(gk, { options: [...reply.options, option], folded: false })
    return 'applied'
  }

  /** Texte payé qu'on ne peut pas poser : gardé hors de la scène, l'emplacement redevient libre. */
  const unplace = (
    key: string,
    generation: WriteSlotGeneration,
    reason: UnplacedReason,
    draft: GenerationDraft,
    meta: { costUsd: number; callId: string | null },
  ): void => {
    if (hasDraftText(draft)) {
      useReceivedTextsStore.getState().keep({
        id: meta.callId ?? `${generation.dialogueId}|${generation.jobId ?? generation.startedAt}`,
        dialogueId: generation.dialogueId,
        reason,
        speaker: generation.target.speaker,
        title: draft.title,
        line: draft.line,
        choices: draft.choices.filter((text) => text.trim()),
        costUsd: meta.costUsd,
      })
    }
    set((state) => {
      const { graphSlot } = state
      const open = graphSlot && writeSlotKey(graphSlot.dialogueId, graphSlot.target) === key
      return {
        generations: omitKey(state.generations, key),
        arrivals: state.arrivals + 1,
        graphSlot: open ? null : graphSlot,
      }
    })
  }

  /**
   * Textes en attente du dialogue ouvert, face à la scène actuelle : une variante devient une
   * option, une suite suit sa réponse déplacée, un texte dont la cible a disparu va aux sans place.
   */
  const settleWaiting = (): void => {
    const dialogueId = currentDialogueId()
    if (!dialogueId || isGraphLeft(useGraphStore.getState())) return
    const waiting = Object.entries(get().generations)
      .filter(([key, generation]) => generation.dialogueId === dialogueId && holdsText(generation) && !lostStream(generation) && !placing.has(key))
    const moves: { key: string; movedKey: string; moved: WriteSlotGeneration }[] = []
    for (const [key, generation] of waiting) {
      const meta = { costUsd: generation.result?.costUsd ?? generation.costEngagedUsd, callId: generation.result?.callId ?? null }
      if (generation.kind === 'variant') {
        // Texte partiel : il reste à « Garder ce qui est écrit », tant que la réplique est là.
        if (generation.status !== 'ready') {
          if (!nodeContentOf(generation.nodeId as string)) unplace(key, generation, 'gone', generation.draft, meta)
          continue
        }
        const outcome = proposeWaitingOption(generation)
        if (outcome === 'applied') {
          dropGeneration(key)
          set((state) => ({ arrivals: state.arrivals + 1 }))
        } else unplace(key, generation, outcome, generation.draft, meta)
        continue
      }
      if (generation.kind === 'opening') {
        if (useGraphStore.getState().nodes.some((node) => node.id === OPENING_NODE_ID)) {
          unplace(key, generation, 'target', generation.draft, meta)
        }
        continue
      }
      const { target } = generation
      const index = resolveTargetIndex(target.parentNodeId, generation.choiceKey, target.outcome)
      if (index === undefined) {
        unplace(key, generation, 'target', generation.draft, meta)
        continue
      }
      if (index === target.choiceIndex) continue
      const moved = { ...target, choiceIndex: index }
      moves.push({ key, movedKey: writeSlotKey(dialogueId, moved), moved: { ...generation, target: moved } })
    }
    if (moves.length === 0) return
    // D'un bloc : deux textes qui échangent ou décalent leurs rangs ne se bloquent pas l'un l'autre.
    set((state) => {
      const generations = { ...state.generations }
      for (const { key } of moves) delete generations[key]
      for (const { key, movedKey, moved } of moves) {
        if (generations[movedKey]) generations[key] = state.generations[key]
        else generations[movedKey] = moved
      }
      return { generations }
    })
  }

  /**
   * Pose le résultat d'un job selon son genre. `closed` : dialogue fermé ou rechargé, le résultat
   * attend ; `target` / `gone` : cible changée, rien n'est posé.
   */
  const applyJobResult = async (
    key: string,
    generation: WriteSlotGeneration,
    response: JobResult,
    origin: DialogueOrigin | null,
    meta: JobMeta,
  ): Promise<{ outcome: 'applied' | 'closed' | UnappliedOutcome; nodeId: string | null }> => {
    const group = groupOf.get(generation.runId)
    if (
      group &&
      !group.kept &&
      !isGraphLeft(useGraphStore.getState()) &&
      isDialogueOpen({ documentId: generation.dialogueId, label: '' }, useGraphStore.getState()) &&
      resolveTargetIndex(generation.target.parentNodeId, generation.choiceKey, generation.target.outcome) !== undefined
    ) {
      // Les issues arrivées ensemble attendent le même enregistrement ; la première posée marque.
      group.saving ??= savePendingEdits().finally(() => {
        group.saving = null
      })
      await group.saving
    }
    const graph = useGraphStore.getState()
    if (isGraphLeft(graph)) return { outcome: 'closed', nodeId: null }
    const open = origin
      ? isOriginStillOpen(origin, graph)
      : isDialogueOpen({ documentId: generation.dialogueId, label: '' }, graph)
    if (generation.kind === 'variant') {
      const nodeId = generation.nodeId as string
      if (!isDialogueOpen({ documentId: generation.dialogueId, label: '' }, graph)) return { outcome: 'closed', nodeId: null }
      return { outcome: applyVariant(key, generation, receivedContent(nodeId, resultNodeOf(generation, response)), meta), nodeId }
    }
    if (!open) return { outcome: 'closed', nodeId: null }
    if (generation.kind === 'opening') {
      if (graph.nodes.some((node) => node.id === OPENING_NODE_ID)) return { outcome: 'target', nodeId: null }
      const raw = openingNodeOf(response)
      const content = receivedContent(OPENING_NODE_ID, raw)
      const speaker = typeof raw?.speaker === 'string' && raw.speaker.trim() ? raw.speaker : generation.target.speaker
      writeOpening(speaker, { ...content, status: 'pending' })
      settleCreated(key, generation, OPENING_NODE_ID, meta)
      return { outcome: 'applied', nodeId: OPENING_NODE_ID }
    }
    const { target } = generation
    const index = resolveTargetIndex(target.parentNodeId, generation.choiceKey, target.outcome)
    groupOf.delete(generation.runId)
    if (index === undefined) return { outcome: 'target', nodeId: null }
    if (group && !group.kept) {
      group.kept = true
      graph.markVersionOrigin('lot')
    }
    const applied = await useGraphStore.getState().applyGenerateNodeResponse(
      target.parentNodeId,
      response as GenerateNodeResponse,
      {
        // La consigne n'entre jamais dans le document (pas de `lastGenerationInstructions`).
        instructions: '',
        generate_all_choices: false,
        target_choice_index: index,
        ...(origin ? { _origin: origin } : {}),
      },
    )
    settleCreated(key, generation, applied.nodeId ?? null, meta)
    return { outcome: 'applied', nodeId: applied.nodeId ?? null }
  }

  const markError = (key: string, runId: number, message: string, code: string, draft?: GenerationDraft | null) => {
    const generation = generationOf(key, runId)
    if (!generation) return
    patchGeneration(key, runId, {
      status: 'error',
      error: { message, code, elapsedMs: Date.now() - generation.startedAt },
      ...(draft ? { draft } : {}),
    })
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
    else settleWaiting()
  }

  const fail = (key: string, runId: number, message: string, code: string, draft?: GenerationDraft | null) => {
    const generation = generationOf(key, runId)
    if (!generation || !ACTIVE_STATUSES.has(generation.status)) return
    closeRunner(key)
    markError(key, runId, message, code, draft)
    // La réponse a pu disparaître pendant l'écriture.
    settleWaiting()
  }

  /** Job rouvert après un rechargement, inconnu du serveur ou fini sans aucun texte : oublié sans bruit. */
  const forgetResumed = (key: string, runId: number, draft: GenerationDraft | null): boolean => {
    const generation = generationOf(key, runId)
    // Interrompu par l'auteur depuis : l'arrêt se montre comme tout autre.
    if (!generation?.resumed || generation.status === 'interrupting') return false
    if (hasDraftText(draft ?? generation.draft)) return false
    closeRunner(key)
    dropGeneration(key)
    return true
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
    /** Coût réel annoncé avant `complete` par le job d'ouverture (`metadata`). */
    let reportedCostUsd: number | null = null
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
      let data: GraphGenerationEvent | { type: 'metadata'; cost_usd?: number }
      try {
        data = JSON.parse(event.data) as GraphGenerationEvent | { type: 'metadata'; cost_usd?: number }
      } catch {
        return
      }
      if ('cost_engaged_usd' in data && typeof data.cost_engaged_usd === 'number') pending.cost = data.cost_engaged_usd
      if ('received_tokens' in data && typeof data.received_tokens === 'number') pending.received = data.received_tokens
      if (data.type === 'metadata') {
        if (typeof data.cost_usd === 'number') reportedCostUsd = data.cost_usd
        return
      }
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
        const result = data.result as JobResult
        const meta: JobMeta = {
          durationMs: Date.now() - generation.startedAt,
          costUsd: typeof data.cost_usd === 'number' ? data.cost_usd : reportedCostUsd ?? generation.costEngagedUsd,
          callId: typeof data.call_id === 'string' ? data.call_id : null,
          ...resultIntention(generation, result),
        }
        const resultDraft = readGenerationDraft(resultNodeOf(generation, result))
        const received = resultDraft ?? generation.draft
        const finalDraft = { ...received, choices: draftChoicesOf(resultNodeOf(generation, result)) ?? received.choices }
        void (async () => {
          let outcome: 'applied' | 'closed' | UnplacedReason
          try {
            const applied = await applyJobResult(key, generation, result, origin, meta)
            outcome = applied.outcome
          } catch (error) {
            console.error('Résultat de la génération non posé :', error)
            outcome = 'request'
          }
          if (outcome === 'applied') return
          if (outcome !== 'closed') {
            if (generationOf(key, runId)) unplace(key, generation, outcome, finalDraft, meta)
            return
          }
          // Dialogue fermé ou rechargé : le résultat attend dans l'emplacement.
          patchGeneration(key, runId, {
            status: 'ready',
            draft: finalDraft,
            result: { response: result, ...meta },
            costEngagedUsd: meta.costUsd,
          })
          // Même dialogue rouvert entre-temps : sa cible a pu disparaître.
          settleWaiting()
        })()
        return
      }
      if (data.type === 'cancelled') {
        if (forgetResumed(key, runId, readGenerationDraft(data.draft))) return
        onStopped(key, runId, readGenerationDraft(data.draft), data.cost_engaged_usd)
        return
      }
      if (data.type === 'error') {
        if (data.code === 'not_found' && relaunchIfUnknown.delete(runId)) {
          closeRunner(key)
          markError(key, runId, data.message ?? '', 'not_found')
          void get().retry(key)
          return
        }
        if (forgetResumed(key, runId, readGenerationDraft(data.draft))) return
        // Job d'ouverture : l'interruption arrive en erreur de code `cancelled`.
        if (data.code === 'cancelled') {
          onStopped(key, runId, readGenerationDraft(data.draft), data.cost_engaged_usd)
          return
        }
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
          if (runners.get(key)?.runId !== runId) return
          fail(key, runId, CONNECTION_LOST_MESSAGE, 'network')
        }, WRITE_SLOT_RECONNECT_GRACE_MS)
      }
    }
  }

  /** Rouvre le flux d'un job déjà payé (rechargement, ou « Réessayer » après une coupure). */
  const reopen = (key: string, job: Omit<PersistedJob, 'target'> & { target: WriteSlotTarget }, draft: GenerationDraft): number => {
    const generation: WriteSlotGeneration = {
      kind: job.kind,
      opening: job.opening,
      choiceKey: job.choiceKey,
      nodeId: job.nodeId,
      replaceIndex: job.replaceIndex,
      dialogueId: job.dialogueId,
      target: job.target,
      instructions: job.instructions,
      ...(job.model ? { model: job.model } : {}),
      jobId: job.jobId,
      expectedTokens: job.expectedTokens,
      startedAt: job.startedAt,
      streamUrl: job.streamUrl,
      runId: nextRunId++,
      status: 'streaming',
      draft,
      trace: '',
      costEngagedUsd: 0,
      receivedTokens: 0,
      error: null,
      result: null,
      keepOnStop: false,
      resumed: true,
    }
    set((state) => ({ generations: { ...state.generations, [key]: generation } }))
    follow(key, generation.runId, job.streamUrl, captureDialogueOrigin(useGraphStore.getState()))
    return generation.runId
  }

  /** Crée le job de la génération : job d'ouverture pour une ouverture, graphe sinon. */
  const createJob = async (
    generation: WriteSlotGeneration,
    getGraph: () => GraphState,
  ): Promise<{ job_id: string; stream_url: string } | null> => {
    if (generation.opening) {
      const request = await buildOpeningRequest(generation.instructions)
      return createGenerationJob(request)
    }
    const { target } = generation
    const choiceIndex =
      generation.kind === 'variant'
        ? resolveTargetIndex(target.parentNodeId, generation.choiceKey, target.outcome, generation.nodeId)
        : target.choiceIndex
    if (choiceIndex === undefined) return null
    const built = await buildGenerateNodeRequest(getGraph, target.parentNodeId, generation.instructions, {
      llm_model_identifier: useLLMStore.getState().model,
      target_choice_index: choiceIndex,
      ...(target.outcome ? { target_outcome: target.outcome } : {}),
      ...(generation.kind === 'variant' ? { reopen_node_id: generation.nodeId } : {}),
    })
    // Interrompu ou retiré pendant la préparation : aucun job, donc aucun appel.
    if (get().generations[keyOfGeneration(generation)]?.status !== 'starting') return null
    return createGenerateNodeJob(built.request)
  }

  const cancelJob = (generation: Pick<WriteSlotGeneration, 'opening'>, jobId: string) =>
    generation.opening ? cancelGenerationJob(jobId) : cancelGenerateNodeJob(jobId)

  const start = async (key: string, generation: WriteSlotGeneration, from: LaunchScene): Promise<void> => {
    const { origin, getGraph } = from
    const { runId } = generation
    try {
      const job = await createJob(generation, getGraph)
      if (!job) {
        if (generationOf(key, runId)?.status === 'starting') fail(key, runId, TARGET_CHANGED_MESSAGE, 'target')
        return
      }
      const current = generationOf(key, runId)
      if (!current || current.status !== 'starting') {
        // Interrompu ou retiré pendant la création : le job ne doit rien dépenser pour personne.
        void cancelJob(generation, job.job_id).catch(() => {})
        return
      }
      patchGeneration(key, runId, { status: 'streaming', jobId: job.job_id, streamUrl: job.stream_url })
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

  /** Scène d'où part une génération : celle qui est ouverte au geste de l'auteur, même s'il la quitte. */
  interface LaunchScene {
    origin: DialogueOrigin
    getGraph: () => GraphState
    group?: SlotGroup
  }

  const openLaunchScene = (): LaunchScene => ({
    origin: captureDialogueOrigin(useGraphStore.getState()),
    getGraph: useGraphStore.getState,
  })

  /** Pose une génération à la clé et la lance ; faux si la clé est occupée ou le budget atteint. */
  const launch = async (
    key: string,
    fields: Pick<WriteSlotGeneration, 'kind' | 'opening' | 'choiceKey' | 'nodeId' | 'replaceIndex' | 'dialogueId' | 'target' | 'instructions'>,
    expectedTokens: number | null,
    from: LaunchScene = openLaunchScene(),
  ): Promise<boolean> => {
    const launched = await launchOne(key, fields, expectedTokens, from)
    if (launched) warnIfBudgetNear()
    return launched
  }

  const launchOne = async (
    key: string,
    fields: Pick<WriteSlotGeneration, 'kind' | 'opening' | 'choiceKey' | 'nodeId' | 'replaceIndex' | 'dialogueId' | 'target' | 'instructions'>,
    expectedTokens: number | null,
    from: LaunchScene,
  ): Promise<boolean> => {
    if (get().reachedBudget) return false
    const existing = get().generations[key]
    if (existing && ACTIVE_STATUSES.has(existing.status)) return false
    closeRunner(key)
    const generation: WriteSlotGeneration = {
      ...fields,
      model: useLLMStore.getState().model,
      runId: nextRunId++,
      status: 'starting',
      jobId: null,
      draft: EMPTY_GENERATION_DRAFT,
      trace: '',
      costEngagedUsd: 0,
      receivedTokens: 0,
      expectedTokens,
      startedAt: Date.now(),
      error: null,
      result: null,
      keepOnStop: false,
      streamUrl: null,
      resumed: false,
    }
    if (from.group) groupOf.set(generation.runId, from.group)
    // Avant tout `await` : un second CTRL+↵ voit déjà l'emplacement occupé.
    set((state) => {
      const blocked = { ...state.blocked }
      delete blocked[key]
      return { generations: { ...state.generations, [key]: generation }, blocked }
    })
    await start(key, generation, from)
    return true
  }

  /** Variante (ajoutée) ou Réessayer (à la place de l'option affichée). */
  const startVariant = async (
    nodeId: string,
    replaceIndex: number | null,
    options: RedoOptions,
  ): Promise<boolean> => {
    const graph = useGraphStore.getState()
    const dialogueId = openDialogueId(graph)
    if (!dialogueId || !graph.nodes.some((node) => node.id === nodeId)) return false
    const gk = generatedKey(dialogueId, nodeId)
    const vk = variantKey(dialogueId, nodeId)
    const reply = get().replies[gk]
    if (!reply) return false
    if (replaceIndex === null && reply.options.length >= MAX_REPLY_OPTIONS) return false
    const { source } = reply
    const shown = reply.options[reply.shown]
    const written = (options.instructions ?? get().instructions[vk] ?? shown?.instructions ?? '').trim()
    if (reply.folded) patchReply(gk, { folded: false })
    return launch(
      vk,
      {
        kind: 'variant',
        opening: source.kind === 'opening',
        choiceKey: source.kind === 'continuation' ? source.choiceKey : null,
        nodeId,
        replaceIndex,
        dialogueId,
        target:
          source.kind === 'continuation'
            ? { parentNodeId: source.parentNodeId, choiceIndex: null, outcome: source.outcome, speaker: source.speaker }
            : { parentNodeId: '', choiceIndex: null, outcome: null, speaker: source.speaker },
        instructions: written || (source.kind === 'opening' ? OPENING_DEFAULT_INSTRUCTION : GRAPH_DEFAULT_REPLY_INSTRUCTION),
      },
      options.expectedTokens ?? null,
    )
  }

  /** Option affichée remplacée par `index` dans le nœud ; l'option quittée garde le nœud tel qu'il est. */
  const showIndex = (gk: string, reply: ReplyOptions, options: ReplyOption[], index: number) => {
    const option = options[index]
    useGraphStore.getState().showNodeContent(reply.nodeId, restorableContent(option))
    if (!option.seed) {
      useEditJournalStore.getState().followShownOption(reply.dialogueId, reply.nodeId, {
        rank: index + 1,
        count: options.length,
        text: option.line,
        kind: index === 0 ? 'generee' : 'regeneree',
        ...(option.model ? { model: option.model } : {}),
        ...authorInstruction(option.instructions),
        ...intentionField(option.intention),
      })
    }
    set((state) => {
      const generated = { ...state.generated }
      const provenance = provenanceForOption(option)
      if (provenance) generated[gk] = provenance
      else delete generated[gk]
      return {
        generated,
        replies: { ...state.replies, [gk]: { ...reply, options, shown: index } },
        instructions: followShownInstructions(state.instructions, reply, option),
      }
    })
  }

  /** Réplique ouverte et ses options, recopiées avec le nœud dans l'option affichée. */
  const openReply = (nodeId: string): { gk: string; reply: ReplyOptions; options: ReplyOption[] } | null => {
    const dialogueId = currentDialogueId()
    if (!dialogueId) return null
    const gk = generatedKey(dialogueId, nodeId)
    const reply = get().replies[gk]
    const current = nodeContentOf(nodeId)
    if (!reply || !current) return null
    const options = reply.options.map((option, index) => (index === reply.shown ? { ...option, ...current } : option))
    return { gk, reply, options }
  }

  const blockSlot = (key: string, reason: string) =>
    set((state) => ({ blocked: { ...state.blocked, [key]: reason } }))

  /**
   * Pourquoi cette suite ne peut pas partir seule : le lot va l'écrire, ou elle est déjà en
   * génération (ou reçue) sous un autre rang. `key` : l'emplacement demandé, que `launch` juge.
   */
  const refusalOf = (key: string | null, slot: SlotIdentity): string | null => {
    const lot = lotSlotGuard(slot)
    if (lot) return lot
    const busy = Object.entries(get().generations).some(
      ([other, generation]) =>
        other !== key &&
        generation.kind === 'continuation' &&
        generation.dialogueId === slot.dialogueId &&
        generation.target.parentNodeId === slot.parentNodeId &&
        generation.choiceKey === slot.choiceKey &&
        generation.target.outcome === slot.outcome &&
        (ACTIVE_STATUSES.has(generation.status) || generation.status === 'ready' || holdsText(generation)),
    )
    return busy ? SLOT_BUSY_MESSAGE : null
  }

  /**
   * « 4 ISSUES » : un job par issue vide, consigne commune. Le premier part seul : un refus du
   * budget (429) arrête tout avant qu'un second ne parte ; les autres suivent en parallèle.
   */
  const launchGroup = async (target: WriteSlotTarget, expectedTokens: number | null): Promise<boolean> => {
    const graph = useGraphStore.getState()
    const dialogueId = openDialogueId(graph)
    if (!dialogueId || target.choiceIndex === null || get().reachedBudget) return false
    const groupKey = writeSlotKey(dialogueId, target)
    if (groupsInFlight.has(groupKey)) return false
    const choice = choicesOf(target.parentNodeId)?.[target.choiceIndex]
    if (!choice) return false
    const choiceKey = choiceKeyOf(choice, target.choiceIndex)
    let refusal: string | null = null
    const outcomes = freeOutcomesOf(target.parentNodeId, target.choiceIndex).filter((outcome) => {
      const reason = refusalOf(null, { dialogueId, parentNodeId: target.parentNodeId, choiceKey, outcome })
      refusal ??= reason
      return reason === null
    })
    if (outcomes.length === 0) {
      if (refusal) blockSlot(groupKey, refusal)
      return false
    }
    // Une copie : les issues suivantes partent de cette scène, même si l'auteur en ouvre une autre.
    graph.ensureSceneStored()
    const scene = { ...useGraphStore.getState(), ensureSceneStored: () => {} }
    const from: LaunchScene = {
      origin: captureDialogueOrigin(scene),
      getGraph: () => scene,
      ...(outcomes.length > 1 ? { group: { kept: false, saving: null } } : {}),
    }
    const written = (get().instructions[groupKey] ?? '').trim()
    const perJob = expectedTokens === null ? null : Math.round(expectedTokens / outcomes.length)
    const fieldsFor = (outcome: TestOutcomeHandle) => ({
      kind: 'continuation' as const,
      opening: false,
      choiceKey,
      nodeId: null,
      replaceIndex: null,
      dialogueId,
      target: { ...target, outcome },
      instructions: written || GRAPH_DEFAULT_REPLY_INSTRUCTION,
    })
    groupsInFlight.set(groupKey, { dialogueId, parentNodeId: target.parentNodeId, choiceKey, outcomes })
    set((state) => {
      const blocked = { ...state.blocked }
      delete blocked[groupKey]
      return { blocked }
    })
    try {
      const [first, ...rest] = outcomes
      const firstKey = writeSlotKey(dialogueId, { ...target, outcome: first })
      await launch(firstKey, fieldsFor(first), perJob, from)
      const firstGeneration = get().generations[firstKey]
      if (firstGeneration?.status === 'error') {
        // Création du job refusée (réseau, 4xx) : les autres échoueraient de même.
        const reason = firstGeneration.error?.message ?? 'La génération a échoué.'
        dropGeneration(firstKey)
        set((state) => ({ blocked: { ...state.blocked, [groupKey]: reason } }))
        return false
      }
      if (!firstGeneration) {
        // Refusé avant tout job (budget) : la raison se dit dans l'emplacement du groupe.
        const reason = get().blocked[firstKey]
        if (reason) {
          set((state) => {
            const blocked = { ...state.blocked, [groupKey]: reason }
            delete blocked[firstKey]
            return { blocked }
          })
        }
        return false
      }
      set((state) => {
        const instructions = { ...state.instructions }
        delete instructions[groupKey]
        const open = state.graphSlot && writeSlotKey(state.graphSlot.dialogueId, state.graphSlot.target) === groupKey
        return { instructions, graphSlot: open ? null : state.graphSlot }
      })
      await Promise.all(rest.map((outcome) => launch(writeSlotKey(dialogueId, { ...target, outcome }), fieldsFor(outcome), perJob, from)))
      return true
    } finally {
      groupsInFlight.delete(groupKey)
    }
  }

  /** Réplique de nouveau dans ses options (variante rouverte après un rechargement). */
  const seedReply = (dialogueId: string, nodeId: string): boolean => {
    const gk = generatedKey(dialogueId, nodeId)
    if (get().replies[gk]) return true
    const source = sourceOfNode(nodeId)
    const content = nodeContentOf(nodeId)
    if (!source || !content) return false
    const provenance = get().generated[gk]
    const instructions = lastInstructionsOf(nodeId)
    set((state) => ({
      replies: {
        ...state.replies,
        [gk]: {
          dialogueId,
          nodeId,
          source,
          options: [
            {
              ...content,
              instructions,
              costUsd: provenance?.costUsd ?? 0,
              durationMs: provenance?.durationMs ?? 0,
              callId: null,
              received: provenance ? { line: provenance.line, choices: provenance.choices } : null,
              seed: true,
            },
          ],
          shown: 0,
          folded: false,
        },
      },
    }))
    return true
  }

  let budgetRequest: Promise<void> | null = null

  return {
    instructions: {},
    generations: {},
    blocked: {},
    reachedBudget: null,
    graphSlot: null,
    generated: {},
    replies: {},
    arrivals: 0,
    pendingSlot: null,

    setInstructions: (key, text) =>
      set((state) => {
        const blocked = { ...state.blocked }
        delete blocked[key]
        return { instructions: { ...state.instructions, [key]: text }, blocked }
      }),

    openRedoInstructions: (nodeId) => {
      const dialogueId = currentDialogueId()
      if (!dialogueId) return
      const reply = get().replies[generatedKey(dialogueId, nodeId)]
      const kept = reply ? reply.options[reply.shown]?.instructions : lastInstructionsOf(nodeId)
      get().setInstructions(variantKey(dialogueId, nodeId), writtenInstruction(kept))
    },

    closeRedoInstructions: (nodeId) => {
      const dialogueId = currentDialogueId()
      if (dialogueId) dropInstructions(variantKey(dialogueId, nodeId))
    },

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
      if (isGroupTarget(target)) return launchGroup(target, options.expectedTokens ?? null)
      const graph = useGraphStore.getState()
      const dialogueId = openDialogueId(graph)
      if (!dialogueId) return false
      const key = writeSlotKey(dialogueId, target)
      const parent = graph.nodes.find((node) => node.id === target.parentNodeId)
      const choices = (parent?.data?.choices ?? []) as unknown[]
      const written = (get().instructions[key] ?? '').trim()
      const choiceKey = target.choiceIndex === null ? null : choiceKeyOf(choices[target.choiceIndex], target.choiceIndex)
      const refusal = refusalOf(key, { dialogueId, parentNodeId: target.parentNodeId, choiceKey, outcome: target.outcome })
      if (refusal) {
        blockSlot(key, refusal)
        return false
      }
      return launch(
        key,
        {
          kind: 'continuation',
          opening: false,
          choiceKey,
          nodeId: null,
          replaceIndex: null,
          dialogueId,
          target,
          instructions: written || GRAPH_DEFAULT_REPLY_INSTRUCTION,
        },
        options.expectedTokens ?? null,
      )
    },

    generateOpening: async (speaker, options = {}) => {
      const graph = useGraphStore.getState()
      const dialogueId = openDialogueId(graph)
      if (!dialogueId || graph.nodes.some((node) => node.id === OPENING_NODE_ID)) return false
      const key = openingSlotKey(dialogueId)
      const written = (get().instructions[key] ?? '').trim()
      return launch(
        key,
        {
          kind: 'opening',
          opening: true,
          choiceKey: null,
          nodeId: null,
          replaceIndex: null,
          dialogueId,
          target: { parentNodeId: '', choiceIndex: null, outcome: null, speaker },
          instructions: written || OPENING_DEFAULT_INSTRUCTION,
        },
        options.expectedTokens ?? null,
      )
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
        const response = (await cancelJob(generation, generation.jobId)) as Partial<CancelGenerateNodeJobResponse>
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
      const waitingMeta = {
        costUsd: generation.result?.costUsd ?? generation.costEngagedUsd,
        callId: generation.result?.callId ?? null,
      }
      if (generation.status === 'ready' && generation.result) {
        const { response, durationMs, costUsd, callId } = generation.result
        let applied: { outcome: 'applied' | 'closed' | UnplacedReason; nodeId: string | null }
        placing.add(key)
        try {
          applied = await applyJobResult(key, generation, response, null, {
            durationMs,
            costUsd,
            callId,
            ...resultIntention(generation, response),
          })
        } catch (error) {
          console.error('Résultat de la génération non posé :', error)
          applied = { outcome: 'request', nodeId: null }
        } finally {
          placing.delete(key)
        }
        if (applied.outcome !== 'applied' && applied.outcome !== 'closed') {
          unplace(key, generation, applied.outcome, generation.draft, waitingMeta)
          return null
        }
        return applied.outcome === 'applied' ? applied.nodeId : null
      }
      const { draft } = generation
      const choices = draft.choices.filter((text) => text.trim())
      if (!draft.line.trim() && choices.length === 0) return null
      const meta: JobMeta = {
        durationMs: Date.now() - generation.startedAt,
        costUsd: generation.costEngagedUsd,
        callId: null,
      }
      const draftNode = { title: draft.title, line: draft.line, choices: choices.map((text) => ({ text })) }
      if (generation.kind === 'variant') {
        const outcome = applyVariant(key, generation, receivedContent(generation.nodeId as string, draftNode), meta)
        if (outcome !== 'applied') {
          unplace(key, generation, outcome, draft, waitingMeta)
          return null
        }
        return generation.nodeId
      }
      if (generation.kind === 'opening') {
        if (graph.nodes.some((node) => node.id === OPENING_NODE_ID)) {
          unplace(key, generation, 'target', draft, waitingMeta)
          return null
        }
        placing.add(key)
        try {
          writeOpening(generation.target.speaker, { ...receivedContent(OPENING_NODE_ID, draftNode), status: 'pending' })
        } finally {
          placing.delete(key)
        }
        settleCreated(key, generation, OPENING_NODE_ID, meta)
        return OPENING_NODE_ID
      }
      const index = resolveTargetIndex(generation.target.parentNodeId, generation.choiceKey, generation.target.outcome)
      if (index === undefined) {
        unplace(key, generation, 'target', draft, waitingMeta)
        return null
      }
      const target = { ...generation.target, choiceIndex: index }
      let id: string | null
      placing.add(key)
      try {
        id = writeContinuation(toWriteTarget(target), {
          position: slotChildPosition(target),
          data: (nodeId) => ({ ...receivedContent(nodeId, draftNode), status: 'pending' }),
        })
      } finally {
        placing.delete(key)
      }
      if (!id) return null
      settleCreated(key, generation, id, meta)
      return id
    },

    discard: (key) => {
      const generation = get().generations[key]
      if (!generation) return
      closeRunner(key)
      if (ACTIVE_STATUSES.has(generation.status) && generation.jobId) {
        void cancelJob(generation, generation.jobId).catch(() => {})
      }
      dropGeneration(key)
    },

    retry: async (key) => {
      const generation = get().generations[key]
      if (!generation || ACTIVE_STATUSES.has(generation.status)) return false
      const lost = lostStream(generation) ? persistedJobOf(generation) : null
      if (lost && openDialogueId(useGraphStore.getState()) === generation.dialogueId) {
        relaunchIfUnknown.add(reopen(key, lost, generation.draft))
        return true
      }
      const options = { expectedTokens: generation.expectedTokens }
      if (generation.kind === 'variant') {
        // La consigne de la variante en échec, corrigée s'il y a lieu, jamais celle de l'option affichée.
        const instructions = get().instructions[key] ?? generation.instructions
        return startVariant(generation.nodeId as string, generation.replaceIndex, { ...options, instructions })
      }
      if (generation.kind === 'opening') return get().generateOpening(generation.target.speaker, options)
      return get().generate(generation.target, options)
    },

    showOption: (nodeId, index) => {
      const opened = openReply(nodeId)
      if (!opened) return
      const { gk, reply, options } = opened
      if (index === reply.shown || index < 0 || index >= options.length) return
      showIndex(gk, reply, options, index)
    },

    variant: (nodeId, options = {}) => startVariant(nodeId, null, options),

    retryOption: (nodeId, options = {}) => {
      const dialogueId = currentDialogueId()
      const reply = dialogueId ? get().replies[generatedKey(dialogueId, nodeId)] : undefined
      return reply ? startVariant(nodeId, reply.shown, options) : Promise.resolve(false)
    },

    keepOption: async (nodeId) => {
      const dialogueId = currentDialogueId()
      const gk = dialogueId ? generatedKey(dialogueId, nodeId) : null
      const reply = gk ? get().replies[gk] : undefined
      const kept = reply?.options[reply.shown]
      try {
        await useGraphStore.getState().acceptNode(nodeId)
      } catch (error) {
        // Validation refusée : les options restent, l'auteur peut réessayer.
        console.error('Réplique non validée :', error)
        return
      }
      if (!dialogueId || !gk) return
      get().discard(variantKey(dialogueId, nodeId))
      dropInstructions(variantKey(dialogueId, nodeId))
      dropReply(gk)
      if (!reply || !kept?.callId) return
      try {
        await postOptionKept(kept.callId, {
          dialogue_id: dialogueId,
          node_id: nodeId,
          option_rank: reply.shown + 1,
          option_count: reply.options.length,
        })
      } catch (error) {
        // Le suivi d'usage ne doit jamais gêner l'auteur : la réplique est validée.
        console.warn('Option gardée non inscrite au suivi d’usage :', error)
      }
    },

    rejectOption: async (nodeId) => {
      const opened = openReply(nodeId)
      const dialogueId = currentDialogueId()
      if (opened && opened.options.length > 1) {
        const { gk, reply } = opened
        const removed = reply.shown
        const options = opened.options.filter((_, index) => index !== removed)
        showIndex(gk, reply, options, Math.min(removed, options.length - 1))
        // Réessayer en cours : sa cible suit le retrait (retirée → ajout, après → un rang plus tôt).
        const vk = variantKey(reply.dialogueId, nodeId)
        set((state) => {
          const generation = state.generations[vk]
          if (!generation || generation.replaceIndex === null || generation.replaceIndex < removed) return state
          const replaceIndex = generation.replaceIndex === removed ? null : generation.replaceIndex - 1
          return { generations: { ...state.generations, [vk]: { ...generation, replaceIndex } } }
        })
        return
      }
      const node = useGraphStore.getState().nodes.find((n) => n.id === nodeId)
      const pending = node?.data?.status === 'pending'
      if (dialogueId) {
        const gk = generatedKey(dialogueId, nodeId)
        const shown = opened?.options[opened.reply.shown]
        get().discard(variantKey(dialogueId, nodeId))
        get().closeRedoInstructions(nodeId)
        dropReply(gk)
        // Réplique déjà validée : elle reste ; seule la teinte posée par une variante s'en va.
        if (pending || !shown?.seed) {
          set((state) => {
            if (!(gk in state.generated)) return state
            const generated = { ...state.generated }
            delete generated[gk]
            return { generated }
          })
        }
      }
      if (!pending) return
      try {
        await useGraphStore.getState().rejectNode(nodeId)
      } catch (error) {
        console.error('Réplique non retirée :', error)
      }
    },

    rejectReply: async (nodeId) => {
      const dialogueId = currentDialogueId()
      try {
        await useGraphStore.getState().rejectNode(nodeId)
      } catch (error) {
        console.error('Réplique non retirée :', error)
      }
      // Refus du serveur : rien n'est retiré, options et variante restent.
      if (useGraphStore.getState().nodes.some((n) => n.id === nodeId)) return false
      if (dialogueId) {
        get().discard(variantKey(dialogueId, nodeId))
        get().forgetReply(nodeId)
      }
      return true
    },

    fold: (nodeId) => {
      const dialogueId = currentDialogueId()
      if (dialogueId) patchReply(generatedKey(dialogueId, nodeId), { folded: true })
    },

    unfold: (nodeId) => {
      const dialogueId = currentDialogueId()
      if (dialogueId) patchReply(generatedKey(dialogueId, nodeId), { folded: false })
    },

    regenerate: async (nodeId, options = {}) => {
      const dialogueId = currentDialogueId()
      if (!dialogueId) return false
      const gk = generatedKey(dialogueId, nodeId)
      const created = !get().replies[gk]
      if (!seedReply(dialogueId, nodeId)) return false
      const started = await startVariant(nodeId, null, options)
      if (!started && created) dropReply(gk)
      return started
    },

    forgetReply: (nodeId) => {
      const dialogueId = currentDialogueId()
      if (!dialogueId) return
      const gk = generatedKey(dialogueId, nodeId)
      get().closeRedoInstructions(nodeId)
      dropReply(gk)
      set((state) => {
        if (!(gk in state.generated)) return state
        const generated = { ...state.generated }
        delete generated[gk]
        return { generated }
      })
    },

    resumeJobs: (dialogueId) => {
      if (openDialogueId(useGraphStore.getState()) !== dialogueId) return
      const streams = new Map(Object.values(readPersistedJobs()).map((job) => [job.jobId, job.streamUrl]))
      const restored: Record<string, WriteSlotGeneration> = {}
      for (const [key, stored] of Object.entries(readPersistedResults())) {
        if (stored.dialogueId !== dialogueId || get().generations[key]) continue
        restored[key] = {
          ...stored,
          runId: nextRunId++,
          status: stored.status ?? 'ready',
          trace: '',
          costEngagedUsd: stored.costEngagedUsd ?? stored.result?.costUsd ?? 0,
          receivedTokens: 0,
          error: stored.error ?? null,
          keepOnStop: false,
          streamUrl: streams.get(stored.jobId) ?? null,
          resumed: false,
        }
      }
      if (Object.keys(restored).length > 0) set((state) => ({ generations: { ...state.generations, ...restored } }))
      settleWaiting()
      const heldBy = (jobId: string | null) => Object.entries(get().generations).find(([, held]) => held.jobId === jobId)
      const jobs = Object.entries(readPersistedJobs()).flatMap(([storedKey, job]) => {
        if (job.dialogueId !== dialogueId) return []
        const held = heldBy(job.jobId)
        return held && !lostStream(held[1]) ? [] : [{ storedKey, job, held }]
      })
      // Retirés avant toute reprise : un job déplacé sur la clé d'un autre ne doit pas l'effacer.
      writePersistedJobs(jobs.reduce((kept, { storedKey }) => omitKey(kept, storedKey), readPersistedJobs()))
      for (const { held } of jobs) if (held) dropGeneration(held[0])
      for (const { storedKey, job, held } of jobs) {
        let key = storedKey
        let target = job.target
        if (job.kind === 'continuation') {
          // Réponse déplacée depuis : l'emplacement s'affiche à son rang actuel.
          const index = resolveTargetIndex(target.parentNodeId, job.choiceKey, target.outcome)
          if (index !== undefined) target = { ...target, choiceIndex: index }
          key = writeSlotKey(dialogueId, target)
        }
        // Réponse disparue et rang repris par une autre : suivi à part, son texte ira aux sans place.
        if (get().generations[key]) key = `${key}|${job.jobId}`
        if (job.kind === 'variant' && job.nodeId) seedReply(dialogueId, job.nodeId)
        reopen(key, { ...job, target }, held?.[1].draft ?? EMPTY_GENERATION_DRAFT)
      }
    },

    applyLotArrival: async (arrival) => {
      const node = arrival.response.node as { id?: unknown; speaker?: unknown } | undefined
      const nodeId = typeof node?.id === 'string' ? node.id : null
      const choiceKey = arrival.choiceKey
      const place = (): number | 'closed' | 'target' | 'exists' => {
        const state = useGraphStore.getState()
        if (isGraphLeft(state) || !isDialogueOpen({ documentId: arrival.dialogueId, label: '' }, state)) return 'closed'
        if (!nodeId) return 'target'
        if (state.nodes.some((n) => n.id === nodeId)) return 'exists'
        return resolveTargetIndex(arrival.parentNodeId, choiceKey, arrival.outcome) ?? 'target'
      }
      let index = place()
      if (typeof index === 'number' && arrival.onFirstPose) {
        await savePendingEdits()
        // La scène a pu changer pendant l'enregistrement.
        index = place()
      }
      if (typeof index !== 'number' || !nodeId) return index === 'closed' || index === 'exists' ? index : 'target'
      const graph = useGraphStore.getState()
      const origin = captureDialogueOrigin(graph)
      if (arrival.onFirstPose) {
        graph.markVersionOrigin('lot')
        arrival.onFirstPose()
      }
      const applied = await graph.applyGenerateNodeResponse(arrival.parentNodeId, arrival.response, {
        instructions: '',
        generate_all_choices: false,
        target_choice_index: index,
        _origin: origin,
      })
      const target: WriteSlotTarget = {
        parentNodeId: arrival.parentNodeId,
        choiceIndex: index,
        outcome: arrival.outcome,
        speaker: typeof node?.speaker === 'string' ? node.speaker : '',
      }
      settleCreated(
        writeSlotKey(arrival.dialogueId, target),
        {
          kind: 'continuation',
          opening: false,
          dialogueId: arrival.dialogueId,
          target,
          instructions: '',
          choiceKey,
          ...(arrival.model ? { model: arrival.model } : {}),
        },
        applied.nodeId ?? null,
        {
          durationMs: 0,
          costUsd: arrival.costUsd,
          callId: arrival.callId,
          ...intentionField(intentionForNode(arrival.response, nodeId)),
        },
      )
      return 'applied'
    },

    settleWaiting,

    requestPendingSlot: (request) => set({ pendingSlot: request }),

    takePendingSlot: (filename) => {
      const pending = get().pendingSlot
      if (!pending || normalizeDialogueFilenameKey(pending.filename) !== normalizeDialogueFilenameKey(filename)) return null
      set({ pendingSlot: null })
      return pending
    },

    reset: () => {
      for (const key of [...runners.keys()]) closeRunner(key)
      set({
        instructions: {},
        generations: {},
        blocked: {},
        reachedBudget: null,
        graphSlot: null,
        generated: {},
        replies: {},
        arrivals: 0,
        pendingSlot: null,
      })
    },
  }
})

// Jobs en cours gardés pour la session : écrits quand un job suit son flux, retirés dès qu'il
// s'arrête. Seules les clés qui changent sont touchées : un état vide au chargement n'efface rien.
useWriteSlotStore.subscribe((state, previous) => {
  if (state.generations === previous.generations) return
  const keys = new Set([...Object.keys(state.generations), ...Object.keys(previous.generations)])
  let jobs: Record<string, PersistedJob> | null = null
  for (const key of keys) {
    const before = previous.generations[key] ? persistedJobOf(previous.generations[key]) : null
    const after = state.generations[key] ? persistedJobOf(state.generations[key]) : null
    if (before === null && after === null) continue
    if (before && after && before.jobId === after.jobId) continue
    jobs ??= readPersistedJobs()
    jobs = after ? { ...jobs, [key]: after } : omitKey(jobs, key)
  }
  if (jobs) writePersistedJobs(jobs)

  let results: Record<string, PersistedResult> | null = null
  for (const key of keys) {
    const generation = state.generations[key]
    const before = previous.generations[key] ? persistedResultOf(previous.generations[key]) : null
    const after = generation ? persistedResultOf(generation) : null
    if ((!before && !after) || (generation && generation === previous.generations[key])) continue
    results ??= readPersistedResults()
    results = after ? { ...results, [key]: after } : omitKey(results, key)
  }
  if (results) writePersistedResults(results)
})

/**
 * Option affichée au moment de chaque étape d'undo, reconnue par son texte reçu. Changer d'option
 * n'est pas une étape : CTRL+Z peut rendre le texte d'une autre option que celle affichée.
 */
const shownAtSnapshot = new WeakMap<object, Map<string, ReplyOption['received']>>()

function rememberShownOptions(snapshot: object | undefined): void {
  const { replies } = useWriteSlotStore.getState()
  const entries = Object.entries(replies)
  if (!snapshot || entries.length === 0) return
  shownAtSnapshot.set(snapshot, new Map(entries.map(([gk, reply]) => [gk, reply.options[reply.shown]?.received ?? null])))
}

/** Après CTRL+Z ou CTRL+Y : l'option affichée redevient celle dont le nœud porte le texte. */
function followRestoredOptions(snapshot: object | undefined): void {
  const dialogueId = currentDialogueId()
  const recorded = snapshot ? shownAtSnapshot.get(snapshot) : undefined
  const { replies, generated, instructions } = useWriteSlotStore.getState()
  const nextReplies = { ...replies }
  const nextGenerated = { ...generated }
  let nextInstructions = instructions
  let changed = false
  for (const [gk, reply] of Object.entries(replies)) {
    if (reply.dialogueId !== dialogueId) continue
    const content = nodeContentOf(reply.nodeId)
    if (!content) continue
    let index = recorded?.has(gk) ? reply.options.findIndex((option) => (option.received ?? null) === recorded.get(gk)) : -1
    if (index < 0 && reply.options[reply.shown]?.line !== content.line) {
      index = reply.options.findIndex((option) => option.line === content.line)
    }
    if (index < 0 || index === reply.shown) continue
    nextReplies[gk] = { ...reply, shown: index }
    nextInstructions = followShownInstructions(nextInstructions, reply, reply.options[index])
    const provenance = provenanceForOption(reply.options[index])
    if (provenance) nextGenerated[gk] = provenance
    else delete nextGenerated[gk]
    changed = true
  }
  if (changed) useWriteSlotStore.setState({ replies: nextReplies, generated: nextGenerated, instructions: nextInstructions })
}

/** Version restaurée (10.5) : aucune étape enregistrée ne correspond, seul le texte du nœud compte. */
export function followShownTexts(): void {
  followRestoredOptions(undefined)
}

type OptionChoices = ReplyContent['choices']
/** Réponses d'une option masquée changées avec une étape d'undo : ce que CTRL+Z remet. */
interface OptionChoicesChange {
  gk: string
  index: number
  before: OptionChoices
  after: OptionChoices
}
const optionChoicesAtSnapshot = new WeakMap<object, OptionChoicesChange[]>()

const sameChoices = (a: OptionChoices, b: OptionChoices) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Renomme une mécanique dans les options du dialogue ouvert. Sans cela, revenir à une option
 * remettrait l'ancien nom dans la réplique. `snapshot` : étape d'undo du renommage, s'il y en a une.
 */
export function renameMechanicInOptions(
  kind: MechanicKind,
  source: string,
  target: string,
  snapshot: object | null,
): void {
  const dialogueId = currentDialogueId()
  const { replies } = useWriteSlotStore.getState()
  const next = { ...replies }
  const changes: OptionChoicesChange[] = []
  for (const [gk, reply] of Object.entries(replies)) {
    if (reply.dialogueId !== dialogueId) continue
    const { document, count } = renameMechanicInDocument(
      { nodes: reply.options.map((option) => ({ choices: option.choices })) },
      kind,
      source,
      target,
    )
    if (count === 0) continue
    const renamed = document.nodes as { choices: OptionChoices }[]
    next[gk] = {
      ...reply,
      options: reply.options.map((option, index) => {
        const choices = renamed[index].choices
        if (sameChoices(option.choices, choices)) return option
        changes.push({ gk, index, before: option.choices, after: choices })
        return { ...option, choices }
      }),
    }
  }
  if (changes.length === 0) return
  useWriteSlotStore.setState({ replies: next })
  if (snapshot) optionChoicesAtSnapshot.set(snapshot, changes)
}

/** CTRL+Z ou CTRL+Y sur un renommage : les options masquées suivent la scène, sauf retouche depuis. */
function restoreOptionChoices(consumed: object | undefined, opposite: object | undefined): void {
  const changes = consumed ? optionChoicesAtSnapshot.get(consumed) : undefined
  if (!changes) return
  const next = { ...useWriteSlotStore.getState().replies }
  for (const { gk, index, before, after } of changes) {
    const reply = next[gk]
    if (!reply || !reply.options[index] || !sameChoices(reply.options[index].choices, after)) continue
    next[gk] = {
      ...reply,
      options: reply.options.map((option, rank) => (rank === index ? { ...option, choices: before } : option)),
    }
  }
  useWriteSlotStore.setState({ replies: next })
  if (opposite) {
    optionChoicesAtSnapshot.set(
      opposite,
      changes.map((change) => ({ ...change, before: change.after, after: change.before })),
    )
  }
}

useGraphStore.subscribe((state, previous) => {
  const undoTop = state.undoStack[state.undoStack.length - 1]
  const redoTop = state.redoStack[state.redoStack.length - 1]
  if (state.historyAnnouncement && state.historyAnnouncement !== previous.historyAnnouncement) {
    // L'étape opposée porte l'état quitté, l'étape consommée celui qui revient.
    const undone = state.undoStack.length < previous.undoStack.length
    rememberShownOptions(undone ? redoTop : undoTop)
    const consumed = undone ? previous.undoStack : previous.redoStack
    followRestoredOptions(consumed[consumed.length - 1])
    restoreOptionChoices(consumed[consumed.length - 1], undone ? redoTop : undoTop)
  } else if (undoTop && undoTop !== previous.undoStack[previous.undoStack.length - 1] && state.undoStack.length >= previous.undoStack.length) {
    rememberShownOptions(undoTop)
  }
  if (
    state.nodes !== previous.nodes &&
    state.nodes.length > 0 &&
    state.activeLoadSeq === previous.activeLoadSeq &&
    openDialogueId(state) === openDialogueId(previous) &&
    Object.values(useWriteSlotStore.getState().generations).some(holdsText)
  ) {
    useWriteSlotStore.getState().settleWaiting()
  }
})

/** Clé de la génération dans l'état : emplacement, ouverture ou variante. */
function keyOfGeneration(generation: WriteSlotGeneration): string {
  if (generation.kind === 'variant') return variantKey(generation.dialogueId, generation.nodeId as string)
  if (generation.kind === 'opening') return openingSlotKey(generation.dialogueId)
  return writeSlotKey(generation.dialogueId, generation.target)
}


/** Textes des réponses du nœud reçu, pour le brouillon d'un résultat en attente. */
function draftChoicesOf(node: Record<string, unknown> | null): string[] | null {
  const choices = node?.choices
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

/**
 * Options de cette réplique dans le dialogue ouvert ; rien pour une réplique absente du graphe
 * (CTRL+Z après les options : la réplique et ses options disparaissent ensemble).
 */
export function useReplyOptions(nodeId: string): ReplyOptions | null {
  const dialogueId = useGraphStore((state) => openDialogueId(state))
  const reply = useWriteSlotStore((state) => (dialogueId ? state.replies[generatedKey(dialogueId, nodeId)] ?? null : null))
  // Parcours des nœuds seulement pour une réplique qui a des options : chaque carte s'abonne.
  const present = useGraphStore((state) => (reply ? state.nodes.some((node) => node.id === nodeId) : false))
  return present ? reply : null
}

// Options et provenance du dialogue ouvert recopiées dans son journal d'édition (20.17).
installEditJournalReplies(useWriteSlotStore)
