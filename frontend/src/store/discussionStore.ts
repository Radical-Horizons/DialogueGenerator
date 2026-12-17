/**
 * Discussion avec l'IA sur une réplique (story 20.21, board `Discussion`, architecture A15).
 *
 * Mémoire de session, par dialogue : le nœud du tiroir ouvert, l'aperçu (trace et coût du premier
 * tour, sans conversation créée), la conversation active, la question en cours et l'état du tour.
 * Rien n'appelle le modèle avant `send` ; la conversation n'est créée qu'au premier envoi. Les
 * discussions de la scène se lisent une fois par dialogue (`?dialogue_id=`) et se comptent par
 * `node_id`. Les erreurs se lisent sur `error.code` : un 409 `conversation_full` n'est jamais un
 * conflit de révision. Un autre dialogue vide tout.
 */
import { create } from 'zustand'
import {
  createAIConversation,
  dialogueNodeSubject,
  estimateAIConversationTurn,
  getAIConversation,
  listAIConversations,
  postAIConversationMessage,
  previewAIConversation,
  type AIConversation,
  type AIConversationGeneration,
  type AIConversationMessage,
  type AIConversationSummary,
  type AIConversationTurnEstimate,
} from '../api/aiConversations'
import { getBudget } from '../api/costs'
import { isBudgetReached, isQuotaExceededError } from '../utils/budgetReached'
import { usageDialogueId } from '../utils/usageDialogueId'
import { useGraphStore } from './graphStore'
import { openDialogueId } from './utils/dialogueOrigin'

export const DISCUSSION_ESTIMATE_DELAY_MS = 400
export const DEFAULT_MAX_MESSAGES = 40

/** Qui ouvre le tiroir : un invité ou un lecteur ne voit que le verrou, sans aucun appel. */
export type DiscussionAccess = 'writer' | 'guest' | 'reader'

/** Pourquoi le tiroir ne peut pas (ou plus) envoyer de question. */
export type DiscussionLock = 'guest' | 'reader' | null

/** Échec du dernier tour : le modèle ou le réseau (question remise dans le champ). */
export type DiscussionTurnError = 'model' | null

interface DiscussionState {
  /** Dialogue (identifiant d'usage, sans `.json`) dont le store garde l'état. */
  dialogueId: string | null
  /** Réplique du tiroir ouvert, `null` = tiroir fermé. */
  nodeId: string | null
  lock: DiscussionLock
  preview: { generation: AIConversationGeneration; maxMessages: number } | null
  previewState: 'idle' | 'loading' | 'ready' | 'error'
  /** Message à montrer quand l'aperçu (ou la création) échoue : celui du serveur pour un 404. */
  previewError: string | null
  conversation: AIConversation | null
  conversationState: 'idle' | 'loading' | 'ready' | 'error'
  draft: string
  /** Question partie, montrée pendant que le modèle répond. */
  pendingQuestion: string | null
  sending: boolean
  turnError: DiscussionTurnError
  /** Conversation pleine (409 ou plafond atteint) : lisible, plus de nouveau tour. */
  full: boolean
  /** Plafond du budget mensuel consommé (429 `QUOTA_EXCEEDED`), `null` sinon. */
  budgetQuota: number | null
  budgetBlocked: boolean
  estimate: AIConversationTurnEstimate | null
  /** Répliques dont la trace est introuvable (404), pour la session. */
  lost: ReadonlySet<string>
  /** Répliques ayant une génération rattachée (`getDialogueCosts`), `null` tant que non lu. */
  generated: ReadonlySet<string> | null
  /** Discussions de la scène par réplique, la plus récente d'abord. */
  discussions: Readonly<Record<string, readonly AIConversationSummary[]>>
  /** Posé par la scène : tiroir possible (scène chargée, hors téléphone). « Pourquoi ? » sinon absent. */
  drawerAllowed: boolean
  setDrawerAllowed: (allowed: boolean) => void

  open: (nodeId: string, access: DiscussionAccess) => Promise<void>
  close: () => void
  /** Repartir de la génération, sans l'échange en cours (état « premier »). */
  newDiscussion: () => Promise<void>
  setDraft: (text: string) => void
  send: () => Promise<void>
  refreshEstimate: () => Promise<void>
  loadDiscussions: () => Promise<void>
  setGenerated: (dialogueId: string, nodeIds: ReadonlySet<string>) => void
  reset: (dialogueId?: string | null) => void
}

const perNode = {
  lock: null as DiscussionLock,
  preview: null,
  previewState: 'idle' as const,
  previewError: null,
  conversation: null,
  conversationState: 'idle' as const,
  draft: '',
  pendingQuestion: null,
  sending: false,
  turnError: null as DiscussionTurnError,
  full: false,
  budgetQuota: null,
  budgetBlocked: false,
  estimate: null,
}

let openSeq = 0
let estimateSeq = 0
let listSeq = 0
let estimateTimer: ReturnType<typeof setTimeout> | null = null
/**
 * Tours partis, par `dialogue|réplique` : fermer et rouvrir le tiroir pendant un tour ne rouvre
 * pas le champ (une question à la fois) et la réponse arrivée se pose dans le tiroir rouvert.
 */
const turnsInFlight = new Map<string, string>()
const turnKey = (dialogueId: string, nodeId: string) => `${dialogueId}|${nodeId}`

interface ServerError {
  status?: number
  code?: string
  message?: string
}

function serverError(error: unknown): ServerError {
  const response = (error as { response?: { status?: number; data?: { error?: { code?: unknown; message?: unknown } } } })
    ?.response
  const data = response?.data?.error
  return {
    status: response?.status,
    code: typeof data?.code === 'string' ? data.code : undefined,
    message: typeof data?.message === 'string' ? data.message : undefined,
  }
}

const TRACE_LOST_FALLBACK = 'Aucune génération rejouable n’est rattachée à cette réplique.'
const PREVIEW_FAILED = 'La génération de cette réplique n’a pas pu être lue. Rien n’a été envoyé.'

/** Dialogue ouvert, en identifiant d'usage (les appels LLM le rangent sans `.json`). */
function openUsageDialogueId(): string | null {
  const id = openDialogueId(useGraphStore.getState())
  return id ? usageDialogueId(id) : null
}

function byUpdatedDesc(a: AIConversationSummary, b: AIConversationSummary): number {
  return b.updated_at.localeCompare(a.updated_at)
}

function groupByNode(summaries: readonly AIConversationSummary[]): Record<string, AIConversationSummary[]> {
  const grouped: Record<string, AIConversationSummary[]> = {}
  for (const summary of summaries) {
    const nodeId = summary.subject?.node_id
    if (!nodeId) continue
    ;(grouped[nodeId] ??= []).push(summary)
  }
  for (const list of Object.values(grouped)) list.sort(byUpdatedDesc)
  return grouped
}

function summaryOf(conversation: AIConversation): AIConversationSummary {
  return {
    id: conversation.id,
    subject: conversation.subject,
    title: conversation.title,
    model_name: conversation.model_name,
    message_count: conversation.messages.length,
    created_at: conversation.created_at,
    updated_at: conversation.updated_at,
  }
}

export const useDiscussionStore = create<DiscussionState>((set, get) => {
  /** Dialogue ouvert ; un autre que celui du store vide d'abord tout. */
  const current = (): string | null => {
    ensureGraphSubscription()
    const dialogueId = openUsageDialogueId()
    if (dialogueId !== get().dialogueId) get().reset(dialogueId)
    return dialogueId
  }

  const stillOn = (seq: number, dialogueId: string, nodeId: string) =>
    seq === openSeq && get().dialogueId === dialogueId && get().nodeId === nodeId
  /** Le tiroir montre encore cette réplique, rouvert ou non depuis le départ du tour. */
  const onNode = (dialogueId: string, nodeId: string) => get().dialogueId === dialogueId && get().nodeId === nodeId

  const markLost = (nodeId: string) => {
    const lost = new Set(get().lost)
    lost.add(nodeId)
    set({ lost })
  }

  const rememberConversation = (conversation: AIConversation) => {
    const nodeId = conversation.subject.node_id
    const others = (get().discussions[nodeId] ?? []).filter((s) => s.id !== conversation.id)
    set({ discussions: { ...get().discussions, [nodeId]: [summaryOf(conversation), ...others].sort(byUpdatedDesc) } })
  }

  const loadPreview = async (seq: number, dialogueId: string, nodeId: string) => {
    set({ previewState: 'loading', previewError: null })
    try {
      const preview = await previewAIConversation(dialogueNodeSubject(dialogueId, nodeId), get().draft)
      if (!stillOn(seq, dialogueId, nodeId)) return
      set({
        preview: { generation: preview.generation, maxMessages: preview.max_messages },
        previewState: 'ready',
        estimate: preview.estimate,
      })
    } catch (error) {
      if (!stillOn(seq, dialogueId, nodeId)) return
      const info = serverError(error)
      if (info.status === 403) {
        set({ lock: 'reader', previewState: 'idle' })
        return
      }
      if (info.status === 404 && info.code === 'generation_trace_not_found') {
        markLost(nodeId)
        set({ previewState: 'error', previewError: info.message ?? TRACE_LOST_FALLBACK })
        return
      }
      set({ previewState: 'error', previewError: PREVIEW_FAILED })
    }
  }

  const loadConversation = async (seq: number, dialogueId: string, nodeId: string, conversationId: string) => {
    set({ conversationState: 'loading' })
    try {
      const conversation = await getAIConversation(conversationId)
      if (!stillOn(seq, dialogueId, nodeId)) return
      set({
        conversation,
        conversationState: 'ready',
        full: conversation.messages.length + 2 > conversation.max_messages,
      })
      void get().refreshEstimate()
    } catch (error) {
      if (!stillOn(seq, dialogueId, nodeId)) return
      if (serverError(error).status === 403) {
        set({ lock: 'reader', conversationState: 'idle' })
        return
      }
      // Discussion partie ou illisible : on repart de la génération.
      set({ conversationState: 'idle' })
      await loadPreview(seq, dialogueId, nodeId)
    }
  }

  const failTurn = async (error: unknown, nodeId: string, question: string) => {
    const info = serverError(error)
    const restored = { sending: false, pendingQuestion: null, draft: question }
    if (info.status === 403) {
      set({ ...restored, lock: 'reader' })
      return
    }
    if (info.status === 404 && info.code === 'generation_trace_not_found') {
      markLost(nodeId)
      set({ ...restored, previewState: 'error', previewError: info.message ?? TRACE_LOST_FALLBACK })
      return
    }
    if (info.status === 409 && info.code === 'conversation_full') {
      set({ ...restored, full: true })
      return
    }
    if (isQuotaExceededError(error)) {
      let budgetQuota: number | null = null
      try {
        const budget = await getBudget()
        if (isBudgetReached(budget)) budgetQuota = budget.quota
      } catch {
        // Le blocage suffit : le plafond n'est qu'un détail du message.
      }
      set({ ...restored, budgetBlocked: true, budgetQuota })
      return
    }
    set({ ...restored, turnError: 'model' })
  }

  return {
    dialogueId: null,
    nodeId: null,
    ...perNode,
    lost: new Set<string>(),
    generated: null,
    discussions: {},
    drawerAllowed: false,

    setDrawerAllowed: (allowed) => {
      if (get().drawerAllowed !== allowed) set({ drawerAllowed: allowed })
      if (!allowed && get().nodeId !== null) get().close()
    },

    open: async (nodeId, access) => {
      const dialogueId = current()
      if (!dialogueId) return
      if (get().nodeId === nodeId && !get().lock && access === 'writer') return
      const seq = ++openSeq
      if (estimateTimer !== null) clearTimeout(estimateTimer)
      estimateTimer = null
      set({ nodeId, ...perNode, lock: access === 'writer' ? null : access })
      if (access !== 'writer') return
      const pending = turnsInFlight.get(turnKey(dialogueId, nodeId))
      if (pending !== undefined) set({ sending: true, pendingQuestion: pending })
      if (get().lost.has(nodeId)) {
        set({ previewState: 'error', previewError: TRACE_LOST_FALLBACK })
        return
      }
      const latest = get().discussions[nodeId]?.[0]
      if (latest) await loadConversation(seq, dialogueId, nodeId, latest.id)
      else await loadPreview(seq, dialogueId, nodeId)
    },

    close: () => {
      openSeq++
      estimateSeq++
      if (estimateTimer !== null) clearTimeout(estimateTimer)
      estimateTimer = null
      set({ nodeId: null, ...perNode })
    },

    newDiscussion: async () => {
      const { dialogueId, nodeId, lock, sending } = get()
      if (!dialogueId || !nodeId || lock || sending) return
      const seq = ++openSeq
      set({ ...perNode })
      await loadPreview(seq, dialogueId, nodeId)
    },

    setDraft: (text) => {
      set({ draft: text })
      if (estimateTimer !== null) clearTimeout(estimateTimer)
      estimateTimer = setTimeout(() => {
        estimateTimer = null
        void get().refreshEstimate()
      }, DISCUSSION_ESTIMATE_DELAY_MS)
    },

    send: async () => {
      const state = get()
      const { dialogueId, nodeId } = state
      const question = state.draft.trim()
      if (!dialogueId || !nodeId || !question) return
      if (state.sending || state.lock || state.full || state.budgetBlocked) return
      if (state.previewState === 'error' && !state.conversation) return
      const key = turnKey(dialogueId, nodeId)
      if (turnsInFlight.has(key)) return
      turnsInFlight.set(key, question)
      if (estimateTimer !== null) clearTimeout(estimateTimer)
      estimateTimer = null
      set({ sending: true, pendingQuestion: question, draft: '', turnError: null })
      let conversation = state.conversation
      try {
        if (!conversation) {
          conversation = await createAIConversation(dialogueNodeSubject(dialogueId, nodeId))
          if (get().dialogueId !== dialogueId) {
            turnsInFlight.delete(key)
            return
          }
          rememberConversation(conversation)
          if (onNode(dialogueId, nodeId)) set({ conversation, conversationState: 'ready' })
        }
        const exchange = await postAIConversationMessage(conversation.id, question)
        turnsInFlight.delete(key)
        if (get().dialogueId !== dialogueId) return
        const messages: AIConversationMessage[] = [
          ...conversation.messages,
          exchange.user_message,
          exchange.assistant_message,
        ]
        const updated: AIConversation = {
          ...conversation,
          messages,
          updated_at: exchange.assistant_message.created_at,
        }
        rememberConversation(updated)
        if (!onNode(dialogueId, nodeId)) return
        set({
          conversation: updated,
          sending: false,
          pendingQuestion: null,
          full: messages.length + 2 > updated.max_messages,
        })
        void get().refreshEstimate()
      } catch (error) {
        turnsInFlight.delete(key)
        if (!onNode(dialogueId, nodeId)) return
        await failTurn(error, nodeId, question)
      }
    },

    refreshEstimate: async () => {
      const { dialogueId, nodeId, conversation, lock, full, draft } = get()
      if (!dialogueId || !nodeId || lock || full) return
      const seq = ++estimateSeq
      try {
        const estimate = conversation
          ? await estimateAIConversationTurn(conversation.id, draft)
          : (await previewAIConversation(dialogueNodeSubject(dialogueId, nodeId), draft)).estimate
        if (seq !== estimateSeq || get().nodeId !== nodeId || get().dialogueId !== dialogueId) return
        set({ estimate })
      } catch {
        // L'estimation garde sa dernière valeur ; l'envoi dira l'erreur s'il y en a une.
      }
    },

    loadDiscussions: async () => {
      const dialogueId = current()
      if (!dialogueId) return
      const seq = ++listSeq
      try {
        const summaries = await listAIConversations(dialogueId)
        if (seq !== listSeq || get().dialogueId !== dialogueId) return
        set({ discussions: groupByNode(summaries) })
      } catch {
        // Sans liste, chaque réplique repart d'une nouvelle discussion.
      }
    },

    setGenerated: (dialogueId, nodeIds) => {
      if (current() !== dialogueId) return
      set({ generated: nodeIds })
    },

    reset: (dialogueId = null) => {
      openSeq++
      estimateSeq++
      listSeq++
      if (estimateTimer !== null) clearTimeout(estimateTimer)
      estimateTimer = null
      set({ dialogueId, nodeId: null, ...perNode, lost: new Set<string>(), generated: null, discussions: {} })
    },
  }
})

let subscribed = false

/** Un autre dialogue vide tout ; posé au premier usage (importer le store n'a aucun effet). */
function ensureGraphSubscription(): void {
  if (subscribed) return
  subscribed = true
  useGraphStore.subscribe((state, previous) => {
    if (state.documentId === previous.documentId && state.dialogueMetadata === previous.dialogueMetadata) return
    const id = openDialogueId(state)
    const dialogueId = id ? usageDialogueId(id) : null
    const store = useDiscussionStore.getState()
    if (store.dialogueId !== null && dialogueId !== store.dialogueId) store.reset(dialogueId)
  })
}

/** Nombre de messages de la discussion affichée (question en vol comprise). */
export function discussionMessageCount(state: Pick<DiscussionState, 'conversation' | 'pendingQuestion'>): number {
  return (state.conversation?.messages.length ?? 0) + (state.pendingQuestion ? 1 : 0)
}
