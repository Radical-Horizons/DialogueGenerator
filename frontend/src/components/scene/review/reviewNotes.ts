/**
 * Notes de relecture (story 20.14 lot B, board `Problemes`) : libellés de lieu et gestes communs
 * au groupe RELECTURE du popover et aux notes de marge du Script. « aller à » amène le bloc dans
 * le Script (ou ouvre le graphe sur la carte) ; « réécrire » ouvre la réécriture (20.13) sur la
 * plage du passage ; « corriger » ouvre le champ, passage sélectionné.
 */
import type { SceneReviewKind, SceneReviewNote, SceneReviewPassage } from '../../../api/sceneReview'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { readScriptPath, useScriptPathStore } from '../../../store/scriptPathStore'
import { scriptPlacePath } from '../../../utils/sceneDiagnostics'
import { readNodes, resolveScriptPath, scriptNodeTitle, shortestScriptPaths, type ScriptStep } from '../../../utils/scriptPath'
import { choiceKeyOf } from '../../../utils/stableChoiceId'
import { rewriteFieldFor } from '../rewrite/rewriteRegistry'
import type { SceneView } from '../../../utils/sceneRoute'

export const REVIEW_LABELS = {
  /** Board : « RELECTURE · 3 — À LA DEMANDE · PASSE DE 11:20 ». */
  group: (count: number, time: string) => `RELECTURE · ${count.toLocaleString('fr-FR')} — À LA DEMANDE · PASSE DE ${time}`,
  marginTitle: (title: string) => `RELECTURE — ${title.toLocaleUpperCase('fr-FR')}`,
  run: 'Relire la scène',
  running: 'RELECTURE EN COURS…',
  goTo: 'aller à',
  ignore: 'ignorer',
  rewrite: 'réécrire',
  correct: 'corriger',
  others: 'voir les autres',
  places: (count: number) => `${count.toLocaleString('fr-FR')} RÉPLIQUES`,
} as const

/** `quality` et `slop` se réécrivent (CTRL+K) ; une faute (`language`) se corrige dans le champ. */
export const reviewFixKind = (kind: SceneReviewKind): 'rewrite' | 'correct' => (kind === 'language' ? 'correct' : 'rewrite')

/** Heure locale « hh:mm » d'une passe. */
export function reviewTime(iso: string | null): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
}

/** Coût estimé « ≈ 0,04 € » (euros convertis par le serveur). */
export function reviewCostLabel(costEur: number): string {
  const digits = costEur > 0 && costEur < 0.01 ? 3 : 2
  return `≈ ${costEur.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits })} €`
}

function documentNodes(): unknown {
  return (useGraphStore.getState().document as { nodes?: unknown } | null)?.nodes
}

function choiceIndexOf(nodes: unknown, passage: SceneReviewPassage): number | null {
  if (passage.field !== 'choice') return null
  const node = readNodes(nodes).find((n) => n.id === passage.node_id)
  const choices = Array.isArray(node?.choices) ? node.choices : []
  const index = choices.findIndex((choice, i) => choiceKeyOf(choice, i) === passage.choice_id)
  return index < 0 ? null : index
}

export interface ReviewPlace {
  /** Titre de la réplique. */
  where: string
  /** Chemin court (« 03 › É. CRIT › RÉP. 04 ») ou nombre de répliques concernées. */
  path: string
  /** Libellé court d'un passage lié (« ÉCHEC »). */
  short: string
}

/** Où se trouve un passage, pour le popover et la marge. */
export function reviewPlace(nodes: unknown, passage: SceneReviewPassage, paths?: Map<string, ScriptStep[]>): ReviewPlace {
  const node = readNodes(nodes).find((n) => n.id === passage.node_id)
  const where = node ? scriptNodeTitle(node) : passage.node_id
  const steps = (paths ?? shortestScriptPaths(nodes)).get(passage.node_id)
  const path = scriptPlacePath(steps, choiceIndexOf(nodes, passage)) ?? 'JAMAIS ATTEINTE'
  return { where, path, short: where.toLocaleUpperCase('fr-FR') }
}

/** Chemin d'une note : celui du passage, ou le nombre de répliques quand d'autres passages s'y ajoutent. */
export function reviewNotePath(nodes: unknown, note: SceneReviewNote, paths?: Map<string, ScriptStep[]>): string {
  const places = new Set([note.node_id, ...note.related.map((passage) => passage.node_id)])
  return places.size <= 1 ? reviewPlace(nodes, note, paths).path : REVIEW_LABELS.places(places.size)
}

function sceneId(): string | null {
  const state = useGraphStore.getState()
  return state.dialogueMetadata?.filename || state.documentId || null
}

const RETRY_FRAMES = 20

/** Rejoue `attempt` à chaque image jusqu'à ce qu'il réussisse, `RETRY_FRAMES` fois au plus. */
function retryFrames(attempt: () => boolean, onGiveUp?: () => void): void {
  let tries = 0
  const step = () => {
    if (attempt()) return
    if (++tries < RETRY_FRAMES) requestAnimationFrame(step)
    else onGiveUp?.()
  }
  step()
}

/** Valeur d'attribut citée dans un sélecteur (`CSS.escape` manque à jsdom). */
const attr = (value: string) => value.replace(/["\\]/g, '\\$&')

/** Le passage souligné du Script, une fois son bloc rendu, est amené au centre de la vue. */
function scrollToMark(passage: SceneReviewPassage, noteId: string | undefined): void {
  if (!noteId) return
  retryFrames(() => {
    const block = document.querySelector(
      `[data-testid="script-view"] article[data-block="${attr(passage.node_id)}"]`,
    )
    const mark = block?.querySelector<HTMLElement>(`[data-review-note="${attr(noteId)}"]`)
    if (!mark) return false
    mark.scrollIntoView?.({ block: 'center' })
    return true
  })
}

/** Amène le passage en vue : bloc du Script (chemin le plus court s'il n'est pas lu), sinon carte du graphe. */
export function revealPassage(passage: SceneReviewPassage, view: SceneView | undefined, noteId?: string): void {
  const scene = sceneId()
  const nodes = documentNodes()
  const steps = shortestScriptPaths(nodes).get(passage.node_id)
  if (view === 'script' && scene && steps) {
    const paths = useScriptPathStore.getState()
    const reading = resolveScriptPath(nodes, readScriptPath(scene))
    if (!reading.blocks.some((block) => block.node.id === passage.node_id)) paths.setPath(scene, steps)
    paths.requestScrollTo(scene, passage.node_id)
    scrollToMark(passage, noteId ?? (passage as Partial<SceneReviewNote>).id)
    return
  }
  useGraphStore.getState().jumpToNode(passage.node_id)
  useGraphViewStore.getState().requestRevealGraph()
}

type FieldEntry = NonNullable<ReturnType<typeof rewriteFieldFor>>

/**
 * Essaie `act` sur le champ du passage jusqu'à ce qu'il soit monté (bloc amené en vue, graphe
 * révélé). Sans champ après les essais (graphe : carte sous le palier « écrire »), on repasse par
 * le Script, qui a toujours le champ du bloc.
 */
function onField(passage: SceneReviewNote, view: SceneView | undefined, act: (entry: FieldEntry) => boolean): void {
  const attempt = () => {
    const entry = rewriteFieldFor(passage.node_id, passage.field, passage.choice_id)
    return entry !== undefined && act(entry)
  }
  retryFrames(attempt, () => {
    if (view === 'script') return
    useGraphViewStore.getState().requestScriptView()
    // La bascule pose son propre chemin : le passage se cherche une image après.
    requestAnimationFrame(() => {
      revealPassage(passage, 'script', passage.id)
      retryFrames(attempt)
    })
  })
}

/** « réécrire » : la réécriture (CTRL+K) s'ouvre sur la plage du passage. */
export function rewritePassage(note: SceneReviewNote, view: SceneView | undefined): void {
  revealPassage(note, view, note.id)
  onField(note, view, (entry) => entry.openRange(note.start, note.end))
}

/** « corriger » : le champ s'ouvre, le passage sélectionné. */
export function correctPassage(note: SceneReviewNote, view: SceneView | undefined): void {
  revealPassage(note, view, note.id)
  onField(note, view, (entry) => entry.editRange?.(note.start, note.end) ?? false)
}
