/**
 * Fusion à trois d'une scène, sur un conflit de révision. `before` est le dernier état que le
 * serveur nous a acquitté, `after` celui qu'il tient maintenant (l'autre version), `ours` la saisie
 * d'ici. On fusionne par réplique, puis par champ, et par `choiceId` pour les réponses.
 *
 * Trois règles : ce qui n'a changé que d'un côté est gardé ; un même champ changé des deux côtés
 * garde la saisie d'ici (l'autre texte reste dans Versions) ; une suppression ne gagne jamais sur
 * une réécriture. Fonctions pures : ce qui n'a pas changé garde son objet.
 */
import type { DialogueFlagBinding } from '../types/dialogueFlags'
import { choiceHasNonemptyTest, isIntendedEnd, isOpenTarget } from './graphChoiceLabels'
import { TEST_RESULT_EDGE_CONFIG } from './graphEdgeBuilders'
import { sameJson } from './sameJson'
import { parseSceneSheet, type SceneSheet } from './sceneSheet'
import { choiceKeyOf } from './stableChoiceId'

type Fields = Record<string, unknown>

export interface MergeableScene {
  title?: string
  /** Répliques telles que `graphToDocument` les écrit : même forme des trois côtés. */
  nodes: Fields[]
  flags: DialogueFlagBinding[]
  scene: SceneSheet | null
  /** Forme de `toPersistedLayout`. */
  layout: Fields
}

/**
 * Ce que l'autre version a changé, réduit à l'utile : l'annulation en garde un par fusion et le
 * rejoue sur ses étapes, qui datent d'avant.
 */
export interface RemoteChanges {
  before: MergeableScene
  after: MergeableScene
  /** Toutes les répliques de l'autre version, dans l'ordre : situe celles que la nôtre n'a pas. */
  order: string[]
}

export type MergedHeaderPart = 'title' | 'scene' | 'flags'

export interface MergeReport {
  /** Répliques dont un même champ a changé des deux côtés : la saisie d'ici est dans la scène. */
  collided: string[]
  /** Idem pour le titre, la fiche et les flags. */
  collidedHeader: MergedHeaderPart[]
  /** Répliques ou réponses supprimées d'un côté et réécrites de l'autre (id de la réplique) : gardées. */
  restored: string[]
}

const NODE_LINKS = new Set(['nextNode'])
const OUTCOME_LINKS: readonly string[] = TEST_RESULT_EDGE_CONFIG.map(({ field }) => field)
const CHOICE_LINKS = new Set(['targetNode', ...OUTCOME_LINKS])
const isLink = (field: string) => NODE_LINKS.has(field) || CHOICE_LINKS.has(field)

/** `status` suit la relecture d'une génération, pas le texte : il ne fait ni collision ni réécriture. */
const isContent = (field: string) => field !== 'status'

const isBlank = (value: unknown) =>
  value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)

/** Le serveur retire les champs vides en écrivant : vide et absent disent la même chose. */
function sameField(field: string, a: unknown, b: unknown): boolean {
  if (isLink(field) && isOpenTarget(a as string) && isOpenTarget(b as string)) return true
  return (isBlank(a) && isBlank(b)) || sameJson(a, b)
}

const isAbsent = (field: string, value: unknown) =>
  value === undefined || (isLink(field) && isOpenTarget(value as string))

const fieldsOf = (...records: Fields[]) => new Set(records.flatMap((record) => Object.keys(record)))

const sameFields = (a: Fields, b: Fields, skip?: string) =>
  [...fieldsOf(a, b)].every((field) => field === skip || sameField(field, a[field], b[field]))

const choicesOf = (node: Fields) => (Array.isArray(node.choices) ? (node.choices as Fields[]) : [])

function sameNode(a: Fields, b: Fields): boolean {
  const [left, right] = [choicesOf(a), choicesOf(b)]
  return (
    sameFields(a, b, 'choices') &&
    left.length === right.length &&
    left.every((choice, index) => sameFields(choice, right[index]))
  )
}

const sameNodes = (a: Fields[], b: Fields[]) =>
  a.length === b.length && a.every((node, index) => sameNode(node, b[index]))

interface MergeFieldsOptions {
  /** Champ réglé ailleurs (réponses d'une réplique). */
  skip?: string
  /** Une valeur présente l'emporte sur son absence (position, lien tombé avec sa cible). */
  presenceWins?: (field: string) => boolean
  onCollision?: () => void
}

function mergeFields(before: Fields, ours: Fields, after: Fields, options: MergeFieldsOptions = {}): Fields {
  let merged = ours
  for (const field of fieldsOf(before, after)) {
    if (field === options.skip) continue
    if (sameField(field, before[field], after[field]) || sameField(field, ours[field], after[field])) continue
    if (!sameField(field, ours[field], before[field])) {
      const present = options.presenceWins?.(field) ?? false
      if (!present || (!isAbsent(field, ours[field]) && !isAbsent(field, after[field]))) {
        if (isContent(field)) options.onCollision?.()
        continue
      }
      if (isAbsent(field, after[field])) continue
    }
    if (merged === ours) merged = { ...ours }
    if (after[field] === undefined) delete merged[field]
    else merged[field] = after[field]
  }
  return merged
}

type KeyOf = (item: Fields, index: number) => string

/** Par clé, dans l'ordre ; un id en double garde ses deux porteurs, distingués par leur rang. */
function keyed(items: readonly Fields[], keyOf: KeyOf): Map<string, Fields> {
  const byKey = new Map<string, Fields>()
  items.forEach((item, index) => {
    const id = keyOf(item, index)
    let key = id
    for (let rank = 2; byKey.has(key); rank += 1) key = `${id}\u0000${rank}`
    byKey.set(key, item)
  })
  return byKey
}

/**
 * Ordre d'ici, sauf si seul l'autre côté a déplacé quelque chose. Un élément que cet ordre ignore se
 * place après celui qui le précède de son côté, à défaut avant celui qui le suit : la première
 * réplique ouvre la scène, rien ne prend sa place sans l'avoir eue.
 */
function mergeOrder(before: string[], ours: string[], after: string[], kept: ReadonlySet<string>): string[] {
  const known = new Set(before)
  const hasMoved = (keys: string[]) => {
    const present = new Set(keys)
    return !sameJson(keys.filter((key) => known.has(key)), before.filter((key) => present.has(key)))
  }
  const [lead, other] = hasMoved(after) && !hasMoved(ours) ? [after, ours] : [ours, after]
  const order = lead.filter((key) => kept.has(key))
  const placed = new Set(order)
  other.forEach((key, index) => {
    if (!kept.has(key) || placed.has(key)) return
    const previous = other.slice(0, index).filter((neighbour) => placed.has(neighbour)).at(-1)
    const next = other.slice(index + 1).find((neighbour) => placed.has(neighbour))
    if (previous !== undefined) order.splice(order.indexOf(previous) + 1, 0, key)
    else if (next !== undefined) order.splice(order.indexOf(next), 0, key)
    else order.push(key)
    placed.add(key)
  })
  return order
}

interface MergeListsOptions {
  keyOf: KeyOf
  mergeOne: (key: string, before: Fields, ours: Fields, after: Fields) => Fields
  /** Le côté encore présent a-t-il écrit dans cet élément depuis `before` ? */
  rewritten: (before: Fields, now: Fields) => boolean
  onRestored?: (key: string) => void
  /** Ordre de l'autre version, si `afterItems` n'en porte qu'une partie. */
  afterOrder?: string[]
}

function mergeLists<T extends Fields>(
  beforeItems: readonly T[],
  oursItems: readonly T[],
  afterItems: readonly T[],
  { keyOf, mergeOne, rewritten, onRestored, afterOrder }: MergeListsOptions,
): T[] {
  const before = keyed(beforeItems, keyOf)
  const ours = keyed(oursItems, keyOf)
  const after = keyed(afterItems, keyOf)
  const merged = new Map<string, Fields>()
  for (const key of new Set([...ours.keys(), ...after.keys()])) {
    const was = before.get(key)
    const mine = ours.get(key)
    const other = after.get(key)
    if (mine && other) {
      merged.set(key, mergeOne(key, was ?? {}, mine, other))
      continue
    }
    const present = (mine ?? other)!
    if (was && !rewritten(was, present)) continue
    if (was) onRestored?.(key)
    merged.set(key, present)
  }
  const keys = mergeOrder(
    [...before.keys()],
    [...ours.keys()],
    afterOrder ?? [...after.keys()],
    new Set(merged.keys()),
  )
  const result = keys.map((key) => merged.get(key) as T)
  return result.length === oursItems.length && result.every((item, index) => item === oursItems[index])
    ? (oursItems as T[])
    : result
}

/** Un lien tombé avec sa cible n'est pas une réécriture. */
const fieldsRewritten = (before: Fields, now: Fields) =>
  [...fieldsOf(before, now)].some(
    (field) =>
      field !== 'choices' &&
      isContent(field) &&
      !sameField(field, before[field], now[field]) &&
      !(isLink(field) && isOpenTarget(now[field] as string)),
  )

function nodeRewritten(before: Fields, now: Fields): boolean {
  if (fieldsRewritten(before, now)) return true
  const known = keyed(choicesOf(before), choiceKeyOf)
  return [...keyed(choicesOf(now), choiceKeyOf)].some(([key, choice]) => {
    const was = known.get(key)
    return !was || fieldsRewritten(was, choice)
  })
}

const nodeKeyOf: KeyOf = (node) => String(node.id)

/** Chaque lien de la réplique passe par `change` ; la réplique garde son objet si rien ne bouge. */
function mapLinks(node: Fields, change: (target: unknown, field: string, choiceKey: string | null) => unknown): Fields {
  const mapHolder = (holder: Fields, fields: ReadonlySet<string>, choiceKey: string | null) => {
    let next = holder
    for (const field of fields) {
      const target = change(holder[field], field, choiceKey)
      if (target === holder[field]) continue
      if (next === holder) next = { ...holder }
      if (target === undefined) delete next[field]
      else next[field] = target
    }
    return next
  }
  const next = mapHolder(node, NODE_LINKS, null)
  const choices = choicesOf(node)
  const mapped = choices.map((choice, index) => mapHolder(choice, CHOICE_LINKS, choiceKeyOf(choice, index)))
  return mapped.every((choice, index) => choice === choices[index]) ? next : { ...next, choices: mapped }
}

const linkTargets = (node: Fields): string[] => {
  const targets: string[] = []
  mapLinks(node, (target) => {
    if (typeof target === 'string' && !isOpenTarget(target)) targets.push(target)
    return target
  })
  return targets
}

/** Répliques supprimées par `side` alors que l'autre côté y écrivait : leurs liens d'avant reviennent. */
function relinkRestored(
  before: Map<string, Fields>,
  side: readonly Fields[],
  other: Map<string, Fields>,
): readonly Fields[] {
  const present = keyed(side, nodeKeyOf)
  const restored = new Set(
    [...other]
      .filter(([key, node]) => !present.has(key) && before.has(key) && nodeRewritten(before.get(key)!, node))
      .map(([, node]) => String(node.id)),
  )
  if (restored.size === 0) return side
  return side.map((node) => {
    const was = before.get(String(node.id))
    if (!was) return node
    const formerLinks = new Map<string, unknown>()
    mapLinks(was, (target, field, choiceKey) => {
      formerLinks.set(`${choiceKey}\u0000${field}`, target)
      return target
    })
    return mapLinks(node, (target, field, choiceKey) => {
      const former = formerLinks.get(`${choiceKey}\u0000${field}`)
      return isOpenTarget(target as string) && restored.has(former as string) ? former : target
    })
  })
}

/** Où une réponse porte sa suite : testée, elle n'a pas de cible, sa suite est l'issue « Réussite ». */
const followUpOf = (choice: Fields) => (choiceHasNonemptyTest(choice) ? 'testSuccessNode' : 'targetNode')
const isFree = (choice: Fields) => isOpenTarget(choice[followUpOf(choice)] as string)

/**
 * Fusionnés champ par champ, deux côtés peuvent laisser des liens que l'éditeur ne lit pas et que
 * l'enregistrement suivant effacerait : une cible sur une réponse testée, des issues sans test. Le
 * lien va là où l'éditeur l'aurait mis (`withChoiceMechanic`) ; sans place libre, il est à relire.
 */
function settleChoiceLinks(choice: Fields, onLost: () => void): Fields {
  const unread = choiceHasNonemptyTest(choice) ? ['targetNode'] : OUTCOME_LINKS
  const stray = unread.filter((field) => choice[field] !== undefined)
  if (stray.length === 0) return choice
  const settled = { ...choice }
  const place = followUpOf(choice)
  for (const field of stray) {
    delete settled[field]
    if (isOpenTarget(choice[field] as string) || settled[place] === choice[field]) continue
    if (isFree(settled)) settled[place] = choice[field]
    else onLost()
  }
  return settled
}

/**
 * Même chose pour la suite d'une réplique, qui ne se lit plus dès qu'elle a une réponse : elle passe
 * à celle qui avait repris la suite d'avant (`addChoice`), sinon à la première encore à écrire.
 */
function settleNextNode(node: Fields, formerNext: unknown, onLost: () => void): Fields {
  const choices = choicesOf(node)
  if (choices.length === 0 || node.nextNode === undefined) return node
  const { nextNode, ...settled } = node
  const leadsTo = (target: unknown) => (choice: Fields) => choice[followUpOf(choice)] === target
  if (isOpenTarget(nextNode as string) || choices.some(leadsTo(nextNode))) return settled
  const heir =
    (isOpenTarget(formerNext as string) ? undefined : choices.find(leadsTo(formerNext))) ??
    choices.find((choice) => isFree(choice) && !isIntendedEnd(choice))
  if (!heir) {
    onLost()
    return settled
  }
  return {
    ...settled,
    choices: choices.map((choice) => (choice === heir ? { ...choice, [followUpOf(choice)]: nextNode } : choice)),
  }
}

function mergeNodes(ours: Fields[], remote: RemoteChanges, report: MergeReport): Fields[] {
  const before = keyed(remote.before.nodes, nodeKeyOf)
  const collided = new Set<string>()
  const restored = new Set<string>()
  const oursLinked = relinkRestored(before, ours, keyed(remote.after.nodes, nodeKeyOf)) as Fields[]
  const afterLinked = relinkRestored(before, remote.after.nodes, keyed(ours, nodeKeyOf)) as Fields[]
  const merged = mergeLists(remote.before.nodes, oursLinked, afterLinked, {
    keyOf: nodeKeyOf,
    rewritten: nodeRewritten,
    onRestored: (key) => restored.add(key),
    afterOrder: remote.order,
    mergeOne: (_key, was, mine, other) => {
      const id = String(mine.id)
      const onCollision = () => collided.add(id)
      const node = mergeFields(was, mine, other, { skip: 'choices', presenceWins: isLink, onCollision })
      const choices = mergeLists(choicesOf(was), choicesOf(mine), choicesOf(other), {
        keyOf: choiceKeyOf,
        rewritten: fieldsRewritten,
        onRestored: () => restored.add(id),
        mergeOne: (_choice, wasChoice, mineChoice, otherChoice) =>
          settleChoiceLinks(
            mergeFields(wasChoice, mineChoice, otherChoice, { presenceWins: isLink, onCollision }),
            onCollision,
          ),
      })
      const answered =
        choices === mine.choices || (choices.length === 0 && choicesOf(mine).length === 0)
          ? node
          : { ...node, choices }
      return settleNextNode(answered, was.nextNode, onCollision)
    },
  })
  report.collided.push(...collided)
  report.restored.push(...restored)

  // Une réplique supprimée d'un côté a pu recevoir un lien de l'autre : il ne mène plus nulle part.
  const present = new Set(merged.map((node) => node.id))
  const gone = new Set(
    [...remote.before.nodes, ...ours, ...remote.after.nodes].map((node) => node.id).filter((id) => !present.has(id)),
  )
  if (gone.size === 0) return merged
  const cleaned = merged.map((node) =>
    mapLinks(node, (target, field) => (gone.has(target) ? (field === 'targetNode' ? 'END' : undefined) : target)),
  )
  return cleaned.every((node, index) => node === merged[index]) ? merged : cleaned
}

/** Blocs du layout indexés par réplique ; le reste (direction, cycles voulus) se fusionne par clé. */
const POSITION_BLOCKS = ['nodes', 'nodesLR'] as const
const isPositionBlock = (key: string) => (POSITION_BLOCKS as readonly string[]).includes(key)
const record = (value: unknown): Fields => (value && typeof value === 'object' ? (value as Fields) : {})

function mergeLayout(before: Fields, ours: Fields, after: Fields): Fields {
  let merged = ours
  const put = (key: string, value: unknown) => {
    if (value === ours[key]) return
    if (merged === ours) merged = { ...ours }
    merged[key] = value
  }
  for (const key of fieldsOf(before, after)) {
    if (isPositionBlock(key)) {
      // Une position ne se perd jamais au profit d'une absence : la réplique est peut-être gardée.
      const positions = mergeFields(record(before[key]), record(ours[key]), record(after[key]), {
        presenceWins: () => true,
      })
      put(key, positions)
    } else if (sameJson(ours[key], before[key])) {
      put(key, after[key])
    }
  }
  return merged
}

const flagKeyOf: KeyOf = (flag) => String(flag.flagId)

/** Applique à `ours` ce que l'autre version a changé. */
export function mergeScene(ours: MergeableScene, remote: RemoteChanges): { scene: MergeableScene; report: MergeReport } {
  const { before, after } = remote
  const report: MergeReport = { collided: [], collidedHeader: [], restored: [] }
  const header = (part: MergedHeaderPart) => () => {
    if (!report.collidedHeader.includes(part)) report.collidedHeader.push(part)
  }
  const { title } = mergeFields({ title: before.title }, { title: ours.title }, { title: after.title }, {
    onCollision: header('title'),
  })
  const oursSheet = record(ours.scene)
  const sheet = mergeFields(record(before.scene), oursSheet, record(after.scene), { onCollision: header('scene') })
  const flags = mergeLists(
    before.flags as unknown as Fields[],
    ours.flags as unknown as Fields[],
    after.flags as unknown as Fields[],
    {
      keyOf: flagKeyOf,
      rewritten: fieldsRewritten,
      mergeOne: (_key, was, mine, other) => mergeFields(was, mine, other, { onCollision: header('flags') }),
    },
  ) as unknown as DialogueFlagBinding[]
  return {
    scene: {
      title: title as string | undefined,
      nodes: mergeNodes(ours.nodes, remote, report),
      flags,
      scene: sheet === oursSheet ? ours.scene : Object.keys(sheet).length > 0 ? parseSceneSheet(sheet) : null,
      layout: mergeLayout(before.layout, ours.layout, after.layout),
    },
    report,
  }
}

/** Mêmes clés retirées des deux côtés quand leur valeur n'a pas changé. */
function changedFields(before: Fields, after: Fields): [Fields, Fields] {
  const changed = [...fieldsOf(before, after)].filter((field) => !sameField(field, before[field], after[field]))
  const pick = (source: Fields) =>
    Object.fromEntries(changed.filter((field) => source[field] !== undefined).map((field) => [field, source[field]]))
  return [pick(before), pick(after)]
}

function changedLayout(before: Fields, after: Fields): [Fields, Fields] {
  const [was, now] = changedFields(before, after)
  for (const block of POSITION_BLOCKS) {
    if (!(block in was) && !(block in now)) continue
    const [wasPositions, nowPositions] = changedFields(record(before[block]), record(after[block]))
    was[block] = wasPositions
    now[block] = nowPositions
  }
  return [was, now]
}

/** Répliques changées par l'autre version, et celles dont la fusion a besoin pour les situer. */
function changedNodes(before: Fields[], after: Fields[]): [Fields[], Fields[]] {
  const was = keyed(before, nodeKeyOf)
  const now = keyed(after, nodeKeyOf)
  const nowKeys = [...now.keys()]
  const changed = new Set<string>()
  const useful = new Set<string>()
  after.forEach((node, index) => {
    const known = was.get(nowKeys[index])
    if (known && sameNode(known, node)) return
    changed.add(String(node.id))
    // Cibles : celle qu'on a supprimée ici doit se reconnaître.
    linkTargets(node).forEach((target) => useful.add(target))
  })
  for (const [key, node] of was) if (!now.has(key)) changed.add(String(node.id))
  // Parents : ils portent le lien à rendre à une réplique supprimée ici et réécrite là-bas.
  for (const node of before) {
    if (linkTargets(node).some((target) => changed.has(target))) useful.add(String(node.id))
  }
  const pick = (nodes: Fields[]) => nodes.filter(({ id }) => changed.has(String(id)) || useful.has(String(id)))
  return [pick(before), pick(after)]
}

export function remoteChanges(before: MergeableScene, after: MergeableScene): RemoteChanges {
  const [nodesBefore, nodesAfter] = changedNodes(before.nodes, after.nodes)
  const [layoutBefore, layoutAfter] = changedLayout(before.layout, after.layout)
  const [sceneBefore, sceneAfter] = changedFields(record(before.scene), record(after.scene))
  const sameFlags = sameJson(before.flags, after.flags)
  return {
    before: {
      title: before.title,
      nodes: nodesBefore,
      flags: sameFlags ? [] : before.flags,
      scene: sceneBefore as SceneSheet,
      layout: layoutBefore,
    },
    after: {
      title: after.title,
      nodes: nodesAfter,
      flags: sameFlags ? [] : after.flags,
      scene: sceneAfter as SceneSheet,
      layout: layoutAfter,
    },
    order: [...keyed(after.nodes, nodeKeyOf).keys()],
  }
}

/** L'autre version a-t-elle écrit quelque chose ? Une carte déplacée ne s'annonce pas. */
export function hasRemoteText({ before, after }: Pick<RemoteChanges, 'before' | 'after'>): boolean {
  return (
    !sameJson(before.title, after.title) ||
    !sameNodes(before.nodes, after.nodes) ||
    !sameJson(before.flags, after.flags) ||
    !sameJson(before.scene, after.scene)
  )
}
