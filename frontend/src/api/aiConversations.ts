/**
 * Conversations avec l'IA (PR #103, front story 20.21) : sujet `dialogue_node`, l'IA qui a écrit
 * une réplique ; sujets « Demander » `gdd_query` et `ui_help` (story 20.22). Aperçu et estimation n'appellent aucun modèle et n'écrivent rien ; seule la
 * question envoyée (`postAIConversationMessage`) fait un appel. Erreurs lues sur `error.code`.
 * Contrat : `docs/architecture/conversations-ia.md`.
 */
import apiClient from './client'

const BASE = '/api/v1/ai-conversations'

export interface DialogueNodeSubject {
  kind: 'dialogue_node'
  dialogue_id: string
  node_id: string
}

/** Écrans qu'une question sur l'outil peut annoncer ; leur description vient du serveur. */
export type UiHelpScreen =
  | 'scene.script'
  | 'scene.graphe'
  | 'scene.jouer'
  | 'accueil'
  | 'fiches'
  | 'reglages'
  | 'profils'
  | 'aide'

/** Question au GDD, telle que tapée dans la palette. */
export interface GddQuerySubject {
  kind: 'gdd_query'
  question: string
}

/** Question sur l'outil : l'écran ouvert et ses raccourcis l'accompagnent. */
export interface UiHelpSubject {
  kind: 'ui_help'
  question: string
  screen: UiHelpScreen
  shortcuts: string[]
}

export type AskSubject = GddQuerySubject | UiHelpSubject
export type AIConversationSubject = DialogueNodeSubject | AskSubject

/** Extrait envoyé au modèle et que sa réponse peut citer : fiche du GDD ou section d'un guide. */
export interface AIConversationSource {
  /** Numéro de l'extrait. */
  key: string
  kind: 'fiche' | 'guide'
  name: string
  /** Catégorie de la fiche (clé de l'écran Fiches). */
  category: string | null
  /** Catégorie de la fiche, ou titre du guide d'une section. */
  category_label: string | null
  entry_id: string | null
  guide_id: string | null
  section_id: string | null
}

export interface AIConversationGeneration {
  output_text: string | null
  /** Réplique écrite par la génération, texte brut. */
  output_line: string | null
  /**
   * Intention déclarée par le modèle avant d'écrire la réplique (story 20.23) ; absente ou nulle
   * pour une génération sans note d'intention.
   */
  intention?: string | null
  reasoning_summary: string | null
  model_name: string | null
  generated_at: string | null
  request_id: string | null
  call_id: string | null
  /** Option gardée (1 = première), si l'auteur en a gardé une. */
  option_rank: number | null
  option_count: number | null
  /** Extraits envoyés au modèle (sujets « Demander »), numérotés ; vide sinon. */
  sources?: AIConversationSource[]
  screen?: string | null
  screen_label?: string | null
}

export interface AIConversationMessage {
  id: string
  position: number
  role: 'user' | 'assistant'
  content: string
  reasoning_summary: string | null
  llm_call_id: string | null
  model_name: string | null
  /** Coût réel de la réponse, en dollars. */
  cost_usd: number | null
  created_at: string
  /** Sources citées par la réponse (sa ligne « SOURCES : » retirée du texte). */
  sources?: AIConversationSource[]
}

export interface AIConversation {
  id: string
  subject: AIConversationSubject
  title: string
  model_name: string
  generation: AIConversationGeneration
  messages: AIConversationMessage[]
  created_at: string
  updated_at: string
  max_messages: number
}

export interface AIConversationSummary {
  id: string
  subject: AIConversationSubject
  title: string
  model_name: string
  message_count: number
  created_at: string
  updated_at: string
}

export interface AIConversationTurnEstimate {
  model_name: string
  prompt_tokens: number
  completion_tokens: number
  estimated_cost_usd: number
  /** Converti par le serveur : aucun taux dans le front. */
  estimated_cost_eur: number
}

export interface AIConversationPreview {
  generation: AIConversationGeneration
  estimate: AIConversationTurnEstimate
  max_messages: number
}

export interface AIConversationExchange {
  user_message: AIConversationMessage
  assistant_message: AIConversationMessage
}

export function dialogueNodeSubject(dialogueId: string, nodeId: string): DialogueNodeSubject {
  return { kind: 'dialogue_node', dialogue_id: dialogueId, node_id: nodeId }
}

/** Trace et coût du premier tour, sans conversation créée ni appel LLM. */
export async function previewAIConversation(subject: AIConversationSubject, content = ''): Promise<AIConversationPreview> {
  const response = await apiClient.post<AIConversationPreview>(`${BASE}/preview`, { subject, content })
  return response.data
}

/** Conversations de l'utilisateur sur un dialogue, ou sur une réplique (`nodeId`). */
export async function listAIConversations(dialogueId: string, nodeId?: string): Promise<AIConversationSummary[]> {
  const params: Record<string, string> = { dialogue_id: dialogueId }
  if (nodeId) params.node_id = nodeId
  const response = await apiClient.get<AIConversationSummary[]>(BASE, { params })
  return response.data
}

export async function getAIConversation(conversationId: string): Promise<AIConversation> {
  const response = await apiClient.get<AIConversation>(`${BASE}/${encodeURIComponent(conversationId)}`)
  return response.data
}

/** Ouvre la conversation (instantané de la génération) ; appelé au premier envoi seulement. */
export async function createAIConversation(subject: AIConversationSubject): Promise<AIConversation> {
  const response = await apiClient.post<AIConversation>(BASE, { subject })
  return response.data
}

/** Pose une question : un appel LLM ; la paire n'est gardée que si le modèle répond. */
export async function postAIConversationMessage(
  conversationId: string,
  content: string,
): Promise<AIConversationExchange> {
  const response = await apiClient.post<AIConversationExchange>(
    `${BASE}/${encodeURIComponent(conversationId)}/messages`,
    { content },
    // Le contexte rejoué d'une génération du graphe pèse ~12 k tokens : plus long qu'une requête courante.
    { timeout: 180000 },
  )
  return response.data
}

/** Coût estimé du prochain tour (aucun appel LLM). */
export async function estimateAIConversationTurn(
  conversationId: string,
  content = '',
): Promise<AIConversationTurnEstimate> {
  const response = await apiClient.post<AIConversationTurnEstimate>(
    `${BASE}/${encodeURIComponent(conversationId)}/estimate`,
    { content },
  )
  return response.data
}
