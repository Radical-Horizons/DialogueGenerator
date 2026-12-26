/**
 * Occurrences d'une mécanique et renommage (story 20.19 lot B, R21) — miroir de
 * `services/mechanics_rename.py`. Attendus partagés : `tests/fixtures/mechanics_occurrences.json`,
 * relus par `mechanicsOccurrences.test.ts` et `tests/services/test_mechanics_rename.py`.
 *
 * Une mécanique est un trait (`choices[].traitRequirements[].trait`), la compétence d'un test
 * (`Caractéristique+Compétence:DD`, réponse et nœud) ou un flag (atomes de condition du nœud et de
 * la réponse, `condition` de la réponse dans l'ancien format, effets de la réponse,
 * `consequences.flag`, `dialogueFlags[].flagId`). Comparaison : casse, accents et espaces ignorés,
 * comme `mechanicsCatalog.ts` ; une valeur déjà égale à la cible n'est pas une occurrence.
 */
import { normalizeForSearch } from './fuzzyMatch'
import { choiceKeyOf } from './stableChoiceId'

export type MechanicKind = 'trait' | 'skill' | 'flag'
export type OccurrenceField =
  | 'trait'
  | 'test'
  | 'condition'
  | 'legacy_condition'
  | 'effect'
  | 'pose'
  | 'declaration'

export interface MechanicOccurrence {
  /** Réplique qui la porte ; `null` pour une déclaration `dialogueFlags`. */
  node_id: string | null
  /** Début de la réplique (sinon son titre, sinon son id). */
  excerpt: string
  choice_index: number | null
  choice_key: string | null
  field: OccurrenceField
  /** `nodes.3.choices.0.test`. */
  path: string
  /** Valeur actuelle (la compétence seule pour un test, le flag sans `NOT` pour une ancienne condition). */
  value: string
}

type Json = Record<string, unknown>

export const EXCERPT_MAX = 80

/** Forme comparable : `compact` de `mechanicsCatalog.ts`. */
export function foldMechanic(text: string): string {
  return normalizeForSearch(text).replace(/\s+/g, '')
}

/** Début de la réplique, espaces réduits ; sinon le titre, sinon l'id (en caractères Unicode). */
export function nodeExcerpt(node: Json): string {
  for (const key of ['line', 'title', 'id']) {
    const raw = node[key]
    if (typeof raw === 'string' && raw.trim()) {
      const text = raw.replace(/\s+/g, ' ').trim()
      const chars = Array.from(text)
      if (chars.length > EXCERPT_MAX) return `${chars.slice(0, EXCERPT_MAX - 1).join('').trimEnd()}…`
      return text
    }
  }
  return ''
}

/** Découpe d'un test : `prefix + skill + suffix` rend la chaîne (bords retirés). `null` sans « + ». */
export function splitTest(value: string): { prefix: string; skill: string; suffix: string } | null {
  const trimmed = value.trim()
  const colon = trimmed.lastIndexOf(':')
  const head = colon < 0 ? trimmed : trimmed.slice(0, colon)
  const suffix = colon < 0 ? '' : trimmed.slice(colon)
  const plus = head.indexOf('+')
  if (plus < 0) return null
  return { prefix: head.slice(0, plus + 1), skill: head.slice(plus + 1), suffix }
}

/**
 * Condition d'ancien format réduite à un flag (`flag` ou `NOT flag`) ; `null` pour une expression
 * (`startState == 1`). Miroir de `split_legacy_condition` (`services/unity_export_normalizer.py`).
 */
export function splitLegacyCondition(value: unknown): { prefix: string; flag: string } | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed || /[<>=!&|]/.test(trimmed)) return null
  if (/^NOT /i.test(trimmed)) return { prefix: trimmed.slice(0, 4), flag: trimmed.slice(4).trim() }
  return trimmed.includes(' ') ? null : { prefix: '', flag: trimmed }
}

const isRecord = (value: unknown): value is Json => value !== null && typeof value === 'object' && !Array.isArray(value)

function matches(raw: unknown, source: string, target: string | null): raw is string {
  if (typeof raw !== 'string' || !raw.trim()) return false
  if (target !== null && raw.trim() === target) return false
  return foldMechanic(raw) === source
}

function* atomFlags(block: unknown, base: string): Generator<[string, Json]> {
  if (!isRecord(block) || !Array.isArray(block.items)) return
  for (const [index, atom] of block.items.entries()) {
    if (isRecord(atom) && typeof atom.flagId === 'string') yield [`${base}.items.${index}.flagId`, atom]
  }
}

/** Occurrences de `source` dans le document, dans l'ordre du document. */
export function findMechanicOccurrences(
  document: Json,
  kind: MechanicKind,
  source: string,
  target: string | null = null,
): MechanicOccurrence[] {
  const folded = foldMechanic(source)
  if (!folded) return []
  const found: MechanicOccurrence[] = []
  const add = (
    node: Json | null,
    choiceIndex: number | null,
    choice: Json | null,
    field: OccurrenceField,
    path: string,
    value: string,
  ) => {
    found.push({
      node_id: node && typeof node.id === 'string' ? node.id : null,
      excerpt: node ? nodeExcerpt(node) : '',
      choice_index: choiceIndex,
      choice_key: choice && choiceIndex !== null ? choiceKeyOf(choice, choiceIndex) : null,
      field,
      path,
      value,
    })
  }

  const nodes = Array.isArray(document.nodes) ? document.nodes : []
  nodes.forEach((node, nodeIndex) => {
    if (!isRecord(node)) return
    const base = `nodes.${nodeIndex}`
    if (kind === 'flag') {
      for (const [path, atom] of atomFlags(node.visibilityConditions, `${base}.visibilityConditions`)) {
        if (matches(atom.flagId, folded, target)) add(node, null, null, 'condition', path, atom.flagId)
      }
    }
    if (kind === 'skill' && typeof node.test === 'string') {
      const parts = splitTest(node.test)
      if (parts && matches(parts.skill, folded, target)) add(node, null, null, 'test', `${base}.test`, parts.skill)
    }
    if (kind === 'flag' && isRecord(node.consequences) && matches(node.consequences.flag, folded, target)) {
      add(node, null, null, 'pose', `${base}.consequences.flag`, node.consequences.flag)
    }
    if (!Array.isArray(node.choices)) return
    node.choices.forEach((choice, choiceIndex) => {
      if (!isRecord(choice)) return
      const choiceBase = `${base}.choices.${choiceIndex}`
      if (kind === 'trait' && Array.isArray(choice.traitRequirements)) {
        choice.traitRequirements.forEach((requirement, reqIndex) => {
          if (isRecord(requirement) && matches(requirement.trait, folded, target)) {
            add(node, choiceIndex, choice, 'trait', `${choiceBase}.traitRequirements.${reqIndex}.trait`, requirement.trait)
          }
        })
      }
      if (kind === 'skill' && typeof choice.test === 'string') {
        const parts = splitTest(choice.test)
        if (parts && matches(parts.skill, folded, target)) add(node, choiceIndex, choice, 'test', `${choiceBase}.test`, parts.skill)
      }
      if (kind === 'flag') {
        const legacy = splitLegacyCondition(choice.condition)
        if (legacy && matches(legacy.flag, folded, target)) {
          add(node, choiceIndex, choice, 'legacy_condition', `${choiceBase}.condition`, legacy.flag)
        }
        for (const [path, atom] of atomFlags(choice.visibilityConditions, `${choiceBase}.visibilityConditions`)) {
          if (matches(atom.flagId, folded, target)) add(node, choiceIndex, choice, 'condition', path, atom.flagId)
        }
        if (Array.isArray(choice.choiceEffects)) {
          choice.choiceEffects.forEach((effect, effectIndex) => {
            if (isRecord(effect) && matches(effect.flagId, folded, target)) {
              add(node, choiceIndex, choice, 'effect', `${choiceBase}.choiceEffects.${effectIndex}.flagId`, effect.flagId)
            }
          })
        }
      }
    })
  })

  if (kind === 'flag' && Array.isArray(document.dialogueFlags)) {
    document.dialogueFlags.forEach((declaration, index) => {
      if (isRecord(declaration) && matches(declaration.flagId, folded, target)) {
        add(null, null, null, 'declaration', `dialogueFlags.${index}.flagId`, declaration.flagId)
      }
    })
  }
  return found
}

/**
 * Copie du document où chaque occurrence devient `target` (déjà canonique). Pour un test, seule la
 * compétence change ; une ancienne condition garde son `NOT` ; une déclaration renommée vers un
 * flag déjà déclaré disparaît.
 */
export function renameMechanicInDocument(
  document: Json,
  kind: MechanicKind,
  source: string,
  target: string,
): { document: Json; count: number } {
  const renamed = JSON.parse(JSON.stringify(document)) as Json
  const occurrences = findMechanicOccurrences(renamed, kind, source, target)
  const dropped = new Set<number>()
  for (const occurrence of occurrences) {
    const segments = occurrence.path.split('.')
    let holder: unknown = renamed
    for (const segment of segments.slice(0, -1)) {
      holder = Array.isArray(holder) ? holder[Number(segment)] : (holder as Json)[segment]
    }
    const key = segments[segments.length - 1]
    const record = holder as Json
    if (occurrence.field === 'test') {
      const parts = splitTest(record[key] as string)
      if (parts) record[key] = `${parts.prefix}${target}${parts.suffix}`
    } else if (occurrence.field === 'legacy_condition') {
      const legacy = splitLegacyCondition(record[key])
      if (legacy) record[key] = `${legacy.prefix}${target}`
    } else if (occurrence.field === 'declaration') {
      dropped.add(Number(segments[1]))
    } else {
      record[key] = target
    }
  }
  if (dropped.size > 0) {
    const declarations = (renamed.dialogueFlags as unknown[]) ?? []
    const declared = new Set(
      declarations.filter((item, index) => !dropped.has(index) && isRecord(item)).map((item) => (item as Json).flagId),
    )
    const kept: unknown[] = []
    declarations.forEach((item, index) => {
      if (!dropped.has(index)) {
        kept.push(item)
        return
      }
      if (declared.has(target)) return
      declared.add(target)
      kept.push({ ...(item as Json), flagId: target })
    })
    renamed.dialogueFlags = kept
  }
  return { document: renamed, count: occurrences.length }
}

/** Valeurs de ce type présentes dans le document, une par forme repliée (liste « De » de la fenêtre). */
export function presentMechanicValues(document: Json, kind: MechanicKind): string[] {
  const seen = new Map<string, string>()
  const remember = (value: unknown) => {
    if (typeof value !== 'string' || !value.trim()) return
    const key = foldMechanic(value)
    if (!seen.has(key)) seen.set(key, value.trim())
  }
  const nodes = Array.isArray(document.nodes) ? document.nodes : []
  for (const node of nodes) {
    if (!isRecord(node)) continue
    if (kind === 'flag') {
      for (const [, atom] of atomFlags(node.visibilityConditions, '')) remember(atom.flagId)
      if (isRecord(node.consequences)) remember(node.consequences.flag)
    }
    if (kind === 'skill' && typeof node.test === 'string') remember(splitTest(node.test)?.skill)
    if (!Array.isArray(node.choices)) continue
    for (const choice of node.choices) {
      if (!isRecord(choice)) continue
      if (kind === 'trait' && Array.isArray(choice.traitRequirements)) {
        for (const requirement of choice.traitRequirements) if (isRecord(requirement)) remember(requirement.trait)
      }
      if (kind === 'skill' && typeof choice.test === 'string') remember(splitTest(choice.test)?.skill)
      if (kind === 'flag') {
        remember(splitLegacyCondition(choice.condition)?.flag)
        for (const [, atom] of atomFlags(choice.visibilityConditions, '')) remember(atom.flagId)
        if (Array.isArray(choice.choiceEffects)) for (const effect of choice.choiceEffects) if (isRecord(effect)) remember(effect.flagId)
      }
    }
  }
  if (kind === 'flag' && Array.isArray(document.dialogueFlags)) {
    for (const declaration of document.dialogueFlags) if (isRecord(declaration)) remember(declaration.flagId)
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'fr'))
}
