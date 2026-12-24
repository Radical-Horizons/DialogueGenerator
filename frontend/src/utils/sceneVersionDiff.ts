/**
 * Ce qui a changé dans une scène depuis une version (story 10.5, board `Versions`) : répliques
 * ajoutées, retirées, modifiées, puis ce qui n'est pas une réplique (« aussi modifié »). Les deux
 * côtés passent par la même conversion (`versionSavePayload`) : la normalisation du chargement ne
 * paraît jamais comme un changement.
 */
import { isIntendedEnd, isOpenTarget } from './graphChoiceLabels'
import { TEST_RESULT_EDGE_CONFIG } from './graphEdgeBuilders'
import { sameJson } from './sameJson'
import { readNodes, scriptNodeTitle, SCRIPT_OUTCOME_LABELS, type ScriptChoice, type ScriptNode } from './scriptPath'

export interface ComparableScene {
  document: Record<string, unknown>
  scene: Record<string, unknown> | null
  /** Positions enregistrées, par réplique ; une réplique sans position ne se compare pas. */
  positions: Record<string, { x: number; y: number }>
  intentionalCycles: readonly string[]
}

export type ReplyChangePart = 'reply' | 'choices' | 'links' | 'mechanics'

/** Un texte avant et après, à montrer mot à mot. */
export interface TextChange {
  label: string
  before: string
  after: string
}

export interface ModifiedReply {
  id: string
  title: string
  line: string
  parts: ReplyChangePart[]
  /** Réplique changée : son texte avant et après ; `null` si seul le reste a changé. */
  lineChange: { before: string; after: string } | null
  /** Titre, locuteur, réponses, liens et mécaniques. */
  details: TextChange[]
}

export interface SceneVersionDiff {
  added: ScriptNode[]
  removed: ScriptNode[]
  modified: ModifiedReply[]
  /** Titre, fiche, flags, positions, boucles : libellés prêts à joindre. */
  also: string[]
  /** Rien, pas même un détail que la liste ne nomme pas, n'a changé. */
  identical: boolean
}

const CHOICE_MECHANICS: ReadonlyArray<[field: string, label: string]> = [
  ['test', 'test'],
  ['skillCheck', 'test'],
  ['traitRequirements', 'trait requis'],
  ['condition', 'condition'],
  ['visibilityConditions', 'condition'],
  ['choiceEffects', 'effets'],
  ['influenceDelta', 'influence'],
  ['influenceThreshold', 'influence'],
  ['allowInfluenceForcing', 'influence'],
  ['respectDelta', 'respect'],
  ['effortCost', 'effort'],
]

const NODE_MECHANICS: ReadonlyArray<[field: string, label: string]> = [
  ['consequences', 'flag posé'],
  ['visibilityConditions', 'condition'],
  ['test', 'test'],
  ['isLongRest', 'repos long'],
  ['startState', 'état de départ'],
  ['cutsceneMode', 'cinématique'],
  ['cutsceneImageId', 'cinématique'],
  ['cutsceneId', 'cinématique'],
  ['exitCutsceneMode', 'cinématique'],
]

/** Champs de la fiche nommés à part ; le reste est le contexte envoyé au modèle. */
const SHEET_FIELDS: ReadonlyArray<[field: string, label: string]> = [
  ['brief', 'brief de la fiche de scène'],
  ['npcs', 'PNJ de la fiche de scène'],
  ['pc', 'PJ de la fiche de scène'],
  ['place', 'lieu de la fiche de scène'],
  ['tones', 'tons'],
  ['authorProfileId', 'profil d’auteur'],
  ['linkedEntries', 'fiches liées'],
]

const text = (value: unknown) => (typeof value === 'string' ? value : '')
const choicesOf = (node: ScriptNode): ScriptChoice[] => (Array.isArray(node.choices) ? node.choices : [])
const choiceKey = (choice: ScriptChoice, index: number) => text(choice.choiceId) || `#${index}`

function changedLabels(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  fields: ReadonlyArray<[string, string]>,
): string[] {
  const labels = fields.filter(([field]) => !sameJson(before[field], after[field])).map(([, label]) => label)
  return [...new Set(labels)]
}

function linkChanges(
  label: string,
  before: ScriptChoice,
  after: ScriptChoice,
  titleBefore: (id: unknown) => string,
  titleAfter: (id: unknown) => string,
): TextChange[] {
  const changes: TextChange[] = []
  const compare = (name: string, from: string | null | undefined, to: string | null | undefined) => {
    const source = isOpenTarget(from) ? null : from
    const target = isOpenTarget(to) ? null : to
    if (source !== target) changes.push({ label: name, before: titleBefore(source), after: titleAfter(target) })
  }
  compare(`Lien · ${label}`, before.targetNode, after.targetNode)
  TEST_RESULT_EDGE_CONFIG.forEach(({ field }, rank) => {
    const outcome = SCRIPT_OUTCOME_LABELS[rank]
    compare(`Lien · ${label} · ${outcome}`, before[field], after[field])
  })
  if (isIntendedEnd(before) !== isIntendedEnd(after)) {
    changes.push({
      label: `Lien · ${label}`,
      before: isIntendedEnd(before) ? 'fin voulue' : 'à écrire',
      after: isIntendedEnd(after) ? 'fin voulue' : 'à écrire',
    })
  }
  return changes
}

function compareReply(
  before: ScriptNode,
  after: ScriptNode,
  titleBefore: (id: unknown) => string,
  titleAfter: (id: unknown) => string,
): ModifiedReply | null {
  const parts = new Set<ReplyChangePart>()
  const details: TextChange[] = []
  const lineChange =
    text(before.line) !== text(after.line) ? { before: text(before.line), after: text(after.line) } : null
  if (lineChange) parts.add('reply')
  for (const [field, label] of [
    ['title', 'Titre'],
    ['speaker', 'Locuteur'],
  ] as const) {
    if (text(before[field]) === text(after[field])) continue
    parts.add('reply')
    details.push({ label, before: text(before[field]), after: text(after[field]) })
  }

  const choicesBefore = choicesOf(before)
  const choicesAfter = choicesOf(after)
  const afterByKey = new Map(choicesAfter.map((choice, index) => [choiceKey(choice, index), { choice, index }]))
  const keysBefore = new Set(choicesBefore.map(choiceKey))
  const mechanics = new Set(changedLabels(before, after, NODE_MECHANICS))
  choicesBefore.forEach((choice, index) => {
    const match = afterByKey.get(choiceKey(choice, index))
    const label = `réponse ${index + 1}`
    if (!match) {
      parts.add('choices')
      details.push({ label: `Réponse ${index + 1} retirée`, before: text(choice.text), after: '' })
      return
    }
    if (text(choice.text) !== text(match.choice.text)) {
      parts.add('choices')
      details.push({ label: `Réponse ${match.index + 1}`, before: text(choice.text), after: text(match.choice.text) })
    }
    const links = linkChanges(label, choice, match.choice, titleBefore, titleAfter)
    if (links.length > 0) parts.add('links')
    details.push(...links)
    for (const name of changedLabels(choice, match.choice, CHOICE_MECHANICS)) mechanics.add(name)
    if (text(choice.test) !== text(match.choice.test)) {
      details.push({ label: `Test · ${label}`, before: text(choice.test), after: text(match.choice.test) })
    }
  })
  choicesAfter.forEach((choice, index) => {
    if (keysBefore.has(choiceKey(choice, index))) return
    parts.add('choices')
    details.push({ label: `Réponse ${index + 1} ajoutée`, before: '', after: text(choice.text) })
  })
  const kept = choicesAfter.map(choiceKey).filter((key) => keysBefore.has(key))
  const keptBefore = choicesBefore.map(choiceKey).filter((key) => afterByKey.has(key))
  if (kept.join('|') !== keptBefore.join('|')) parts.add('choices')

  const nextBefore = isOpenTarget(before.nextNode) ? null : before.nextNode
  const nextAfter = isOpenTarget(after.nextNode) ? null : after.nextNode
  if (nextBefore !== nextAfter) {
    parts.add('links')
    details.push({ label: 'Lien · suite', before: titleBefore(nextBefore), after: titleAfter(nextAfter) })
  }

  const unshown = [...mechanics].filter((name) => !(name === 'test' && details.some((d) => d.label.startsWith('Test ·'))))
  if (mechanics.size > 0) parts.add('mechanics')
  if (unshown.length > 0) details.push({ label: `Mécaniques changées : ${unshown.join(', ')}`, before: '', after: '' })

  if (parts.size === 0) return null
  const order: ReplyChangePart[] = ['reply', 'choices', 'links', 'mechanics']
  return {
    id: after.id,
    title: scriptNodeTitle(after),
    line: text(after.line),
    parts: order.filter((part) => parts.has(part)),
    lineChange,
    details,
  }
}

function sheetChanges(before: Record<string, unknown> | null, after: Record<string, unknown> | null): string[] {
  const left = before ?? {}
  const right = after ?? {}
  const empty = (value: unknown) => value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)
  const differs = (field: string) => !(empty(left[field]) && empty(right[field])) && !sameJson(left[field], right[field])
  const known = new Set(SHEET_FIELDS.map(([field]) => field))
  const labels = SHEET_FIELDS.filter(([field]) => differs(field)).map(([, label]) => label)
  const others = new Set([...Object.keys(left), ...Object.keys(right)])
  const context = [...others].some((field) => !known.has(field) && field !== 'castDeduced' && differs(field))
  return context ? [...labels, 'contexte de la scène'] : labels
}

const POSITION_TOLERANCE_PX = 1

function positionsChanged(before: ComparableScene['positions'], after: ComparableScene['positions'], ids: Set<string>): boolean {
  return [...ids].some((id) => {
    const from = before[id]
    const to = after[id]
    if (!from || !to) return false
    return Math.abs(from.x - to.x) > POSITION_TOLERANCE_PX || Math.abs(from.y - to.y) > POSITION_TOLERANCE_PX
  })
}

export function diffSceneVersion(before: ComparableScene, after: ComparableScene): SceneVersionDiff {
  const nodesBefore = readNodes(before.document.nodes)
  const nodesAfter = readNodes(after.document.nodes)
  const byIdBefore = new Map(nodesBefore.map((node) => [node.id, node]))
  const byIdAfter = new Map(nodesAfter.map((node) => [node.id, node]))
  const titleIn = (nodes: Map<string, ScriptNode>) => (id: unknown) => {
    if (typeof id !== 'string') return 'à écrire'
    const node = nodes.get(id)
    return node ? scriptNodeTitle(node) : id
  }
  const titleBefore = titleIn(byIdBefore)
  const titleAfter = titleIn(byIdAfter)

  const modified: ModifiedReply[] = []
  const common = new Set<string>()
  for (const node of nodesAfter) {
    const previous = byIdBefore.get(node.id)
    if (!previous) continue
    common.add(node.id)
    const change = compareReply(previous, node, titleBefore, titleAfter)
    if (change) modified.push(change)
  }

  const also: string[] = []
  if (text(before.document.title).trim() !== text(after.document.title).trim()) also.push('titre de la scène')
  also.push(...sheetChanges(before.scene, after.scene))
  if (!sameJson(before.document.dialogueFlags ?? [], after.document.dialogueFlags ?? [])) also.push('flags du dialogue')
  const tagsChanged = [...common].some((id) => text(byIdBefore.get(id)?.tag) !== text(byIdAfter.get(id)?.tag))
  if (tagsChanged) also.push('étiquettes des répliques')
  if (positionsChanged(before.positions, after.positions, common)) also.push('positions du graphe')
  if (!sameJson([...before.intentionalCycles].sort(), [...after.intentionalCycles].sort())) also.push('boucles voulues')

  const added = nodesAfter.filter((node) => !byIdBefore.has(node.id))
  const removed = nodesBefore.filter((node) => !byIdAfter.has(node.id))
  return {
    added,
    removed,
    modified,
    also,
    identical:
      added.length === 0 &&
      removed.length === 0 &&
      modified.length === 0 &&
      also.length === 0 &&
      sameJson(before.document, after.document),
  }
}
