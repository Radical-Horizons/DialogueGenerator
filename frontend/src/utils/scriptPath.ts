/**
 * Vue Script (story 20.6, lot A ; board `Main`) : chemin suivi depuis l'ouverture, états mono
 * des réponses (README § 6), fil d'Ariane et compteurs de la scène. Tout se lit dans
 * `document.nodes` ; le chemin est un état d'interface, jamais écrit dans le document.
 */
import {
  choiceHasNonemptyTest,
  countExpandedBatchNodesForChoices,
  countOpenTestOutcomes,
  INTENDED_END_LABEL,
  isIntendedEnd,
  isOpenTarget,
} from './graphChoiceLabels'
import { TEST_RESULT_EDGE_CONFIG } from './graphEdgeBuilders'
import { countWords, readingMinutes } from './sceneWordCount'
import { mechanicChipItems, type MechanicChipItem, type TextCardChoice } from './textCardLayout'

export interface ScriptChoice {
  text?: string
  targetNode?: string | null
  test?: unknown
  testCriticalFailureNode?: string | null
  testFailureNode?: string | null
  testSuccessNode?: string | null
  testCriticalSuccessNode?: string | null
  intendedEnd?: boolean
  traitRequirements?: Array<{ trait?: string; minValue?: number }>
  respectDelta?: number | null
  influenceDelta?: number | null
  [key: string]: unknown
}

export interface ScriptNode {
  id: string
  speaker?: string
  line?: string
  title?: string
  displayName?: string
  status?: string
  nextNode?: string | null
  choices?: ScriptChoice[]
  [key: string]: unknown
}

/** Rang d'une issue dans `TEST_RESULT_EDGE_CONFIG` : É. CRIT, ÉCHEC, RÉUSSITE, R. CRIT. */
export type ScriptOutcome = 0 | 1 | 2 | 3

export interface ScriptStep {
  choiceIndex: number
  outcome?: ScriptOutcome
  /**
   * Réplique déjà lue où la partie a joué cette réponse. Sans elle, l'étape a été choisie pour la
   * suite : un renvoi vers cette réplique, posé depuis, ne la reprend pas.
   */
  revisits?: string
}

export const SCRIPT_OUTCOME_LABELS = ['É. CRIT', 'ÉCHEC', 'RÉUSSITE', 'R. CRIT'] as const
export const DEFAULT_SCRIPT_OUTCOME: ScriptOutcome = 2
export const OPENING_NODE_ID = 'START'

export function isScriptOutcome(value: unknown): value is ScriptOutcome {
  return value === 0 || value === 1 || value === 2 || value === 3
}

export function outcomeField(outcome: ScriptOutcome) {
  return TEST_RESULT_EDGE_CONFIG[outcome].field
}

export function outcomeHandle(outcome: ScriptOutcome): string {
  return TEST_RESULT_EDGE_CONFIG[outcome].handleId
}

export const pad2 = (value: number): string => String(value).padStart(2, '0')

const hasText = (value: unknown): boolean => typeof value === 'string' && value.trim() !== ''

/**
 * La réponse se suit par ses issues : un test et pas de `targetNode` (un choix testé n'en a
 * jamais ; s'il en garde un, c'est lui la suite, comme pour le comptage des emplacements, sauf
 * s'il désigne une réplique absente : `withoutAbsentTargets`).
 */
export function choiceIsTested(choice: ScriptChoice): boolean {
  return choiceHasNonemptyTest(choice) && isOpenTarget(choice.targetNode)
}

export function choiceIsEmpty(choice: ScriptChoice): boolean {
  return !hasText(choice.text)
}

export interface ChoiceState {
  label: string
  /** `pend` (▲ RÉPONSE VIDE) ; les autres états sont neutres. */
  pending: boolean
  /** Fin voulue (story 20.8 lot B) : la puce « ■ FIN » prend la place de « SUITE À ÉCRIRE ». */
  intendedEnd?: boolean
}

/** État mono d'une réponse ; `RÉPONSE VIDE` prime sur tout le reste. */
export function choiceState(choice: ScriptChoice): ChoiceState {
  if (choiceIsEmpty(choice)) return { label: '▲ RÉPONSE VIDE', pending: true }
  if (isIntendedEnd(choice)) return { label: INTENDED_END_LABEL, pending: false, intendedEnd: true }
  if (choiceIsTested(choice)) {
    const written = TEST_RESULT_EDGE_CONFIG.length - countOpenTestOutcomes(choice)
    if (written === 0) return { label: '4 ISSUES · À ÉCRIRE', pending: false }
    return { label: `4 ISSUES · ${written} ${written > 1 ? 'ÉCRITES' : 'ÉCRITE'}`, pending: false }
  }
  return { label: isOpenTarget(choice.targetNode) ? 'SUITE À ÉCRIRE' : 'SUITE ÉCRITE', pending: false }
}

export function scriptChoiceChipItems(choice: ScriptChoice): MechanicChipItem[] {
  return mechanicChipItems(choice as TextCardChoice).map((item) => ({
    ...item,
    label: item.label.toUpperCase().replace(/-(?=\d)/g, '−'),
  }))
}

/** Puces mécaniques en mono capitales, signe moins typographique ; « ■ FIN » a sa place à part. */
export function scriptChoiceChips(choice: ScriptChoice): string[] {
  return scriptChoiceChipItems(choice).map((item) => item.label)
}

/**
 * Ce que le Script montre d'une réplique sans titre : son `displayName`, qui se reprend en
 * ouvrant le champ du titre, sinon un libellé qui ne s'écrit pas (« Ouverture », « Sans titre »).
 */
export function scriptTitleFallback(node: Pick<ScriptNode, 'id' | 'displayName'>): {
  text: string
  placeholder: string
} {
  if (node.id === OPENING_NODE_ID) return { text: '', placeholder: 'Ouverture' }
  return {
    text: hasText(node.displayName) ? (node.displayName as string).trim() : '',
    placeholder: 'Sans titre',
  }
}

/** Titre de la réplique ; l'ouverture sans titre s'appelle « Ouverture ». */
export function scriptNodeTitle(node: Pick<ScriptNode, 'id' | 'title' | 'displayName'>): string {
  if (hasText(node.title)) return (node.title as string).trim()
  const fallback = scriptTitleFallback(node)
  return fallback.text || fallback.placeholder
}

export function readNodes(raw: unknown): ScriptNode[] {
  if (!Array.isArray(raw)) return []
  return raw.filter(
    (node): node is ScriptNode =>
      Boolean(node) && typeof node === 'object' && typeof (node as { id?: unknown }).id === 'string',
  )
}

/**
 * Réplique d'ouverture : `START`, sinon la première de la scène. Même règle que Santé côté serveur
 * (`_resolve_graph_entry_node_id`) : Script, Jouer et diagnostics partent du même endroit.
 */
export function openingNode<T extends { id: string; type?: unknown }>(nodes: readonly T[]): T | undefined {
  return (
    nodes.find((node) => node.id === OPENING_NODE_ID) ??
    nodes.find((node) => node.id !== 'END' && node.type !== 'testNode')
  )
}

/**
 * Réponses telles qu'elles se suivent. Une réponse testée n'y garde pas une cible absente : elle se
 * suit par ses issues, celles qu'écrit une génération (miroir : `_script_nodes` du serveur).
 * Rend le même tableau quand rien ne change.
 */
export function withoutAbsentTargets(choices: ScriptChoice[], ids: ReadonlySet<string>): ScriptChoice[] {
  const keepsAbsentTarget = (choice: ScriptChoice | null): boolean =>
    choice !== null && !!choice.targetNode && choiceHasNonemptyTest(choice) && !ids.has(choice.targetNode)
  if (!choices.some(keepsAbsentTarget)) return choices
  return choices.map((choice) => (keepsAbsentTarget(choice) ? { ...choice, targetNode: undefined } : choice))
}

/** Nœuds dont se lisent chemins et emplacements (`withoutAbsentTargets`). */
function readPathNodes(raw: unknown): ScriptNode[] {
  const nodes = readNodes(raw)
  const ids = new Set(nodes.map((node) => node.id))
  return nodes.map((node) => {
    if (!Array.isArray(node.choices)) return node
    const choices = withoutAbsentTargets(node.choices, ids)
    return choices === node.choices ? node : { ...node, choices }
  })
}

function choicesOf(node: ScriptNode): ScriptChoice[] {
  return Array.isArray(node.choices) ? node.choices.filter((c) => c && typeof c === 'object') : []
}

export interface ScriptBlock {
  node: ScriptNode
  title: string
  /** « RÉPONSE 01 · RÉUSSITE » au-dessus du bloc ; `null` pour l'ouverture. */
  link: string | null
  /** Rang de l'étape du chemin que ce bloc consomme ; `null` sans réponses. */
  stepIndex: number | null
  /** Réponse (et issue) suivie ; `null` sans réponses. */
  step: ScriptStep | null
  /** Déjà lue plus haut : le chemin y repasse, la vue la rappelle sans la redérouler. */
  revisited: boolean
}

/** Ce qui suit le dernier bloc du chemin. */
export type ScriptEnding =
  | {
      kind: 'slot'
      /** « RÉPONSE 01 · RÉUSSITE » ou « RÉPLIQUE » (suite d'une réplique sans réponses). */
      link: string
      parentNodeId: string
      /** `null` : suite directe (`nextNode`) d'une réplique sans réponses. */
      choiceIndex: number | null
      outcome: ScriptOutcome | null
      /** Locuteur attendu : celui du bloc parent. */
      speaker: string
    }
  | { kind: 'return'; link: string; targetId: string; title: string }
  | { kind: 'none' }

export interface ScriptReading {
  blocks: ScriptBlock[]
  ending: ScriptEnding
  /** Chemin effectivement suivi, valeurs par défaut comprises. */
  steps: ScriptStep[]
  /** Fil d'Ariane : `START › 01 › RÉUSSITE › 01`. */
  crumbs: string[]
}

function validStep(saved: ScriptStep | undefined, choices: ScriptChoice[]): ScriptStep | null {
  if (!saved || !Number.isInteger(saved.choiceIndex)) return null
  const choice = choices[saved.choiceIndex]
  if (!choice) return null
  const tested = choiceIsTested(choice)
  if (saved.outcome !== undefined && (!tested || !isScriptOutcome(saved.outcome))) return null
  return tested
    ? { choiceIndex: saved.choiceIndex, outcome: saved.outcome ?? DEFAULT_SCRIPT_OUTCOME }
    : { choiceIndex: saved.choiceIndex }
}

function defaultStep(choices: ScriptChoice[]): ScriptStep {
  return choiceIsTested(choices[0]) ? { choiceIndex: 0, outcome: DEFAULT_SCRIPT_OUTCOME } : { choiceIndex: 0 }
}

export function stepLink(step: ScriptStep): string {
  const base = `RÉPONSE ${pad2(step.choiceIndex + 1)}`
  return step.outcome === undefined ? base : `${base} · ${SCRIPT_OUTCOME_LABELS[step.outcome]}`
}

/** La partie a-t-elle rejoué depuis `from` ? Les répliques sans réponses se traversent seules. */
function playedAgain(from: ScriptNode, byId: Map<string, ScriptNode>, saved: ScriptStep | undefined): boolean {
  const crossed = new Set<string>()
  let node: ScriptNode | undefined = from
  while (node && !crossed.has(node.id)) {
    crossed.add(node.id)
    const choices = choicesOf(node)
    if (choices.length > 0) return saved?.revisits === node.id && validStep(saved, choices) !== null
    node = byId.get(node.nextNode ?? '')
  }
  return false
}

/**
 * Déroule le chemin depuis l'ouverture. Sans étape gardée : réponse 01, issue RÉUSSITE. Une
 * étape gardée devenue invalide tronque le chemin gardé là (la suite reprend par défaut). Un renvoi
 * vers une réplique déjà lue finit la lecture, sauf si la partie y a rejoué une réponse
 * (`ScriptStep.revisits`) : jouée au-delà, elle se lit en entier.
 */
export function resolveScriptPath(rawNodes: unknown, saved: readonly ScriptStep[] = []): ScriptReading {
  const nodes = readPathNodes(rawNodes)
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const start = openingNode(nodes)
  const blocks: ScriptBlock[] = []
  const steps: ScriptStep[] = []
  if (!start) return { blocks, ending: { kind: 'none' }, steps, crumbs: [] }

  const crumbs = [start.id]
  const shown = new Set<string>()
  let savedValid = true
  let node: ScriptNode = start
  let link: string | null = null
  const stopsAt = (target: ScriptNode): boolean =>
    shown.has(target.id) && !(savedValid && playedAgain(target, byId, saved[steps.length]))

  for (;;) {
    const revisited = shown.has(node.id)
    shown.add(node.id)
    const choices = choicesOf(node)
    const title = scriptNodeTitle(node)

    if (choices.length === 0) {
      blocks.push({ node, title, link, stepIndex: null, step: null, revisited })
      const next = typeof node.nextNode === 'string' ? node.nextNode : null
      if (!next || isOpenTarget(next)) return { blocks, ending: { kind: 'none' }, steps, crumbs }
      const target = byId.get(next)
      if (!target) {
        return {
          blocks,
          ending: { kind: 'slot', link: 'RÉPLIQUE', parentNodeId: node.id, choiceIndex: null, outcome: null, speaker: node.speaker ?? '' },
          steps,
          crumbs,
        }
      }
      if (stopsAt(target)) {
        return { blocks, ending: { kind: 'return', link: 'SUITE', targetId: target.id, title: scriptNodeTitle(target) }, steps, crumbs }
      }
      link = 'SUITE'
      node = target
      continue
    }

    const stepIndex = steps.length
    let step = savedValid ? validStep(saved[stepIndex], choices) : null
    if (!step) {
      savedValid = false
      step = defaultStep(choices)
    }
    if (revisited) step.revisits = node.id
    steps.push(step)
    blocks.push({ node, title, link, stepIndex, step, revisited })

    const choice = choices[step.choiceIndex]
    crumbs.push(pad2(step.choiceIndex + 1))
    if (step.outcome !== undefined) crumbs.push(SCRIPT_OUTCOME_LABELS[step.outcome])
    link = stepLink(step)

    const target = step.outcome !== undefined ? choice[outcomeField(step.outcome)] : choice.targetNode
    const targetNode = typeof target === 'string' && !isOpenTarget(target) ? byId.get(target) : undefined
    // Fin voulue : la lecture s'arrête là, aucune suite à écrire.
    if (!targetNode && step.outcome === undefined && isIntendedEnd(choice)) {
      return { blocks, ending: { kind: 'none' }, steps, crumbs }
    }
    if (!targetNode) {
      return {
        blocks,
        ending: {
          kind: 'slot',
          link,
          parentNodeId: node.id,
          choiceIndex: step.choiceIndex,
          outcome: step.outcome ?? null,
          speaker: node.speaker ?? '',
        },
        steps,
        crumbs,
      }
    }
    if (stopsAt(targetNode)) {
      return { blocks, ending: { kind: 'return', link, targetId: targetNode.id, title: scriptNodeTitle(targetNode) }, steps, crumbs }
    }
    node = targetNode
  }
}

/**
 * Nouveau chemin quand on suit la réponse `choiceIndex` (et l'issue) du bloc `stepIndex`. Suivre
 * ce qui l'est déjà ne change rien : le chemin en dessous reste.
 */
export function followStep(
  steps: readonly ScriptStep[],
  stepIndex: number,
  choiceIndex: number,
  outcome?: ScriptOutcome,
): ScriptStep[] {
  const current = steps[stepIndex]
  if (current && current.choiceIndex === choiceIndex && (outcome === undefined || outcome === current.outcome)) {
    return [...steps]
  }
  const next = steps.slice(0, stepIndex)
  next.push(outcome === undefined ? { choiceIndex } : { choiceIndex, outcome })
  return next
}

/**
 * Chemin gardé après la suppression de la réponse `removedIndex` du bloc `nodeId` (18.6 lot B) :
 * les étapes rangent un index, qui glisserait sinon sur la réponse voisine. Réponse suivie retirée :
 * le chemin s'arrête à ce bloc ; réponse suivie plus bas : son index recule d'un cran, à chaque
 * passage par la réplique. `null` : la suppression ne touche aucune réponse suivie.
 * `rawNodesBefore` : les nœuds du document **avant** la suppression.
 */
export function pathAfterChoiceRemoved(
  rawNodesBefore: unknown,
  saved: readonly ScriptStep[],
  nodeId: string,
  removedIndex: number,
): ScriptStep[] | null {
  const { blocks, steps } = resolveScriptPath(rawNodesBefore, saved)
  const next = [...steps]
  let shifted = false
  for (const { node, stepIndex, step } of blocks) {
    if (node.id !== nodeId || stepIndex === null || !step) continue
    if (step.choiceIndex === removedIndex) return next.slice(0, stepIndex)
    if (step.choiceIndex < removedIndex) continue
    next[stepIndex] = { ...step, choiceIndex: step.choiceIndex - 1 }
    shifted = true
  }
  return shifted ? next : null
}

export interface ScriptCounters {
  /** Répliques écrites, comme au classeur (`count_replies`) : une réplique vide n'en est pas une. */
  replies: number
  words: number
  minutes: number
  /** Emplacements de suite : une issue sans suite compte 1, une réponse sans suite compte 1, une fin voulue 0. */
  openSlots: number
  emptyResponses: number
}

type NodeCounters = Pick<ScriptCounters, 'words' | 'openSlots' | 'emptyResponses'>

/** Par nœud du document, remplacé à chaque modification : une frappe ne recompte que sa réplique. */
const countersByNode = new WeakMap<ScriptNode, NodeCounters>()

/** Part d'une réplique dans les compteurs ; elle ne dépend d'aucun autre nœud. */
function nodeCounters(node: ScriptNode): NodeCounters {
  const known = countersByNode.get(node)
  if (known) return known
  const choices = choicesOf(node)
  const counters: NodeCounters = {
    words: countWords(node.line),
    openSlots: countExpandedBatchNodesForChoices(choices),
    emptyResponses: 0,
  }
  for (const choice of choices) {
    counters.words += countWords(choice.text)
    if (choiceIsEmpty(choice)) counters.emptyResponses += 1
  }
  countersByNode.set(node, counters)
  return counters
}

/** Compteurs du fil, en une passe sur `document.nodes`. */
export function scriptCounters(rawNodes: unknown): ScriptCounters {
  const nodes = readNodes(rawNodes)
  let replies = 0
  let words = 0
  let openSlots = 0
  let emptyResponses = 0
  for (const node of nodes) {
    const counters = nodeCounters(node)
    if (node.line?.trim()) replies += 1
    words += counters.words
    openSlots += counters.openSlots
    emptyResponses += counters.emptyResponses
  }
  return { replies, words, minutes: readingMinutes(words), openSlots, emptyResponses }
}

/** Milliers séparés par une espace, comme « 3 887 » du board. */
export function groupThousands(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
}

/** Suite vide atteignable depuis l'ouverture, avec le plus court chemin qui y mène. */
export interface ScriptOpenSlot {
  parentNodeId: string
  choiceIndex: number
  outcome: ScriptOutcome | null
  /** Chemin qui fait finir la lecture sur cette suite. */
  steps: ScriptStep[]
}

export function scriptSlotKey(slot: { parentNodeId: string; choiceIndex: number | null; outcome: ScriptOutcome | null }): string {
  return `${slot.parentNodeId}|${slot.choiceIndex ?? '-'}|${slot.outcome ?? '-'}`
}

/** Clé de la suite qui termine la lecture, `null` si elle finit autrement. */
export function endingSlotKey(ending: ScriptEnding): string | null {
  if (ending.kind !== 'slot' || ending.choiceIndex === null) return null
  return scriptSlotKey(ending)
}

/**
 * Plus court chemin de l'ouverture à chaque réplique atteignable, en largeur : par profondeur,
 * puis réponses dans l'ordre, puis issues É. CRIT → R. CRIT ; une réplique sans réponses mène à
 * son `nextNode` sans étape. Ordre d'insertion = ordre de découverte. Absente de la table : la
 * réplique n'est jamais atteinte.
 */
export function shortestScriptPaths(rawNodes: unknown): Map<string, ScriptStep[]> {
  const nodes = readPathNodes(rawNodes)
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const start = openingNode(nodes)
  const paths = new Map<string, ScriptStep[]>()
  if (!start) return paths
  paths.set(start.id, [])
  const queue: ScriptNode[] = [start]
  const reach = (targetId: unknown, steps: ScriptStep[]) => {
    if (typeof targetId !== 'string' || isOpenTarget(targetId)) return
    const target = byId.get(targetId)
    if (!target || paths.has(target.id)) return
    paths.set(target.id, steps)
    queue.push(target)
  }
  for (let head = 0; head < queue.length; head += 1) {
    const node = queue[head]
    const base = paths.get(node.id) as ScriptStep[]
    const choices = choicesOf(node)
    if (choices.length === 0) {
      reach(node.nextNode, base)
      continue
    }
    choices.forEach((choice, choiceIndex) => {
      if (choiceIsTested(choice)) {
        TEST_RESULT_EDGE_CONFIG.forEach((_, rank) => {
          const outcome = rank as ScriptOutcome
          reach(choice[outcomeField(outcome)], [...base, { choiceIndex, outcome }])
        })
        return
      }
      reach(choice.targetNode, [...base, { choiceIndex }])
    })
  }
  return paths
}

/**
 * Suites vides atteignables depuis l'ouverture, en largeur : par profondeur, puis réponses dans
 * l'ordre, puis issues É. CRIT → R. CRIT. Les suites directes (`nextNode`) n'en sont pas, ni une
 * réponse en fin voulue.
 */
export function listOpenSlots(rawNodes: unknown): ScriptOpenSlot[] {
  const nodes = readPathNodes(rawNodes)
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const leadsSomewhere = (targetId: unknown): boolean =>
    typeof targetId === 'string' && !isOpenTarget(targetId) && byId.has(targetId)
  const slots: ScriptOpenSlot[] = []
  for (const [nodeId, base] of shortestScriptPaths(nodes)) {
    const node = byId.get(nodeId) as ScriptNode
    choicesOf(node).forEach((choice, choiceIndex) => {
      if (choiceIsTested(choice)) {
        TEST_RESULT_EDGE_CONFIG.forEach((_, rank) => {
          const outcome = rank as ScriptOutcome
          if (!leadsSomewhere(choice[outcomeField(outcome)])) {
            slots.push({ parentNodeId: node.id, choiceIndex, outcome, steps: [...base, { choiceIndex, outcome }] })
          }
        })
        return
      }
      if (!leadsSomewhere(choice.targetNode) && !isIntendedEnd(choice)) {
        slots.push({ parentNodeId: node.id, choiceIndex, outcome: null, steps: [...base, { choiceIndex }] })
      }
    })
  }
  return slots
}

/**
 * Suite vide suivante (ou précédente) après celle qui termine la lecture ; sans elle, la
 * première (ou la dernière). Boucle aux extrémités. `null` sans suite atteignable.
 */
export function nextOpenSlot(
  slots: readonly ScriptOpenSlot[],
  currentKey: string | null,
  backwards = false,
): { slot: ScriptOpenSlot; rank: number } | null {
  if (slots.length === 0) return null
  const current = currentKey === null ? -1 : slots.findIndex((slot) => scriptSlotKey(slot) === currentKey)
  let index: number
  if (current < 0) index = backwards ? slots.length - 1 : 0
  else index = (current + (backwards ? slots.length - 1 : 1)) % slots.length
  return { slot: slots[index], rank: index + 1 }
}
