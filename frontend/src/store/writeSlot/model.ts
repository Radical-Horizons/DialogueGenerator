/**
 * Emplacement à écrire : types, clés et lecture d'un contenu reçu ou gardé. Rien ici ne lit ni n'écrit
 * un store ; l'état et ses transitions vivent dans `store/writeSlotStore.ts`.
 */
import type { GenerationDraft } from '../../api/graphGenerationJobs'
import type { GenerateUnityDialogueResponse } from '../../types/api'
import type { GenerateNodeResponse } from '../../types/graph'
import { formatCost } from '../../utils/formatCurrency'
import { GRAPH_DEFAULT_REPLY_INSTRUCTION } from '../../utils/sceneSheet'
import { firstUnityNode } from '../../utils/generationOptionDiagnostics'
import { TEST_RESULT_EDGE_CONFIG, type TestOutcomeHandle } from '../../utils/graphEdgeBuilders'
import { choiceKeyOf, stableChoiceId } from '../../utils/stableChoiceId'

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
export type JobResult = GenerateNodeResponse | GenerateUnityDialogueResponse

/** Durée, coût réel et appel d'une génération finie. */
export interface JobMeta {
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

export function receivedOf(content: ReplyContent): Pick<GeneratedProvenance, 'line' | 'choices'> {
  const choices: Record<string, string> = {}
  content.choices.forEach((choice, index) => {
    if (typeof choice.text === 'string') choices[choiceKeyOf(choice, index)] = choice.text
  })
  return { line: content.line, choices }
}

/** Intention d'une génération pour la version du journal ; rien si elle n'en a pas. */
export function intentionField(intention: string | undefined): { intention?: string } {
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
export function authorInstruction(instructions: string | undefined): { instruction?: string } {
  const text = instructions?.trim() ?? ''
  if (!text || text === GRAPH_DEFAULT_REPLY_INSTRUCTION || text === OPENING_DEFAULT_INSTRUCTION) return {}
  return { instruction: text }
}

/** La même, pour préremplir un champ : vide pour la consigne par défaut. */
export const writtenInstruction = (instructions: string | undefined): string => authorInstruction(instructions).instruction ?? ''

/** Champ « Consigne » ouvert et non retouché : il suit l'option affichée ; une saisie de l'auteur reste. */
export function followShownInstructions(
  instructions: Record<string, string>,
  reply: ReplyOptions,
  next: ReplyOption,
): Record<string, string> {
  const key = variantKey(reply.dialogueId, reply.nodeId)
  if (instructions[key] !== writtenInstruction(reply.options[reply.shown]?.instructions)) return instructions
  return { ...instructions, [key]: writtenInstruction(next.instructions) }
}

export function provenanceForOption(option: ReplyOption): GeneratedProvenance | null {
  return option.received ? { ...option.received, durationMs: option.durationMs, costUsd: option.costUsd } : null
}

/**
 * Contenu d'une option reçue pour la réplique `nodeId` : réponses neuves (`choiceId` stables du
 * nœud, hors de `taken`), aucune suite écrite, issues vides. Deux options ne partagent aucun
 * `choiceId` : une suite demandée sous l'une ne peut pas se poser sous une réponse de l'autre.
 */
export function receivedContent(
  nodeId: string,
  raw: Record<string, unknown> | null | undefined,
  taken: ReadonlySet<string> = new Set(),
): ReplyContent {
  const choices = Array.isArray(raw?.choices) ? (raw.choices as unknown[]) : []
  let rank = 0
  const freeChoiceId = (): string => {
    while (taken.has(stableChoiceId(nodeId, rank))) rank += 1
    const id = stableChoiceId(nodeId, rank)
    rank += 1
    return id
  }
  return {
    title: typeof raw?.title === 'string' ? raw.title : '',
    line: typeof raw?.line === 'string' ? raw.line : '',
    choices: choices
      .filter((choice): choice is Record<string, unknown> => Boolean(choice) && typeof choice === 'object')
      .map((choice) => {
        const next: Record<string, unknown> = { ...choice, choiceId: freeChoiceId(), targetNode: 'END' }
        for (const { field } of TEST_RESULT_EDGE_CONFIG) delete next[field]
        return next
      }),
  }
}

/** Premier nœud d'un dialogue du job d'ouverture (tableau nu ou document). */
export function openingNodeOf(result: JobResult | undefined): Record<string, unknown> | null {
  const json = (result as GenerateUnityDialogueResponse | undefined)?.json_content
  if (typeof json !== 'string') return null
  const node = firstUnityNode(json) as Record<string, unknown> | null
  if (!node) return null
  const title = (result as GenerateUnityDialogueResponse).title
  return typeof node.title === 'string' || typeof title !== 'string' ? node : { ...node, title }
}

/** Nœud reçu d'un job, quelle que soit sa voie. */
export function resultNodeOf(generation: Pick<WriteSlotGeneration, 'opening'>, result: JobResult | undefined): Record<string, unknown> | null {
  if (generation.opening) return openingNodeOf(result)
  const node = (result as GenerateNodeResponse | undefined)?.node
  return node && typeof node === 'object' ? (node as Record<string, unknown>) : null
}

/** Intention du nœud reçu d'un job du graphe (l'ouverture n'en a pas), en champ de `JobMeta`. */
export function resultIntention(generation: Pick<WriteSlotGeneration, 'opening'>, result: JobResult | undefined): { intention?: string } {
  if (generation.opening) return {}
  const node = resultNodeOf(generation, result)
  const nodeId = typeof node?.id === 'string' ? node.id : null
  return intentionField(intentionForNode(result as GenerateNodeResponse | undefined, nodeId))
}

/** Flux perdu, job peut-être fini et payé : il se rouvre au lieu de se relancer. */
export const lostStream = (generation: WriteSlotGeneration) =>
  generation.status === 'error' && generation.error?.code === 'network' && Boolean(generation.jobId && generation.streamUrl)

export const hasDraftText = (draft: GenerationDraft) =>
  Boolean(draft.line.trim()) || draft.choices.some((text) => text.trim())

/** Texte arrivé (entier ou interrompu) qui attend la décision de l'auteur dans son emplacement. */
export const holdsText = (generation: WriteSlotGeneration) =>
  !ACTIVE_STATUSES.has(generation.status) && hasDraftText(generation.draft)

/** Une suite désignée par sa réponse, pas par sa position. */
export interface SlotIdentity {
  dialogueId: string
  parentNodeId: string
  choiceKey: string | null
  outcome: TestOutcomeHandle | null
}

/** Clé de la génération dans l'état : emplacement, ouverture ou variante. */
export function keyOfGeneration(generation: WriteSlotGeneration): string {
  if (generation.kind === 'variant') return variantKey(generation.dialogueId, generation.nodeId as string)
  if (generation.kind === 'opening') return openingSlotKey(generation.dialogueId)
  return writeSlotKey(generation.dialogueId, generation.target)
}


/** Textes des réponses du nœud reçu, pour le brouillon d'un résultat en attente. */
export function draftChoicesOf(node: Record<string, unknown> | null): string[] | null {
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
