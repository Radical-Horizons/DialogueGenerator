/**
 * Géométrie des cartes de texte de la vue Graphe d'une scène (stories 20.2, 20.7) : hauteur
 * au palier « écrire » (le plus haut, donc celui de la disposition), dispositions gauche →
 * droite et haut → bas, liens sans étiquette. Rien ne touche au document.
 */
import type { Edge, Node } from 'reactflow'
import { calculateDagreLayout } from './dagreLayout'
import { parseDialogueLine, visibleDialogueBlocks } from './dialogueLineBlocks'
import {
  choiceHasNonemptyTest,
  countOpenTestOutcomes,
  INTENDED_END_LABEL,
  isIntendedEnd,
} from './graphChoiceLabels'
import { parseAttributeSkillTest } from './attributeSkillTest'
import { formatVisibilityConditionsSummary } from './visibilityConditions'
import { formatChoiceEffectsSummary } from './choiceEffects'
import type { VisibilityConditionsBlock } from '../types/visibilityConditions'
import type { ChoiceEffect } from '../types/choiceEffects'
import { EDGE_NEUTRAL_COLOR, outcomeOfHandle, TEST_RESULT_EDGE_CONFIG } from './graphEdgeBuilders'
import { cardIdOf, findFarEdgeIds, projectTextCardGraph, sortByPortOrder } from './textCardGraph'
import { SCENE_TOUCH_TARGET_GAP_PX, SCENE_TOUCH_TARGET_PX } from '../constants'

export const TEXT_CARD_WIDTH = 360
/** Zone qui glisse une carte (son en-tête), posée en `dragHandle` sur le nœud par le canvas. */
export const TEXT_CARD_DRAG_HANDLE_CLASS = 'text-card-drag-handle'
/** Classe du nœud React Flow d'une carte : son anneau de focus et ses touches (story 18.9). */
export const TEXT_CARD_NODE_CLASS = 'dg-text-card'
/** Phrase du canvas qui dit les touches d'une carte aux lecteurs d'écran (`aria-describedby`). */
export const CARD_KEYS_HELP_ID = 'text-card-keys-help'
export const TEXT_CARD_MAX_LINES = 12
export const TEXT_CARD_LINE_PX = 22.72
const HEADER_PX = 31
/** Filet du haut et du bas de la carte. */
const CARD_BORDERS_PX = 2
/** 12 + 13 px autour de la réplique, plus la boîte du champ (marge -4, 8 + 9 px : 13 px, story 18.5b). */
const LINE_BLOCK_PADDING_PX = 38
/**
 * Signes d'une ligne, mots entiers, dans la réplique et dans une réponse. Réglés au navigateur le
 * 2026-12-26 sur 267 cartes, dont 87 de vraies scènes : aucune ligne oubliée.
 */
const CHARS_PER_LINE = 46
const CHOICE_CHARS_PER_LINE = 44
const CHOICE_PADDING_PX = 20
const CHOICE_LINE_PX = 20.25
const CHIP_ROW_PX = 29
const CHIP_ROW_CHARS = 34
/** Ce que prennent, en signes, les bords d'une puce et l'écart avec la suivante. */
const CHIP_GAP_CHARS = 5
const NEXT_FOOTER_PX = 28
/** Lentille Technique : rangée d'id, réplique bornée à 2 lignes, réponses sur une ligne, pied ENTRÉE / POSE. */
const TECH_ID_ROW_PX = 31
const TECH_LINE_BLOCK_PADDING_PX = 19
const TECH_LINE_PX = 19
const TECH_MAX_LINES = 2
const TECH_FOOTER_PX = 70
/**
 * Densité tactile (story 20.18 lot B) : le texte d'une réponse perd la colonne du × (44 + 9 px sur
 * 297), les puces et « ■ Fin » passent à 44 px, 8 px entre elles et 9 au-dessus.
 */
const TOUCH_CHOICE_CHARS_PER_LINE = 36
const TOUCH_CHIP_ROW_CHARS = 24
const TOUCH_CHIP_GAP_CHARS = 7
const TOUCH_CHIP_ROW_TOP_PX = 9
const INTENDED_END_BUTTON_LABEL = '■ Fin'

/** Issues d'un test : lignes de 18 px espacées de 3 px (board `Graphe`). */
export const OUTCOME_ROW_PX = 18
export const OUTCOME_GAP_PX = 3
/**
 * Colonne des issues, à droite du texte des réponses (demande de l'auteur du 2026-12-17, écart
 * voulu au board `Carte` qui les empilait sous la réponse) : 12 px d'écart, 128 px de lignes
 * (« 4 ISSUES · À ÉCRIRE » en mono 10 px). La première ligne d'issue (18 px) se centre sur la
 * première ligne de la réponse (20 px).
 */
export const OUTCOME_COLUMN_GAP_PX = 12
export const OUTCOME_COLUMN_CONTENT_PX = 128
export const OUTCOME_COLUMN_PX = OUTCOME_COLUMN_GAP_PX + OUTCOME_COLUMN_CONTENT_PX
export const OUTCOME_COLUMN_TOP_PX = 1
/** « + Réponse » sous la liste ou sous « SUITE → » (board `Carte`, story 18.6 lot B). */
export const ADD_CHOICE_ROW_PX = 30
/** Pied d'une carte à valider (board `Carte`, zone 8) : 9 + 26 + 9 px et son filet. */
export const TEXT_CARD_PENDING_FOOTER_PX = 45
/** Au doigt, ses boutons passent de 26 à 44 px. */
const TOUCH_PENDING_FOOTER_EXTRA_PX = SCENE_TOUCH_TARGET_PX - 26
export type TextCardLayoutDirection = 'LR' | 'TB'
export type GraphLayoutSpacingMode = 'compact' | 'normal' | 'large'

/** `nodesep` puis `ranksep` : en `LR`, `nodesep` est l'écart vertical entre cartes d'un rang. */
const TEXT_CARD_SPACING = { x: 48, y: 160 }
const SPACING_SCALE: Record<GraphLayoutSpacingMode, number> = { compact: 0.75, normal: 1, large: 1.5 }

/** Place d'un bout de lien lointain : l'écart entre deux colonnes, moins 5 px d'air de chaque côté. */
export function gutterWidth(spacingMode: GraphLayoutSpacingMode): number {
  return TEXT_CARD_SPACING.y * SPACING_SCALE[spacingMode] - 10
}

/** Clé du layout persisté qui garde la direction choisie dans « Disposer ▾ » ; absente = `LR`. */
export const TEXT_CARDS_DIRECTION_KEY = 'nodesLRDirection'

export function textCardsDirection(
  layout: Record<string, unknown> | null | undefined
): TextCardLayoutDirection {
  return layout?.[TEXT_CARDS_DIRECTION_KEY] === 'TB' ? 'TB' : 'LR'
}

/**
 * Place d'une carte posée sous une carte de la scène, avant toute redisposition. `LR` : un rang
 * à droite du parent, frères empilés de haut en bas. `TB` : un rang sous le parent, frères côte
 * à côte. Ordre des frères = ordre des réponses ; `siblingHeights` donne la hauteur estimée de
 * chaque frère (`estimateTextCardHeight`), pour qu'aucune carte n'en chevauche une autre.
 */
export function textCardChildPosition(params: {
  parent: Pick<Node, 'position' | 'type' | 'data'>
  siblingIndex: number
  siblingHeights: number[]
  spacingMode: GraphLayoutSpacingMode
  direction?: TextCardLayoutDirection
}): { x: number; y: number } {
  const { parent, siblingHeights, spacingMode, direction = 'LR' } = params
  const scale = SPACING_SCALE[spacingMode]
  const nodesep = TEXT_CARD_SPACING.x * scale
  const ranksep = TEXT_CARD_SPACING.y * scale
  const parentSize = textCardNodeSize(parent)
  const count = Math.max(1, siblingHeights.length)
  const index = Math.min(Math.max(0, params.siblingIndex), count - 1)
  if (direction === 'TB') {
    // Largeur des frères inconnue ici : la plus grande, pour qu'aucun ne chevauche son voisin.
    const step = TEXT_CARD_WIDTH + OUTCOME_COLUMN_PX + nodesep
    return {
      x: parent.position.x + (parentSize.width - TEXT_CARD_WIDTH) / 2 + (index - (count - 1) / 2) * step,
      y: parent.position.y + parentSize.height + ranksep,
    }
  }
  const heights = siblingHeights.length > 0 ? siblingHeights : [parentSize.height]
  const stackHeight = heights.reduce((total, height) => total + height, 0) + nodesep * (count - 1)
  const above = heights.slice(0, index).reduce((total, height) => total + height + nodesep, 0)
  return {
    x: parent.position.x + parentSize.width + ranksep,
    y: parent.position.y + parentSize.height / 2 - stackHeight / 2 + above,
  }
}

export interface TextCardChoice {
  choiceId?: string
  text?: string
  targetNode?: string
  test?: unknown
  traitRequirements?: Array<{ trait?: string; minValue?: number }>
  respectDelta?: number | null
  influenceDelta?: number | null
  [key: string]: unknown
}

const signed = (value: number) => (value > 0 ? `+${value}` : String(value))

/** Puce mécanique d'une réponse : `anchor` la désigne quand elle ouvre le popover (story 20.9 lot A). */
export interface MechanicChipItem {
  anchor: string
  label: string
  /** Puce résumé, coupée sur une ligne (vue technique, lot B) : le résumé entier. */
  title?: string
  /**
   * Valeur à confronter au catalogue (story 20.19) : la puce la marque « hors catalogue » au rendu,
   * sans que son libellé change (la disposition l'estime).
   */
  catalog?: { kind: 'trait' | 'test'; value: string }
}

/** Puce de test du board `Carte` (« TEST ARTISANAT · DD 12 ») ; un test sans compétence ou sans DD reste brut. */
function testChipLabel(test: string): string {
  const { skill, dc } = parseAttributeSkillTest(test)
  return skill && dc ? `Test ${skill} · DD ${dc}` : `Test ${test}`
}

/** Champ libre `condition` d'une réponse, remplacé par `visibilityConditions` : il se lit et se retire. */
export const LEGACY_CONDITION_LABEL = 'Condition (ancien format)'

/**
 * Puces mécaniques d'une réponse (board `Carte`, zone 5), sans « ■ FIN ». Une ligne de trait sans
 * nom (en cours d'écriture) n'a pas de puce ; l'ancre d'un trait garde l'index de sa ligne. En vue
 * technique (story 20.9 lot B), « Cond. … » et « Effets … » résument en plus condition et effets.
 */
export function mechanicChipItems(choice: TextCardChoice, options: { technical?: boolean } = {}): MechanicChipItem[] {
  const items: MechanicChipItem[] = []
  ;(choice.traitRequirements ?? []).forEach((requirement, index) => {
    const trait = requirement.trait?.trim()
    if (trait) {
      items.push({ anchor: `trait-${index}`, label: `${trait} ≥ ${requirement.minValue ?? 0}`, catalog: { kind: 'trait', value: trait } })
    }
  })
  if (typeof choice.test === 'string' && choice.test.trim()) {
    items.push({ anchor: 'test', label: testChipLabel(choice.test), catalog: { kind: 'test', value: choice.test } })
  }
  if (choice.respectDelta) items.push({ anchor: 'respect', label: `Respect ${signed(choice.respectDelta)}` })
  if (choice.influenceDelta) items.push({ anchor: 'influence', label: `Influence ${signed(choice.influenceDelta)}` })
  const legacyCondition = typeof choice.condition === 'string' ? choice.condition.trim() : ''
  if (legacyCondition) {
    items.push({ anchor: 'legacy-condition', label: LEGACY_CONDITION_LABEL, title: `${LEGACY_CONDITION_LABEL} : ${legacyCondition}` })
  }
  if (options.technical) {
    const condition = formatVisibilityConditionsSummary(choice.visibilityConditions as VisibilityConditionsBlock | undefined)
    if (condition) items.push({ anchor: 'condition', label: `Cond. ${condition}`, title: `Condition : ${condition}` })
    const effects = formatChoiceEffectsSummary(choice.choiceEffects as ChoiceEffect[] | undefined)
    if (effects) items.push({ anchor: 'effects', label: `Effets ${effects}`, title: `Effets : ${effects}` })
  }
  return items
}

/** Puces mécaniques d'une réponse (board `Carte`, zone 5), puis « ■ FIN » d'une fin voulue (board `Graphe`). */
export function textCardChips(choice: TextCardChoice, options: { technical?: boolean } = {}): string[] {
  const chips = mechanicChipItems(choice, options).map((item) => item.label)
  if (isIntendedEnd(choice)) chips.push(INTENDED_END_LABEL)
  return chips
}

/** Texte que la carte affiche d'une réponse : vide s'il ne reste que des blancs ou des `*`. */
export const displayedChoiceText = (choice: Pick<TextCardChoice, 'text'>): string =>
  (choice.text ?? '').replace(/\*/g, '').trim()

/** « + » au bout de la rangée de puces (story 20.9 lot A) : il compte comme une puce de plus. */
const ADD_MECHANIC_CHIP = '+'

/** Rangées qu'occupent des mots ou des puces : celui qui ne tient plus passe à la suivante. */
function packedRows(lengths: number[], rowLength: number, gap: number): number {
  let rows = 0
  let used = 0
  for (const length of lengths) {
    if (rows > 0 && used + gap + length <= rowLength) {
      used += gap + length
      continue
    }
    const ownRows = Math.max(1, Math.ceil(length / rowLength))
    rows += ownRows
    used = length - (ownRows - 1) * rowLength
  }
  return rows
}

function wrappedLines(text: string, charsPerLine: number): number {
  return text
    .split('\n')
    .reduce((total, part) => total + packedRows(part.split(' ').map((word) => word.length), charsPerLine, 1), 0)
}

/** Lignes estimées de la réplique à 360 px, avant la borne des 12 lignes. */
export function estimateTextCardLineCount(line: string): number {
  return visibleDialogueBlocks(parseDialogueLine(line)).reduce(
    (total, block) => total + wrappedLines(block.text, CHARS_PER_LINE),
    0
  )
}

/** Colonne d'issues d'une réponse testée : 4 lignes, ou une seule tant qu'aucune n'est écrite. */
function outcomeColumnHeight(choice: TextCardChoice): number {
  if (!choiceHasNonemptyTest(choice)) return 0
  const count = TEST_RESULT_EDGE_CONFIG.length
  const rows = countOpenTestOutcomes(choice) === count ? 1 : count
  return OUTCOME_COLUMN_TOP_PX + rows * OUTCOME_ROW_PX + (rows - 1) * OUTCOME_GAP_PX
}

/** Une carte qui porte une réponse testée a sa colonne d'issues, donc sa largeur élargie. */
export function textCardHasOutcomeColumn(node: Pick<Node, 'data'>): boolean {
  const choices = ((node.data ?? {}) as { choices?: TextCardChoice[] }).choices ?? []
  return choices.some((choice) => choiceHasNonemptyTest(choice))
}

/**
 * Largeur d'une carte : 360 px, plus la colonne des issues dès qu'une réponse porte un test. Le
 * texte (réplique et réponses) garde sa largeur de lecture, la colonne s'ajoute à droite.
 */
export function textCardWidth(node: Pick<Node, 'data'>): number {
  return TEXT_CARD_WIDTH + (textCardHasOutcomeColumn(node) ? OUTCOME_COLUMN_PX : 0)
}

/**
 * Pointeur grossier au moment de l'appel : la carte se dessine alors en densité tactile (story 20.18
 * lot B), et l'estimation qui nourrit dagre et les placements suit. Faux sans `matchMedia`.
 */
export function textCardTouchDensity(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(pointer: coarse)').matches
}

/** « ■ Fin » proposé au doigt dans la rangée des puces : réponse sans test, sans suite, pas déjà fin. */
const touchOffersIntendedEnd = (choice: TextCardChoice): boolean =>
  !choiceHasNonemptyTest(choice) && !isIntendedEnd(choice) && !choice.targetNode

function choiceChipColumnHeight(choice: TextCardChoice, { touch, technical }: TextCardDensity): number {
  // Toute réponse non vide porte une rangée : ses puces, puis « + » (story 20.9 lot A).
  const chips = [...textCardChips(choice, { technical }), ...(displayedChoiceText(choice) ? [ADD_MECHANIC_CHIP] : [])]
  if (touch && touchOffersIntendedEnd(choice)) chips.push(INTENDED_END_BUTTON_LABEL)
  if (chips.length === 0) return 0
  const lengths = chips.map((chip) => chip.length)
  if (!touch) return packedRows(lengths, CHIP_ROW_CHARS, CHIP_GAP_CHARS) * CHIP_ROW_PX
  const rows = packedRows(lengths, TOUCH_CHIP_ROW_CHARS, TOUCH_CHIP_GAP_CHARS)
  return TOUCH_CHIP_ROW_TOP_PX + rows * SCENE_TOUCH_TARGET_PX + (rows - 1) * SCENE_TOUCH_TARGET_GAP_PX
}

interface TextCardDensity {
  touch: boolean
  technical: boolean
}

/** Hauteur d'une carte au palier « écrire », en vue texte sauf demande contraire. */
export function estimateTextCardHeight(
  node: Pick<Node, 'data'>,
  { touch = textCardTouchDensity(), technical = false }: Partial<TextCardDensity> = {}
): number {
  const data = (node.data ?? {}) as { line?: string; choices?: TextCardChoice[]; status?: string }
  const textLines = Math.max(1, estimateTextCardLineCount(data.line ?? ''))
  const lineBlockHeight = technical
    ? TECH_LINE_BLOCK_PADDING_PX + Math.min(TECH_MAX_LINES, textLines) * TECH_LINE_PX
    : LINE_BLOCK_PADDING_PX + Math.min(TEXT_CARD_MAX_LINES, textLines) * TEXT_CARD_LINE_PX
  const choices = data.choices ?? []
  const charsPerLine = touch ? TOUCH_CHOICE_CHARS_PER_LINE : CHOICE_CHARS_PER_LINE
  const choicesHeight = choices.reduce((total, choice) => {
    // Texte et puces à gauche, issues à droite depuis la première ligne : la plus haute des deux.
    const textColumn =
      (technical ? 1 : wrappedLines(choice.text ?? '', charsPerLine)) * CHOICE_LINE_PX +
      choiceChipColumnHeight(choice, { touch, technical })
    return total + CHOICE_PADDING_PX + Math.max(textColumn, outcomeColumnHeight(choice))
  }, 0)
  return Math.ceil(
    CARD_BORDERS_PX +
      HEADER_PX +
      (technical ? TECH_ID_ROW_PX + TECH_FOOTER_PX : 0) +
      lineBlockHeight +
      (choices.length > 0 ? choicesHeight : touch ? SCENE_TOUCH_TARGET_PX : NEXT_FOOTER_PX) +
      (touch ? SCENE_TOUCH_TARGET_PX : ADD_CHOICE_ROW_PX) +
      (data.status === 'pending' ? TEXT_CARD_PENDING_FOOTER_PX + (touch ? TOUCH_PENDING_FOOTER_EXTRA_PX : 0) : 0)
  )
}

/** Palier « lire » : en-tête (7 + 20 + 7 px et son filet), 10 px autour de la réplique, rangée de réponse. */
const READ_HEADER_PX = 35
const READ_LINE_PADDING_PX = 20
export const READ_LINE_PX = 30
export const READ_CHOICE_ROW_PX = 34
/** Palier « situer » : en-tête (9 + 20 + 9 px et son filet), 10 + 14 px autour du texte, rangée du titre. */
const SITUATE_HEADER_PX = 39
const SITUATE_BODY_PADDING_PX = 24
export const SITUATE_TITLE_ROW_PX = 43
export const SITUATE_LINE_PX = 46

/**
 * Lignes de réplique qu'une carte montre au palier « lire » : toute la place que sa hauteur au
 * palier « écrire » (celle de la disposition) laisse après l'en-tête et les réponses, deux au moins.
 * La carte ne dépasse donc jamais sa place et ne chevauche aucune voisine.
 */
export function readTierLineCount(node: Pick<Node, 'data'>): number {
  const choices = ((node.data ?? {}) as { choices?: unknown[] }).choices ?? []
  const room =
    estimateTextCardHeight(node) - READ_HEADER_PX - READ_LINE_PADDING_PX - choices.length * READ_CHOICE_ROW_PX
  return Math.min(TEXT_CARD_MAX_LINES, Math.max(2, Math.floor(room / READ_LINE_PX)))
}

/** Lignes de texte qu'une carte montre au palier « situer », sous le titre s'il y en a un. */
export function situateTierLineCount(node: Pick<Node, 'data'>, withTitle: boolean): number {
  const room =
    estimateTextCardHeight(node) -
    SITUATE_HEADER_PX -
    SITUATE_BODY_PADDING_PX -
    (withTitle ? SITUATE_TITLE_ROW_PX : 0)
  return Math.min(TEXT_CARD_MAX_LINES, Math.max(1, Math.floor(room / SITUATE_LINE_PX)))
}

/** Sous cette longueur, une phrase (« Ha. », « Hmpf. ») ne dit pas de quoi parle la carte. */
const SITUATE_MIN_SENTENCE_CHARS = 40

/**
 * Première phrase du texte visible d'une réplique (didascalies comprises, sans leurs `*`) : ce que
 * le palier « situer » montre pour dire de quoi parle la carte. Une interjection seule ne suffit
 * pas : les phrases s'enchaînent jusqu'à 40 caractères. Sans fin de phrase, tout le texte.
 */
export function firstSentence(line: string): string {
  const text = visibleDialogueBlocks(parseDialogueLine(line))
    .map((block) => block.text)
    .join(' ')
    .replace(/\*/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  // Le guillemet fermant suit l'espace (insécable ou non) de la typographie française.
  const sentenceEnd = /[.!?…]+(?:[\s\u00a0\u202f]?[»"”])?(?=\s|$)/g
  for (const end of text.matchAll(sentenceEnd)) {
    const stop = (end.index ?? 0) + end[0].length
    if (stop >= SITUATE_MIN_SENTENCE_CHARS) return text.slice(0, stop)
  }
  return text
}

/** Nom d'une carte au bout d'un lien lointain : son titre, sinon ce que la carte montre d'elle. */
export function textCardLabel(node: Pick<Node, 'id' | 'data'>): string {
  const { title, displayName, line } = (node.data ?? {}) as { title?: string; displayName?: string; line?: string }
  return (
    title?.trim() ||
    displayName?.trim() ||
    (node.id === 'START' ? 'Ouverture' : firstSentence(line ?? '') || node.id)
  )
}

/** Nom d'une carte lu par un lecteur d'écran quand elle prend le focus : son texte n'y est pas, il se lit dans les champs. */
export function textCardName({ id, data }: Pick<Node, 'id' | 'data'>): string {
  const { title, displayName, speaker, line, choices } = (data ?? {}) as Record<string, unknown>
  const written = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
  const count = Array.isArray(choices) ? choices.length : 0
  return [
    written(title) || (id === 'START' ? 'Ouverture' : 'Sans titre'),
    written(displayName) || written(speaker) || 'Locuteur à préciser',
    ...(written(line) ? [] : ['réplique vide']),
    count === 0 ? 'aucune réponse' : `${count} ${count > 1 ? 'réponses' : 'réponse'}`,
  ].join(', ')
}

/**
 * Liens tels que les cartes les dessinent : sans étiquette, la réponse est écrite sur la carte. Au
 * palier « situer », tous du même trait neutre (board `Paliers`).
 */
export function toTextCardEdges(edges: Edge[], options: { neutralOutcomes?: boolean } = {}): Edge[] {
  return edges.map((edge) => {
    // Un lien cassé garde sa couleur d'erreur.
    const neutral =
      options.neutralOutcomes === true && edge.style?.stroke === (outcomeOfHandle(edge.sourceHandle)?.color ?? null)
    if (edge.label == null && !neutral) return edge
    return {
      ...edge,
      label: undefined,
      ...(neutral && { style: { ...edge.style, stroke: EDGE_NEUTRAL_COLOR } }),
    }
  })
}

/**
 * Boîte d'un nœud du canvas des cartes (fin, carte au palier « écrire »). `technical` : la place des
 * deux vues, car une carte à courte réplique est plus haute en lentille Technique.
 */
export function textCardNodeSize(
  node: Pick<Node, 'type' | 'data'>,
  { technical = false }: { technical?: boolean } = {}
): { width: number; height: number } {
  if (node.type === 'endNode') return { width: 200, height: 80 }
  const textHeight = estimateTextCardHeight(node)
  return {
    width: textCardWidth(node),
    height: technical ? Math.max(textHeight, estimateTextCardHeight(node, { technical })) : textHeight,
  }
}

/**
 * Ordre d'entrée dans dagre : sur un arbre, il garde l'ordre d'insertion des liens entre frères.
 * Trier par l'abscisse d'avant y range donc les frères de gauche à droite comme ils l'étaient ;
 * un nœud sans position d'avant passe après ses frères.
 */
function byPreviousX<T>(items: T[], idOf: (item: T) => string, previous: Record<string, { x: number }>): T[] {
  const xOf = (item: T) => previous[idOf(item)]?.x ?? Number.POSITIVE_INFINITY
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => xOf(a.item) - xOf(b.item) || a.index - b.index)
    .map(({ item }) => item)
}

/**
 * Disposition des cartes aux hauteurs du palier « écrire ». `LR` : flux de la scène. `TB` :
 * « De haut en bas (ordre d'avant) », frères dans l'ordre de `previousPositions`.
 *
 * Les barres de test n'y comptent pas : une suite d'issue est l'enfant direct de sa réponse, et la
 * barre se range sur sa carte, hors de vue. Un lien lointain, dessiné en bout court, ne tire pas
 * sa cible : chaque carte reste dans la colonne qui suit la première à y mener.
 */
export function calculateTextCardLayout(
  nodes: Node[],
  edges: Edge[],
  options: {
    spacingMode: GraphLayoutSpacingMode
    direction?: TextCardLayoutDirection
    previousPositions?: Record<string, { x: number; y: number }>
    /** Disposer en lentille Technique : place pour les cartes telles qu'elles y sont. */
    technical?: boolean
  }
): Node[] {
  const { spacingMode, direction = 'LR', previousPositions, technical } = options
  const scale = SPACING_SCALE[spacingMode]
  const ordered = direction === 'TB' && previousPositions
  const { nodes: cards, edges: cardEdges } = projectTextCardGraph(nodes, edges)
  const farEdgeIds = findFarEdgeIds(cards, cardEdges)
  const links = sortByPortOrder(
    cards,
    cardEdges.filter((edge) => !farEdgeIds.has(edge.id))
  )
  const laidOut = calculateDagreLayout(
    ordered ? byPreviousX(cards, (node) => node.id, previousPositions) : cards,
    ordered ? byPreviousX(links, (edge) => edge.target, previousPositions) : links,
    {
      direction,
      nodeSpacing: {
        // De haut en bas, la gouttière droite est l'écart entre frères : les bouts y tiennent.
        x: (direction === 'TB' && farEdgeIds.size > 0 ? TEXT_CARD_SPACING.y : TEXT_CARD_SPACING.x) * scale,
        y: TEXT_CARD_SPACING.y * scale,
      },
      nodeSize: (node) => textCardNodeSize(node, { technical }),
    }
  )
  const positions = new Map(laidOut.map((node) => [node.id, node.position]))
  return nodes.map((node) => ({
    ...node,
    position: positions.get(node.type === 'testNode' ? cardIdOf(node.id, cards) : node.id) ?? node.position,
  }))
}

/**
 * Redisposition des cartes dans la direction enregistrée sous `nodesLRDirection` (ou celle
 * donnée) ; en `TB`, l'ordre des frères suit les positions du graphe d'avant (`nodesTB`).
 */
export function relayoutTextCards(
  nodes: Node[],
  edges: Edge[],
  layout: Record<string, unknown> | null | undefined,
  options: { spacingMode: GraphLayoutSpacingMode; technical: boolean; direction?: TextCardLayoutDirection }
): Node[] {
  const { direction = textCardsDirection(layout), ...rest } = options
  return calculateTextCardLayout(nodes, edges, {
    ...rest,
    direction,
    ...(direction === 'TB' && {
      previousPositions: (layout?.nodesTB ?? {}) as Record<string, { x: number; y: number }>,
    }),
  })
}

/** Marge laissée au-dessus d'une carte ramenée en vue. */
export const CARD_REVEAL_MARGIN_PX = 20

/**
 * Ordonnée du viewport qui amène le haut d'une carte plus haute que le canvas sous son bord
 * supérieur, quand ce haut est sorti par le dessus ou tombe dans le bas de la vue ; `null`
 * sinon (carte qui tient, ou haut déjà près du bord).
 */
export function revealTallCardViewportY(params: {
  cardY: number
  cardHeight: number
  zoom: number
  viewportY: number
  paneHeight: number
}): number | null {
  const { cardY, cardHeight, zoom, viewportY, paneHeight } = params
  if (paneHeight <= 0 || cardHeight * zoom <= paneHeight) return null
  const top = cardY * zoom + viewportY
  if (top >= 0 && top <= paneHeight / 3) return null
  return CARD_REVEAL_MARGIN_PX - cardY * zoom
}
