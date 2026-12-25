/**
 * Comparaison de deux répliques d'une scène (story 12.2, board `Comparer`) : une rangée par critère
 * (titre, locuteur, réplique, mécaniques, puis chaque réponse au même rang) et, dans chaque texte,
 * les mots sans équivalent de l'autre côté, en positions UTF-16 du texte brut.
 *
 * Aucun des deux côtés n'est « l'ancien » : la marque est la même partout. Un mot compte avec sa
 * nature, le même mot en didascalie d'un côté et dit de l'autre est marqué des deux. Où mène une
 * réponse n'est pas comparé.
 */
import { parseDialogueLine, visibleDialogueBlocks } from './dialogueLineBlocks'
import { LINE_ENTRY_ALWAYS, lineFlagOf } from './lineMechanics'
import { foldSearchQuery, foldSearchText, highlightSegments, type HighlightSegment } from './paletteSearch'
import { pad2, scriptNodeTitle, type ScriptChoice, type ScriptNode } from './scriptPath'
import { mechanicChipItems, type TextCardChoice } from './textCardLayout'
import type { SkillCheckDefinition } from './skillChecks'
import type { VisibilityConditionsBlock } from '../types/visibilityConditions'
import { formatVisibilityConditionsSummary } from './visibilityConditions'
import { diffTokens, tokenizeWords } from './wordDiff'

/** Passage sans équivalent dans l'autre réplique : positions UTF-16 dans le texte brut, `end` exclu. */
export interface ComparisonMark {
  start: number
  end: number
}

/**
 * Les deux textes disent les mêmes mots, dans le même ordre et la même nature, mais ne sont pas
 * égaux : rien n'est souligné, la rangée le dit en toutes lettres.
 */
export type FormOnlyDifference = 'spaces' | 'asterisks'

export interface ComparedText {
  text: string
  marks: ComparisonMark[]
}

export interface ComparedValue {
  /** « ENTRÉE », « POSE ». */
  label: string
  value: string
  marked: boolean
}

export interface ComparedChip {
  label: string
  marked: boolean
}

export interface ComparedChoice extends ComparedText {
  chips: ComparedChip[]
  /** L'autre réplique n'a pas de réponse à ce rang. */
  onlyHere: boolean
}

interface RowState {
  label: string
  same: boolean
}

export type ComparisonRow =
  | (RowState & {
      kind: 'title' | 'speaker' | 'line'
      form: FormOnlyDifference | null
      cells: [ComparedText, ComparedText]
    })
  | (RowState & { kind: 'mechanics'; cells: [ComparedValue[], ComparedValue[]] })
  | (RowState & {
      kind: 'choice'
      form: FormOnlyDifference | null
      /** `null` : pas de réponse à ce rang. */
      cells: [ComparedChoice | null, ComparedChoice | null]
    })

export interface ReplyComparison {
  rows: ComparisonRow[]
  /** Rangées différentes. */
  different: number
}

/** Ce qui se compare d'une réplique, sans identifiants ni liens. */
export interface ReplyContent {
  title: string
  speaker: string
  line: string
  mechanics: Array<{ label: string; value: string; optional?: boolean }>
  choices: Array<{ text: string; chips: Array<{ label: string; full: string }> }>
}

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '')

/** Autres mécaniques d'une réplique et d'une réponse, que ni la carte ni le Script ne résument. */
const REPLY_EXTRAS: ReadonlyArray<[field: string, label: string]> = [
  ['test', 'TEST'],
  ['isLongRest', 'REPOS LONG'],
  ['startState', 'ÉTAT DE DÉPART'],
  ['cutsceneMode', 'CINÉMATIQUE'],
  ['cutsceneId', 'ID DE CINÉMATIQUE'],
  ['cutsceneImageId', 'IMAGE DE CINÉMATIQUE'],
  ['exitCutsceneMode', 'SORTIE DE CINÉMATIQUE'],
]
const CHOICE_EXTRAS: ReadonlyArray<[field: string, label: string]> = [
  ['influenceThreshold', 'SEUIL D’INFLUENCE'],
  ['allowInfluenceForcing', 'FORÇAGE PAR INFLUENCE'],
  ['effortCost', 'EFFORT'],
]

function extraValue(value: unknown): string {
  if (value === undefined || value === null || value === '' || value === false) return ''
  if (value === true) return 'OUI'
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}

/** Test structuré (FR94), dit comme le champ `test` ; ses issues mènent ailleurs, elles ne comptent pas. */
function skillCheckChip(value: unknown): { label: string; full: string } | null {
  if (!value || typeof value !== 'object') return null
  const check = value as Partial<SkillCheckDefinition>
  const named = (label: unknown, id: unknown) => {
    const [name, key] = [textOf(label).trim(), textOf(id).trim()]
    return name && key && name !== key ? `${name} (${key})` : name || key
  }
  const attribute = named(check.attributeLabel, check.attributeId)
  const skill = named(check.skillLabel, check.skillId)
  const dc = `DD ${check.dc ?? '—'}`
  const modifier = check.modifier ? ` · modificateur ${check.modifier > 0 ? '+' : ''}${check.modifier}` : ''
  return {
    label: `Test ${textOf(check.skillLabel).trim() || textOf(check.skillId).trim()} · ${dc}`,
    full: `Test ${attribute}+${skill} · ${dc}${modifier}`,
  }
}

function chipsOf(choice: ScriptChoice): Array<{ label: string; full: string }> {
  const chips = mechanicChipItems(choice as TextCardChoice, { technical: true }).map((item) => {
    // Le libellé d'un test tait sa caractéristique, celui d'une condition d'ancien format sa valeur.
    if (item.catalog?.kind === 'test') return { label: item.label, full: `Test ${item.catalog.value.trim()}` }
    return { label: item.anchor === 'legacy-condition' ? (item.title ?? item.label) : item.label, full: item.title ?? item.label }
  })
  const skillCheck = skillCheckChip(choice.skillCheck)
  if (skillCheck) chips.push(skillCheck)
  for (const [field, label] of CHOICE_EXTRAS) {
    const value = extraValue(choice[field])
    if (value) chips.push({ label: value === 'OUI' ? label : `${label} ${value}`, full: `${label} ${value}` })
  }
  return chips
}

export function replyContent(node: ScriptNode): ReplyContent {
  const condition = formatVisibilityConditionsSummary(node.visibilityConditions as VisibilityConditionsBlock | undefined)
  const flag = lineFlagOf(node).trim()
  const note = textOf((node.consequences as { description?: unknown } | null | undefined)?.description).trim()
  return {
    title: textOf(node.title).trim() ? textOf(node.title) : scriptNodeTitle(node),
    speaker: textOf(node.speaker),
    line: textOf(node.line),
    mechanics: [
      { label: 'ENTRÉE', value: condition || LINE_ENTRY_ALWAYS },
      { label: 'POSE', value: flag ? `${flag} = vrai` : 'aucun flag' },
      { label: 'NOTE DU FLAG', value: note, optional: true },
      ...REPLY_EXTRAS.map(([field, label]) => ({ label, value: extraValue(node[field]), optional: true })),
    ],
    choices: (Array.isArray(node.choices) ? node.choices : [])
      .filter((choice) => choice && typeof choice === 'object')
      .map((choice) => ({ text: textOf(choice.text), chips: chipsOf(choice) })),
  }
}

interface Token {
  text: string
  narration: boolean
  start: number
  end: number
  /** Passage du texte où il se trouve : une marque ne passe jamais de l'un à l'autre. */
  block: number
  marked: boolean
}

/** Mots et signes d'un texte, sans ses espaces. */
function tokensOf(text: string, dialogue: boolean): Token[] {
  const blocks = dialogue
    ? visibleDialogueBlocks(parseDialogueLine(text)).map((block) => ({
        narration: block.kind === 'narration',
        start: block.textStart,
        text: block.text,
      }))
    : [{ narration: false, start: 0, text }]
  const tokens: Token[] = []
  blocks.forEach(({ narration, start, text: blockText }, block) => {
    let position = start
    for (const word of tokenizeWords(blockText)) {
      const end = position + word.length
      if (word.trim()) tokens.push({ text: word, narration, start: position, end, block, marked: false })
      position = end
    }
  })
  return tokens
}

const sameToken = (a: Token, b: Token) => a.text === b.text && a.narration === b.narration

/** Mots marqués qui se suivent : une seule marque, espaces compris. */
function marksOf(tokens: readonly Token[]): ComparisonMark[] {
  const marks: ComparisonMark[] = []
  tokens.forEach((token, index) => {
    if (!token.marked) return
    const previous = tokens[index - 1]
    if (previous?.marked && previous.block === token.block) marks[marks.length - 1].end = token.end
    else marks.push({ start: token.start, end: token.end })
  })
  return marks
}

export interface TextComparison {
  same: boolean
  form: FormOnlyDifference | null
  cells: [ComparedText, ComparedText]
}

/** `dialogue` : le texte porte des didascalies entre astérisques (réplique, réponse). */
export function compareTexts(left: string, right: string, { dialogue }: { dialogue: boolean }): TextComparison {
  if (left === right) {
    return { same: true, form: null, cells: [{ text: left, marks: [] }, { text: right, marks: [] }] }
  }
  const a = tokensOf(left, dialogue)
  const b = tokensOf(right, dialogue)
  // Début et fin communs écartés : deux longues répliques proches ne coûtent que leur différence.
  let head = 0
  while (head < a.length && head < b.length && sameToken(a[head], b[head])) head++
  let tail = 0
  while (
    tail < a.length - head &&
    tail < b.length - head &&
    sameToken(a[a.length - 1 - tail], b[b.length - 1 - tail])
  ) {
    tail++
  }
  for (const op of diffTokens(a.slice(head, a.length - tail), b.slice(head, b.length - tail), sameToken)) {
    if (op.kind !== 'equal') op.token.marked = true
  }
  const marks = [marksOf(a), marksOf(b)]
  const sameWords = marks[0].length === 0 && marks[1].length === 0
  const form: FormOnlyDifference | null = !sameWords
    ? null
    : left.replace(/\s+/g, '') === right.replace(/\s+/g, '')
      ? 'spaces'
      : 'asterisks'
  return { same: false, form, cells: [{ text: left, marks: marks[0] }, { text: right, marks: marks[1] }] }
}

/** Capitales de la maquette, sauf si elles effaçaient une différence de casse. */
function capitals(value: string, others: readonly string[]): string {
  const upper = value.toUpperCase().replace(/-(?=\d)/g, '−')
  const hidden = others.some((other) => other !== value && other.toUpperCase() === value.toUpperCase())
  return hidden ? value : upper
}

function compareMechanics(a: ReplyContent, b: ReplyContent): [ComparedValue[], ComparedValue[]] {
  const cells: [ComparedValue[], ComparedValue[]] = [[], []]
  a.mechanics.forEach(({ label, value: left, optional }, index) => {
    const right = b.mechanics[index].value
    const marked = left !== right
    if (optional && !marked) return
    // Identifiants et note libre des parties facultatives : tels qu'ils sont écrits.
    const shown = (own: string, other: string) => (optional ? own : capitals(own, [other])) || '—'
    cells[0].push({ label, value: shown(left, right), marked })
    cells[1].push({ label, value: shown(right, left), marked })
  })
  return cells
}

type Chips = ReplyContent['choices'][number]['chips']

/** Puces marquées là où l'autre réponse n'a pas la même, quel que soit l'ordre. */
function compareChips(own: Chips, other: Chips): ComparedChip[] {
  const left = other.map((chip) => chip.full)
  const unmatched = own.map((chip) => {
    const at = left.indexOf(chip.full)
    if (at >= 0) left.splice(at, 1)
    return at < 0
  })
  return own.map((chip, index) => {
    const marked = unmatched[index]
    // Deux tests qui ne diffèrent que par la caractéristique auraient la même puce : valeur entière.
    const ambiguous = marked && other.some((candidate) => candidate.full !== chip.full && candidate.label === chip.label)
    const label = ambiguous ? chip.full : chip.label
    return { label: capitals(label, marked ? other.map((c) => (ambiguous ? c.full : c.label)) : []), marked }
  })
}

const bothUnmarked = (chips: ComparedChip[]) => chips.every((chip) => !chip.marked)

/** Compare deux répliques, sans ordre entre elles : échanger `a` et `b` échange les colonnes. */
export function compareReplies(a: ReplyContent, b: ReplyContent): ReplyComparison {
  const rows: ComparisonRow[] = []
  const text = (kind: 'title' | 'speaker' | 'line', label: string) => {
    rows.push({ kind, label, ...compareTexts(a[kind], b[kind], { dialogue: kind === 'line' }) })
  }
  text('title', 'TITRE')
  text('speaker', 'LOCUTEUR')
  text('line', 'RÉPLIQUE')
  const mechanics = compareMechanics(a, b)
  rows.push({ kind: 'mechanics', label: 'MÉCANIQUES', same: mechanics[0].every((part) => !part.marked), cells: mechanics })
  for (let index = 0; index < Math.max(a.choices.length, b.choices.length); index++) {
    const pair = [a.choices[index], b.choices[index]]
    const label = `RÉPONSE ${pad2(index + 1)}`
    const [left, right] = pair
    if (!left || !right) {
      const alone = (choice: typeof left | undefined): ComparedChoice | null =>
        choice
          ? {
              text: choice.text,
              marks: [],
              chips: choice.chips.map((chip) => ({ label: capitals(chip.label, []), marked: false })),
              onlyHere: true,
            }
          : null
      rows.push({ kind: 'choice', label, same: false, form: null, cells: [alone(left), alone(right)] })
      continue
    }
    const words = compareTexts(left.text, right.text, { dialogue: true })
    const chips = [compareChips(left.chips, right.chips), compareChips(right.chips, left.chips)]
    rows.push({
      kind: 'choice',
      label,
      same: words.same && chips.every(bothUnmarked),
      form: words.form,
      cells: [
        { ...words.cells[0], chips: chips[0], onlyHere: false },
        { ...words.cells[1], chips: chips[1], onlyHere: false },
      ],
    })
  }
  return { rows, different: rows.filter((row) => !row.same).length }
}

/** Réplique proposée dans « Comparer avec… », textes repliés une fois pour toutes les frappes. */
export interface ReplyCandidate {
  id: string
  title: string
  speaker: string
  /** Texte montré : sans astérisques, d'une seule coulée. */
  line: string
  folded: { title: string; speaker: string; line: string }
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim()

/** Les autres répliques de la scène, dans l'ordre du document. */
export function replyCandidates(nodes: readonly ScriptNode[], firstId: string): ReplyCandidate[] {
  return nodes
    .filter((node) => node.id !== firstId)
    .map((node) => {
      const title = oneLine(scriptNodeTitle(node))
      const speaker = oneLine(textOf(node.speaker))
      const line = oneLine(
        visibleDialogueBlocks(parseDialogueLine(textOf(node.line)))
          .map((block) => block.text)
          .join(' '),
      )
      return {
        id: node.id,
        title,
        speaker,
        line,
        folded: { title: foldSearchText(title), speaker: foldSearchText(speaker), line: foldSearchText(line) },
      }
    })
}

export interface ReplyMatch {
  id: string
  title: HighlightSegment[]
  speaker: HighlightSegment[]
  excerpt: HighlightSegment[]
}

/** Début du texte montré quand la recherche ne porte pas sur lui : la ligne est coupée à l'écran. */
const EXCERPT_LENGTH = 160

/** Répliques dont le titre, le locuteur ou le texte entier contient la recherche ; vide : toutes. */
export function filterReplyCandidates(candidates: readonly ReplyCandidate[], query: string): ReplyMatch[] {
  const folded = foldSearchQuery(query)
  return candidates
    .filter(
      ({ folded: fields }) =>
        !folded || fields.title.includes(folded) || fields.speaker.includes(folded) || fields.line.includes(folded),
    )
    .map((candidate) => ({
      id: candidate.id,
      title: highlightSegments(candidate.title, folded, 'full', candidate.folded.title),
      speaker: highlightSegments(candidate.speaker, folded, 'full', candidate.folded.speaker),
      excerpt: candidate.folded.line.includes(folded) && folded
        ? highlightSegments(candidate.line, folded, 'excerpt', candidate.folded.line)
        : [{ text: candidate.line.slice(0, EXCERPT_LENGTH), highlight: false }],
    }))
}
