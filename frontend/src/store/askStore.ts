/**
 * « Demander » depuis la palette (story 20.22, board `Discussion`, états `palette` et `gdd`) : une
 * question au GDD (`gdd_query`) ou sur l'outil (`ui_help`), dans le tiroir de conversation.
 *
 * Mémoire de session, une question à la fois. Ouvrir ne crée rien : l'aperçu (extraits que le
 * serveur enverrait et coût du premier tour) est relu 400 ms après la frappe tant que la
 * conversation n'existe pas ; elle naît au premier envoi, avec la question telle que tapée, et
 * ses extraits sont figés. Rien n'appelle le modèle avant `send`. Invité : tiroir verrouillé,
 * aucun appel. Erreurs du tour partagées avec la Discussion (`conversationErrors.ts`). Ce store ne
 * dépend pas du graphe : la palette l'ouvre depuis tous ses écrans.
 */
import { create } from 'zustand'
import {
  createAIConversation,
  estimateAIConversationTurn,
  postAIConversationMessage,
  previewAIConversation,
  type AIConversation,
  type AIConversationGeneration,
  type AIConversationMessage,
  type AIConversationTurnEstimate,
  type AskSubject,
  type UiHelpScreen,
} from '../api/aiConversations'
import { askShortcutsFor } from '../utils/askScreens'
import { classifyTurnFailure, serverError } from './utils/conversationErrors'

export const ASK_ESTIMATE_DELAY_MS = 400
export const ASK_DEFAULT_MAX_MESSAGES = 40

/** `gdd` : au GDD (fiches) ; `ui` : sur l'outil (guides et écran ouvert). */
export type AskMode = 'gdd' | 'ui'
export type AskAccess = 'writer' | 'guest'
export type AskLock = 'guest' | 'reader' | null

export interface AskRequest {
  mode: AskMode
  /** Texte de la palette, tel que tapé. */
  text: string
  screen: UiHelpScreen
}

interface AskState {
  /** Tiroir ouvert. */
  isOpen: boolean
  mode: AskMode
  screen: UiHelpScreen
  lock: AskLock
  /** Extraits et coût du premier tour (avant la conversation), ou de la conversation créée. */
  preview: { generation: AIConversationGeneration; maxMessages: number } | null
  previewState: 'idle' | 'loading' | 'ready' | 'error'
  conversation: AIConversation | null
  draft: string
  pendingQuestion: string | null
  sending: boolean
  turnError: 'model' | null
  full: boolean
  budgetQuota: number | null
  budgetBlocked: boolean
  estimate: AIConversationTurnEstimate | null
  /** Posé par l'hôte : tiroir possible (hors téléphone). La palette n'offre rien sinon. */
  drawerAllowed: boolean

  open: (request: AskRequest, access: AskAccess) => void
  close: () => void
  /** Nouvelle question du même genre : la conversation part, le champ se vide. */
  newQuestion: () => void
  setDraft: (text: string) => void
  send: () => Promise<void>
  refreshPreview: () => Promise<void>
  refreshEstimate: () => Promise<void>
  setDrawerAllowed: (allowed: boolean) => void
}

const perQuestion = {
  lock: null as AskLock,
  preview: null,
  previewState: 'idle' as const,
  conversation: null,
  draft: '',
  pendingQuestion: null,
  sending: false,
  turnError: null as 'model' | null,
  full: false,
  budgetQuota: null,
  budgetBlocked: false,
  estimate: null,
}

let questionSeq = 0
let refreshSeq = 0
let refreshTimer: ReturnType<typeof setTimeout> | null = null

function clearRefreshTimer(): void {
  if (refreshTimer !== null) clearTimeout(refreshTimer)
  refreshTimer = null
}

/** Sujet de la question en cours, `null` si la question est vide. */
export function askSubject(mode: AskMode, question: string, screen: UiHelpScreen): AskSubject | null {
  const trimmed = question.trim()
  if (!trimmed) return null
  return mode === 'gdd'
    ? { kind: 'gdd_query', question: trimmed }
    : { kind: 'ui_help', question: trimmed, screen, shortcuts: askShortcutsFor(screen) }
}

/** Messages de la conversation (question partie comprise), pour le compteur. */
export function askMessageCount(state: Pick<AskState, 'conversation' | 'pendingQuestion'>): number {
  return (state.conversation?.messages.length ?? 0) + (state.pendingQuestion ? 1 : 0)
}

export const useAskStore = create<AskState>((set, get) => {
  /** La question en cours est toujours celle de `seq` (ni fermée, ni remplacée). */
  const stillOn = (seq: number) => seq === questionSeq && get().isOpen

  const scheduleRefresh = () => {
    clearRefreshTimer()
    refreshTimer = setTimeout(() => {
      refreshTimer = null
      if (get().conversation) void get().refreshEstimate()
      else void get().refreshPreview()
    }, ASK_ESTIMATE_DELAY_MS)
  }

  const failTurn = async (error: unknown, question: string) => {
    const failure = await classifyTurnFailure(error)
    const restored = { sending: false, pendingQuestion: null, draft: question }
    switch (failure.kind) {
      case 'forbidden':
        set({ ...restored, lock: 'reader' })
        return
      case 'full':
        set({ ...restored, full: true })
        return
      case 'budget':
        set({ ...restored, budgetBlocked: true, budgetQuota: failure.quota })
        return
      case 'trace_lost':
      case 'model':
        set({ ...restored, turnError: 'model' })
    }
  }

  return {
    isOpen: false,
    mode: 'gdd',
    screen: 'accueil',
    ...perQuestion,
    drawerAllowed: false,

    setDrawerAllowed: (allowed) => {
      if (get().drawerAllowed !== allowed) set({ drawerAllowed: allowed })
      if (!allowed && get().isOpen) get().close()
    },

    open: ({ mode, text, screen }, access) => {
      // Une question à la fois : pendant un tour, le tiroir se rouvre sur elle.
      if (get().sending) {
        set({ isOpen: true })
        return
      }
      questionSeq++
      clearRefreshTimer()
      set({ isOpen: true, mode, screen, ...perQuestion, draft: text, lock: access === 'guest' ? 'guest' : null })
      if (access === 'guest') return
      void get().refreshPreview()
    },

    close: () => {
      clearRefreshTimer()
      refreshSeq++
      if (get().sending) {
        // Le tour continue : sa réponse se pose à la réouverture.
        set({ isOpen: false })
        return
      }
      questionSeq++
      set({ isOpen: false, ...perQuestion })
    },

    newQuestion: () => {
      const { sending, lock } = get()
      if (sending || lock) return
      questionSeq++
      clearRefreshTimer()
      set({ ...perQuestion })
    },

    setDraft: (text) => {
      const { lock, conversation } = get()
      // Extraits et coût affichés valent pour l'ancienne question : l'envoi attend l'aperçu relu.
      set(lock || conversation ? { draft: text } : { draft: text, previewState: 'loading' })
      if (lock) return
      scheduleRefresh()
    },

    refreshPreview: async () => {
      const { mode, screen, draft, lock, conversation } = get()
      if (lock || conversation) return
      const subject = askSubject(mode, draft, screen)
      if (!subject) return
      const seq = questionSeq
      const refresh = ++refreshSeq
      set({ previewState: 'loading' })
      try {
        const preview = await previewAIConversation(subject, subject.question)
        if (!stillOn(seq) || refresh !== refreshSeq || get().conversation) return
        set({
          preview: { generation: preview.generation, maxMessages: preview.max_messages },
          previewState: 'ready',
          estimate: preview.estimate,
        })
      } catch (error) {
        if (!stillOn(seq) || refresh !== refreshSeq) return
        if (serverError(error).status === 403) {
          set({ lock: 'reader', previewState: 'idle' })
          return
        }
        set({ previewState: 'error' })
      }
    },

    refreshEstimate: async () => {
      const { conversation, lock, full, draft } = get()
      if (!conversation || lock || full) return
      const seq = questionSeq
      const refresh = ++refreshSeq
      try {
        const estimate = await estimateAIConversationTurn(conversation.id, draft)
        if (!stillOn(seq) || refresh !== refreshSeq) return
        set({ estimate })
      } catch {
        // L'estimation garde sa dernière valeur ; l'envoi dira l'erreur s'il y en a une.
      }
    },

    send: async () => {
      const state = get()
      const question = state.draft.trim()
      if (!question || state.sending || state.lock || state.full || state.budgetBlocked) return
      if (!state.conversation && state.previewState !== 'ready') return
      const subject = askSubject(state.mode, question, state.screen)
      if (!subject) return
      const seq = questionSeq
      clearRefreshTimer()
      refreshSeq++
      set({ sending: true, pendingQuestion: question, draft: '', turnError: null })
      let conversation = state.conversation
      try {
        if (!conversation) {
          conversation = await createAIConversation(subject)
          if (seq !== questionSeq) return
          set({
            conversation,
            preview: { generation: conversation.generation, maxMessages: conversation.max_messages },
          })
        }
        const exchange = await postAIConversationMessage(conversation.id, question)
        if (seq !== questionSeq) return
        const messages: AIConversationMessage[] = [
          ...conversation.messages,
          exchange.user_message,
          exchange.assistant_message,
        ]
        const updated: AIConversation = { ...conversation, messages, updated_at: exchange.assistant_message.created_at }
        set({
          conversation: updated,
          sending: false,
          pendingQuestion: null,
          full: messages.length + 2 > updated.max_messages,
        })
        if (get().isOpen) void get().refreshEstimate()
      } catch (error) {
        if (seq !== questionSeq) return
        await failTurn(error, question)
      }
    },
  }
})
