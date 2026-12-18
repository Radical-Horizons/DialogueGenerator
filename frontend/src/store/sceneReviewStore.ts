/**
 * Relire la scène (story 20.14 lot B, board `Problemes`) : une passe à la demande, en mémoire de
 * session, par dialogue. Le store garde l'estimation (euros du serveur), l'état de la passe, ses
 * notes et l'heure de la passe, et les notes ignorées. Depuis 20.17, « ignorer » écrit aussi la note
 * au journal d'édition (`{rule, nodeId, field, choiceId, span}`) : une passe suivante, même après
 * un rechargement, ne la remontre pas tant que le passage est le même.
 *
 * Une note ne se montre que si son passage est encore là, tel quel : `visibleReviewNotes` écarte
 * les ignorées et celles dont `text.slice(start, end)` ne vaut plus l'extrait. Les notes ne
 * comptent jamais dans la barre d'état ni dans les avertissements (`sceneDiagnosticsStore`).
 */
import { useCallback, useMemo, useRef } from 'react'
import { create } from 'zustand'
import {
  estimateSceneReview,
  reviewScene,
  type SceneReviewField,
  type SceneReviewNote,
  type SceneReviewPassage,
  type SceneReviewRequest,
} from '../api/sceneReview'
import { serializeDialogueNodesForApi } from '../utils/dialoguePathContext'
import { currentGraphGenerationSettings } from '../utils/graphGenerationSettings'
import { readNodes } from '../utils/scriptPath'
import { choiceKeyOf } from '../utils/stableChoiceId'
import { useGraphStore } from './graphStore'
import { useLLMStore } from './llmStore'
import { resolveSceneAuthorProfile } from './sceneProfileStore'
import { openSceneGeneration } from './slices/sceneSlice'
import { openDialogueId } from './utils/dialogueOrigin'
import { useDismissedNotes, useEditJournalStore } from './editJournalStore'
import type { JournalDismissed } from '../types/editJournal'

export const SCENE_REVIEW_ESTIMATE_DELAY_MS = 300

export type SceneReviewStatus = 'idle' | 'loading' | 'done' | 'error'

export interface SceneReviewEstimateView {
  tokens: number
  costEur: number
}

interface SceneReviewState {
  /** Dialogue des notes et de l'estimation : un autre dialogue vide tout. */
  dialogueId: string | null
  estimate: SceneReviewEstimateView | null
  estimateState: 'idle' | 'loading' | 'ready' | 'error'
  status: SceneReviewStatus
  error: string | null
  notes: SceneReviewNote[]
  reviewedAt: string | null
  /** Notes ignorées (ids), mémoire de session. */
  ignored: ReadonlySet<string>
  refreshEstimate: () => Promise<void>
  /** Estimation relancée 300 ms après la dernière demande (frappe continue). */
  scheduleEstimate: () => void
  review: () => Promise<void>
  ignore: (noteId: string) => void
  /** Tout vider (autre dialogue, sortie de la scène). */
  reset: (dialogueId?: string | null) => void
}

const initial = {
  estimate: null,
  estimateState: 'idle' as const,
  status: 'idle' as const,
  error: null,
  notes: [] as SceneReviewNote[],
  reviewedAt: null,
  ignored: new Set<string>() as ReadonlySet<string>,
}

let estimateSeq = 0
let reviewSeq = 0
let estimateTimer: ReturnType<typeof setTimeout> | null = null

/** Code d'erreur du serveur (`{error: {code}}` d'`APIException`). */
function errorCode(error: unknown): string | undefined {
  const data = (error as { response?: { data?: { error?: { code?: unknown } } } })?.response?.data
  const code = data?.error?.code
  return typeof code === 'string' ? code : undefined
}

function errorMessage(error: unknown): string {
  const response = (error as { response?: { status?: number } })?.response
  switch (response?.status) {
    case 429:
      return 'Budget atteint : la relecture n’est pas partie.'
    case 502:
      return 'Le modèle n’a pas produit de relecture utilisable.'
    case 403:
      return 'Vous ne pouvez pas relire cette scène.'
    case 422:
      return errorCode(error) === 'scene_empty' ? 'Scène vide : rien à relire.' : 'La scène n’a pas pu être relue.'
    default:
      return response ? 'La relecture a échoué.' : 'Réseau indisponible : la relecture n’est pas partie.'
  }
}

/** Nœuds envoyés : ceux du chemin de génération, avec la clé de chaque réponse (`choiceKeyOf`). */
function reviewNodes(): Array<Record<string, unknown>> {
  const nodes = useGraphStore.getState().nodes
  const byId = new Map(nodes.map((node) => [node.id, node]))
  return serializeDialogueNodesForApi(nodes).map((snapshot) => {
    const choices = (byId.get(snapshot.id)?.data?.choices as unknown[] | undefined) ?? []
    return {
      ...snapshot,
      choices: snapshot.choices.map((choice, index) => {
        const choiceId = (choices[index] as { choiceId?: unknown } | undefined)?.choiceId
        return typeof choiceId === 'string' ? { ...choice, choiceId } : choice
      }),
    }
  })
}

/**
 * `store` vrai pour la passe seulement : `ensureSceneStored` peut écrire la fiche dans le document
 * (donc l'enregistrer) ; ouvrir le popover pour l'estimation ne doit rien écrire.
 */
async function buildRequest(dialogueId: string, store = false): Promise<SceneReviewRequest> {
  if (store) useGraphStore.getState().ensureSceneStored()
  const state = useGraphStore.getState()
  const anchor = state.nodes.find((node) => node.id === 'START')?.id ?? state.nodes[0]?.id ?? ''
  const generation = openSceneGeneration({ scene: state.scene, nodes: state.nodes }, anchor)
  const model = useLLMStore.getState().model || undefined
  const authorProfile = generation.authorProfileId
    ? await resolveSceneAuthorProfile(generation.authorProfileId)
    : undefined
  return {
    ...currentGraphGenerationSettings(generation.maxContextTokens, model),
    dialogue_id: dialogueId,
    dialogue_nodes: reviewNodes(),
    context_selections: generation.contextSelections as unknown as Record<string, unknown>,
    npc_speaker_id: generation.npcSpeakerId,
    player_character_id: generation.playerCharacterId,
    narrative_tags: generation.narrativeTags,
    author_profile: authorProfile,
    llm_model_identifier: model,
  }
}

export const useSceneReviewStore = create<SceneReviewState>((set, get) => {
  /** Dialogue ouvert ; un autre que celui du store vide d'abord les notes. */
  const current = (): string | null => {
    ensureGraphSubscription()
    const dialogueId = openDialogueId(useGraphStore.getState())
    if (dialogueId !== get().dialogueId) get().reset(dialogueId)
    return dialogueId
  }

  return {
    dialogueId: null,
    ...initial,

    refreshEstimate: async () => {
      const dialogueId = current()
      if (!dialogueId || useGraphStore.getState().nodes.length === 0) return
      const seq = ++estimateSeq
      set({ estimateState: 'loading' })
      try {
        const estimate = await estimateSceneReview(await buildRequest(dialogueId))
        if (seq !== estimateSeq || get().dialogueId !== dialogueId) return
        set({
          estimate: { tokens: estimate.prompt_tokens + estimate.completion_tokens, costEur: estimate.estimated_cost_eur },
          estimateState: 'ready',
        })
      } catch {
        if (seq === estimateSeq && get().dialogueId === dialogueId) set({ estimateState: 'error' })
      }
    },

    scheduleEstimate: () => {
      if (estimateTimer !== null) clearTimeout(estimateTimer)
      estimateTimer = setTimeout(() => {
        estimateTimer = null
        void get().refreshEstimate()
      }, SCENE_REVIEW_ESTIMATE_DELAY_MS)
    },

    review: async () => {
      const dialogueId = current()
      if (!dialogueId || get().status === 'loading') return
      const seq = ++reviewSeq
      set({ status: 'loading', error: null })
      try {
        const response = await reviewScene(await buildRequest(dialogueId, true))
        if (seq !== reviewSeq || get().dialogueId !== dialogueId) return
        set({ status: 'done', notes: response.notes, reviewedAt: response.reviewed_at, error: null })
      } catch (error) {
        if (seq !== reviewSeq || get().dialogueId !== dialogueId) return
        // Une passe ratée garde les notes de la précédente.
        set({ status: get().reviewedAt ? 'done' : 'error', error: errorMessage(error) })
      }
    },

    ignore: (noteId) => {
      const ignored = new Set(get().ignored)
      ignored.add(noteId)
      set({ ignored })
      const { dialogueId, notes } = get()
      const note = notes.find((item) => item.id === noteId)
      if (dialogueId && note) useEditJournalStore.getState().dismiss(dialogueId, dismissedOfNote(note))
    },

    reset: (dialogueId = null) => {
      estimateSeq++
      reviewSeq++
      if (estimateTimer !== null) clearTimeout(estimateTimer)
      estimateTimer = null
      set({ dialogueId, ...initial, ignored: new Set<string>() })
    },
  }
})

let subscribed = false

/** Un autre dialogue vide les notes ; posé au premier usage (importer le store n'a aucun effet). */
function ensureGraphSubscription(): void {
  if (subscribed) return
  subscribed = true
  useGraphStore.subscribe((state, previous) => {
    if (state.documentId === previous.documentId && state.dialogueMetadata === previous.dialogueMetadata) return
    const dialogueId = openDialogueId(state)
    const store = useSceneReviewStore.getState()
    if (store.dialogueId !== null && dialogueId !== store.dialogueId) store.reset(dialogueId)
  })
}

type ReviewNodeIndex = ReadonlyMap<string, ReturnType<typeof readNodes>[number]>

const indexNodes = (nodes: unknown): ReviewNodeIndex => new Map(readNodes(nodes).map((node) => [node.id, node]))

/** Texte brut d'un champ du document, ou `null` s'il n'existe plus. */
function fieldTextIn(
  byId: ReviewNodeIndex,
  nodeId: string,
  field: SceneReviewField,
  choiceKey: string | null,
): string | null {
  const node = byId.get(nodeId)
  if (!node) return null
  if (field === 'line') return typeof node.line === 'string' ? node.line : ''
  const choices = Array.isArray(node.choices) ? node.choices : []
  const index = choices.findIndex((choice, i) => choiceKeyOf(choice, i) === choiceKey)
  if (index < 0) return null
  const text = (choices[index] as { text?: unknown }).text
  return typeof text === 'string' ? text : ''
}

function holdsIn(byId: ReviewNodeIndex, passage: SceneReviewPassage): boolean {
  const text = fieldTextIn(byId, passage.node_id, passage.field, passage.choice_id)
  return text !== null && text.slice(passage.start, passage.end) === passage.excerpt
}

/** Ce que le journal garde d'une note ignorée : sa règle (le genre de note) et son passage. */
export function dismissedOfNote(note: SceneReviewNote): JournalDismissed {
  return { rule: note.kind, nodeId: note.node_id, field: note.field, choiceId: note.choice_id, span: note.excerpt }
}

const NO_DISMISSED: readonly JournalDismissed[] = []

const isDismissed = (note: SceneReviewNote, dismissed: readonly JournalDismissed[]) =>
  dismissed.some(
    (item) =>
      item.rule === note.kind &&
      item.nodeId === note.node_id &&
      item.field === note.field &&
      item.choiceId === note.choice_id &&
      item.span === note.excerpt,
  )

/**
 * Notes à montrer : ni ignorées (dans la session ou au journal), ni périmées (passage retouché ou
 * parti) ; leurs passages liés périmés sont retirés.
 */
export function visibleReviewNotes(
  notes: readonly SceneReviewNote[],
  ignored: ReadonlySet<string>,
  nodes: unknown,
  dismissed: readonly JournalDismissed[] = NO_DISMISSED,
): SceneReviewNote[] {
  const byId = indexNodes(nodes)
  return notes
    .filter((note) => !ignored.has(note.id) && !isDismissed(note, dismissed) && holdsIn(byId, note))
    .map((note) => {
      const related = note.related.filter((passage) => holdsIn(byId, passage))
      return related.length === note.related.length ? note : { ...note, related }
    })
}

const NO_NOTES: SceneReviewNote[] = []

const samePassage = (a: SceneReviewPassage, b: SceneReviewPassage) =>
  a.node_id === b.node_id && a.field === b.field && a.choice_id === b.choice_id && a.start === b.start && a.end === b.end

const sameNotes = (a: readonly SceneReviewNote[], b: readonly SceneReviewNote[]) =>
  a.length === b.length &&
  a.every(
    (note, i) =>
      note.id === b[i].id &&
      note.related.length === b[i].related.length &&
      note.related.every((passage, j) => samePassage(passage, b[i].related[j])),
  )

/**
 * Cache à une entrée partagé par tous les champs montés : un seul calcul par (notes, ignorées,
 * nœuds du document), et le même tableau tant que le résultat ne change pas (une frappe ailleurs
 * ne refait rendre aucun champ).
 */
let visibleCache: {
  notes: readonly SceneReviewNote[]
  ignored: ReadonlySet<string>
  dismissed: readonly JournalDismissed[]
  nodes: unknown
  result: SceneReviewNote[]
} | null = null

function sharedVisibleNotes(
  notes: readonly SceneReviewNote[],
  ignored: ReadonlySet<string>,
  dismissed: readonly JournalDismissed[],
  nodes: unknown,
): SceneReviewNote[] {
  if (notes.length === 0) return NO_NOTES
  const cache = visibleCache
  if (cache && cache.notes === notes && cache.ignored === ignored && cache.dismissed === dismissed && cache.nodes === nodes) {
    return cache.result
  }
  const computed = visibleReviewNotes(notes, ignored, nodes, dismissed)
  const result = cache && cache.notes === notes && sameNotes(cache.result, computed) ? cache.result : computed
  visibleCache = { notes, ignored, dismissed, nodes, result }
  return result
}

/** Notes visibles du dialogue ouvert. */
export function useVisibleReviewNotes(): SceneReviewNote[] {
  const notes = useSceneReviewStore((s) => s.notes)
  const ignored = useSceneReviewStore((s) => s.ignored)
  const reviewDialogue = useSceneReviewStore((s) => s.dialogueId)
  const dismissed = useDismissedNotes()
  const select = useCallback(
    (state: ReturnType<typeof useGraphStore.getState>) =>
      notes.length === 0 || openDialogueId(state) !== reviewDialogue
        ? NO_NOTES
        : sharedVisibleNotes(notes, ignored, dismissed, (state.document as { nodes?: unknown } | null)?.nodes),
    [notes, ignored, dismissed, reviewDialogue],
  )
  return useGraphStore(select)
}

/** Plage soulignée dans un champ (positions UTF-16). */
export interface ReviewHighlight {
  start: number
  end: number
  noteId: string
}

/** Passages à souligner dans un champ : celui de chaque note, et ses passages liés. */
export function highlightsOf(
  notes: readonly SceneReviewNote[],
  nodeId: string,
  field: SceneReviewField,
  choiceKey: string | null,
): ReviewHighlight[] {
  const matches = (passage: SceneReviewPassage) =>
    passage.node_id === nodeId && passage.field === field && (field === 'line' || passage.choice_id === choiceKey)
  const highlights: ReviewHighlight[] = []
  for (const note of notes) {
    if (matches(note)) highlights.push({ start: note.start, end: note.end, noteId: note.id })
    for (const passage of note.related) {
      if (matches(passage)) highlights.push({ start: passage.start, end: passage.end, noteId: note.id })
    }
  }
  return highlights.sort((a, b) => a.start - b.start)
}

const NO_HIGHLIGHTS: ReviewHighlight[] = []

/** Passages soulignés d'un champ du dialogue ouvert. */
export function useReviewHighlights(nodeId: string, field: SceneReviewField, choiceKey: string | null): ReviewHighlight[] {
  const notes = useVisibleReviewNotes()
  const previous = useRef<ReviewHighlight[]>(NO_HIGHLIGHTS)
  return useMemo(() => {
    const next = notes.length === 0 ? NO_HIGHLIGHTS : highlightsOf(notes, nodeId, field, choiceKey)
    const last = previous.current
    const same =
      next.length === last.length &&
      next.every((h, i) => h.start === last[i].start && h.end === last[i].end && h.noteId === last[i].noteId)
    if (!same) previous.current = next.length === 0 ? NO_HIGHLIGHTS : next
    return previous.current
  }, [notes, nodeId, field, choiceKey])
}
