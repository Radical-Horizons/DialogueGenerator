/**
 * Vue Jouer (story 20.24, lot A ; board `Jouer`) : la partie est une suite de pas rejouée depuis
 * l'ouverture à chaque rendu. Rien n'est muté : revenir retire un pas, forcer remplace une issue et
 * tronque la suite, et une édition faite ailleurs se voit aussitôt (un pas devenu invalide tronque
 * la partie là). Effets, effort et verrous passent par `scenarioPlaythroughEngine` ; la suite d'une
 * réponse testée se lit dans ses champs `test*Node`, comme dans le Script, pour que le chemin joué
 * se relise tel quel dans `scriptPathStore`.
 *
 * Lot B : à l'entrée d'une réplique, son flag de `consequences` est posé (la case du rail l'emporte
 * à la même position) et sa condition de visibilité est évaluée (signalée, jamais bloquante) ;
 * respect et influence se cumulent par locuteur ; les traits du PJ ne verrouillent que les choix
 * de la réplique courante (un pas déjà joué n'est pas revérifié).
 *
 * Lot C : flags compteur ou texte et réputation imposés à une position, comme les cases du rail ;
 * départ ailleurs qu'à l'ouverture (J vers une réplique jamais atteinte) ; lignes d'effet par pas
 * et répliques atteintes (couverture).
 */
import type { Node } from 'reactflow'
import type { FlagDefinition } from '../types/flags'
import type { VisibilityConditionsBlock, VisibilityEvalState } from '../types/visibilityConditions'
import type { PreviewGameSystemsState } from '../store/graphViewStore'
import type { SkillCheckIssue } from './skillChecks'
import { isIntendedEnd, isOpenTarget } from './graphChoiceLabels'
import {
  applyPlaythroughChoice,
  choiceBlockReason,
  getChoicePresentation,
  playthroughChoiceKey,
  playthroughTestDetail,
  type PlaythroughGraphContext,
  type PlaythroughTestDetail,
} from './scenarioPlaythroughEngine'
import {
  choiceIsEmpty,
  shortestScriptPaths,
  choiceIsTested,
  DEFAULT_SCRIPT_OUTCOME,
  isScriptOutcome,
  openingNode,
  outcomeField,
  pad2,
  SCRIPT_OUTCOME_LABELS,
  scriptNodeTitle,
  type ScriptChoice,
  type ScriptNode,
  type ScriptOutcome,
  type ScriptStep,
  withoutAbsentTargets,
} from './scriptPath'

/** Scores figés au moment du choix (board : `sel.a`, `sel.b`). */
export interface PlayScores {
  a: number
  b: number
}

export type PlayStep =
  | {
      kind: 'choice'
      choiceIndex: number
      /** Issue suivie : la calculée, recopiée, sauf si `forced` (« FORCER L'ISSUE »). */
      outcome?: ScriptOutcome
      scores?: PlayScores
      forced?: boolean
      /** Réplique où la partie repassait : posée par le rejeu, elle fait lire la suite au Script. */
      revisits?: string
    }
  | { kind: 'continue' }

/** Valeur d'un flag : booléen, compteur ou texte (énumération). */
export type PlayFlagValue = boolean | number | string

/** Flags imposés par le rail, rangés par position (nombre de pas avant la réplique). */
export type PlayFlagOverrides = Record<number, Record<string, PlayFlagValue>>

/** Réputations `axe::faction` imposées par le rail, rangées par position. */
export type PlayReputationOverrides = Record<number, Record<string, number>>

export interface PlayReplayOptions {
  reputation?: PlayReputationOverrides
  /** Départ de la partie (J vers une réplique jamais atteinte) ; absent : l'ouverture. */
  startNodeId?: string | null
}

/** Lignes d'effet d'un pas joué (`effectLines` du moteur). */
export interface PlayEffectLines {
  position: number
  lines: string[]
}

export interface PlayInitialState {
  evalState: VisibilityEvalState
  /** État courant des scores (`previewGameSystemsState`) : les tests à venir le lisent. */
  gameSystemsState: PreviewGameSystemsState
  catalogById?: Record<string, FlagDefinition>
  /** Traits du PJ : verrouillent les choix de la réplique courante seulement (lot B). */
  traits?: Record<string, number>
  /** Nom du PJ dans la raison d'un verrou de trait. */
  playerName?: string
}

/** Ce qui arrive à l'entrée d'une réplique (lot B). */
export interface PlayEntry {
  /** Flag posé par `consequences.flag`, s'il vaut encore `true` après la case du rail. */
  flag?: string
  /** Condition de visibilité de la réplique qui échoue à l'arrivée : l'atome en défaut. */
  warning?: string
}

/** Somme des deltas joués envers un locuteur. */
export interface PlayRelation {
  respect: number
  influence: number
}

/** Rang d'une issue (`ScriptOutcome`) → issue du moteur. */
export const ISSUE_BY_OUTCOME: readonly SkillCheckIssue[] = ['échec_critique', 'échec', 'succès', 'succès_critique']
/** Libellés longs du bloc « Résolution du test ». */
export const OUTCOME_LONG_LABELS = ['ÉCHEC CRITIQUE', 'ÉCHEC', 'RÉUSSITE', 'RÉUSSITE CRITIQUE'] as const

export function outcomeOfIssue(issue: SkillCheckIssue): ScriptOutcome {
  return ISSUE_BY_OUTCOME.indexOf(issue) as ScriptOutcome
}

export interface PlayResolution {
  /** Test brut (`Raison+Artisanat:12`). */
  test: string
  /** `null` : test incomplet, rien à calculer. */
  detail: PlaythroughTestDetail | null
  calculated: ScriptOutcome
  outcome: ScriptOutcome
  forced: boolean
}

export interface PlayNodeView {
  id: string
  speaker: string
  line: string
  title: string
}

export interface ReplayedStep {
  /** Rang du pas dans la partie. */
  index: number
  node: PlayNodeView
  kind: 'choice' | 'continue'
  choiceIndex?: number
  choiceText?: string
  resolution?: PlayResolution
  entry: PlayEntry
}

export interface PlayChoiceView {
  index: number
  text: string
  choice: ScriptChoice
  status: 'playable' | 'locked' | 'empty'
  /** Choix verrouillé : la raison en clair (atome qui échoue, effort). */
  reason?: string
  /** Verrouillé par un trait du PJ (et non masqué ni bloqué par l'effort, prioritaires). */
  traitLocked?: true
  /** Clé de session : « ✓ TESTÉ ». */
  key: string
}

export type PlayTail =
  | { kind: 'empty' }
  | { kind: 'choices'; node: PlayNodeView; choices: PlayChoiceView[] }
  | { kind: 'continue'; node: PlayNodeView; targetId: string }
  /** Suite à écrire : réponse (et issue) sans réplique, ou suite directe absente. */
  | { kind: 'missing'; parentNodeId: string; choiceIndex: number | null; outcome: ScriptOutcome | null }
  /** Fin voulue (■ FIN), réplique sans réponse ni suite, ou nœud de fin. */
  | { kind: 'end'; nodeId: string }

export interface PlaythroughReplay {
  startId: string | null
  steps: ReplayedStep[]
  /** Pas encore valides sur le graphe courant, normalisés (issue là où un test l'exige, réplique relue). */
  validSteps: PlayStep[]
  tail: PlayTail
  /** Réplique courante (choix, continuer) ou dernière atteinte ; `null` sans ouverture. */
  currentNodeId: string | null
  /** État des flags à la position courante, flags imposés compris. */
  evalState: VisibilityEvalState
  gameSystemsState: PreviewGameSystemsState
  /** Chemin du Script : un pas par réponse jouée (« Continuer » n'y entre pas). */
  scriptSteps: ScriptStep[]
  /** Fil de la barre de vue : `START › 01 › RÉUSSITE › 02`. */
  crumbs: string[]
  /** Entrée de la réplique courante (choix, continuer, fin sur la réplique) ; `null` sinon. */
  currentEntry: PlayEntry | null
  /** Deltas joués, par locuteur de la réplique où la réponse a été jouée. */
  relations: Record<string, PlayRelation>
  /** Flag → id de la réplique qui l'a posé (absent si la case du rail l'a retiré depuis). */
  flagSources: Record<string, string>
  /** La partie part d'ailleurs que l'ouverture (départ de J). */
  startOverridden: boolean
  /** Lignes d'effet de chaque pas joué, dans l'ordre. */
  effects: PlayEffectLines[]
  /** Répliques où la partie est entrée, dans l'ordre. */
  reachedNodeIds: string[]
}

const hasText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''

function nodeView(node: Node): PlayNodeView {
  const data = (node.data ?? {}) as ScriptNode
  return {
    id: node.id,
    speaker: hasText(data.speaker) ? data.speaker.trim() : '',
    line: typeof data.line === 'string' ? data.line : '',
    title: scriptNodeTitle({ id: node.id, title: data.title, displayName: data.displayName }),
  }
}

function choicesOf(node: Node): ScriptChoice[] {
  const raw = (node.data as { choices?: unknown } | undefined)?.choices
  return Array.isArray(raw) ? (raw as ScriptChoice[]) : []
}

/** Le graphe lu comme le Script : une réponse testée dont la cible n'existe pas suit ses issues. */
function playableNodes(nodes: Node[]): Node[] {
  const ids = new Set(nodes.filter((node) => node.type !== 'testNode').map((node) => node.id))
  return nodes.map((node) => {
    const written = choicesOf(node)
    const choices = withoutAbsentTargets(written, ids)
    return choices === written ? node : { ...node, data: { ...node.data, choices } }
  })
}

function applyOverrides(
  state: VisibilityEvalState,
  overrides: Record<string, PlayFlagValue> | undefined,
  reputation?: Record<string, number>,
): VisibilityEvalState {
  const hasFlags = overrides && Object.keys(overrides).length > 0
  const hasReputation = reputation && Object.keys(reputation).length > 0
  if (!hasFlags && !hasReputation) return state
  return {
    ...state,
    flags: hasFlags ? { ...state.flags, ...overrides } : state.flags,
    reputation: hasReputation ? { ...state.reputation, ...reputation } : state.reputation,
  }
}

/** Flag que pose une réplique à l'entrée (`consequences.flag`), s'il est écrit. */
function consequenceFlag(node: Node): string | null {
  const consequences = (node.data as { consequences?: { flag?: unknown } } | undefined)?.consequences
  const flag = consequences?.flag
  return typeof flag === 'string' && flag.trim() ? flag.trim() : null
}

const finiteDelta = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0)

/** Le Script garde une issue seulement pour une réponse testée, une réplique seulement si elle est relue. */
export function projectScriptSteps(steps: readonly PlayStep[]): ScriptStep[] {
  const out: ScriptStep[] = []
  for (const step of steps) {
    if (step.kind !== 'choice') continue
    const { choiceIndex, outcome, revisits } = step
    out.push({ choiceIndex, ...(outcome === undefined ? {} : { outcome }), ...(revisits ? { revisits } : {}) })
  }
  return out
}

export function countPlayedChoices(steps: readonly PlayStep[]): number {
  return steps.filter((step) => step.kind === 'choice').length
}

/** « AUCUN CHOIX », « 1 CHOIX », « 3 CHOIX ». */
export function playCountLabel(count: number): string {
  if (count === 0) return 'AUCUN CHOIX'
  return `${count} CHOIX`
}

/** Réplique jouable que vise `target` : ni ouverte (`END`, vide), ni absente, ni barre de test. */
function resolveTarget(byId: Map<string, Node>, target: unknown): Node | null {
  if (typeof target !== 'string' || isOpenTarget(target)) return null
  const node = byId.get(target)
  return node && node.type !== 'testNode' ? node : null
}

/**
 * Rejoue `steps` depuis l'ouverture. Un pas invalide (réponse absente ou vide, choix verrouillé,
 * « Continuer » sans suite) arrête le rejeu : il n'entre pas dans `validSteps`.
 */
export function replayPlaythrough(
  { nodes: writtenNodes, ...context }: PlaythroughGraphContext,
  steps: readonly PlayStep[],
  initial: PlayInitialState,
  overrides: PlayFlagOverrides = {},
  options: PlayReplayOptions = {},
): PlaythroughReplay {
  const graph = { ...context, nodes: playableNodes(writtenNodes) }
  const byId = new Map(graph.nodes.map((node) => [node.id, node]))
  const reputationOverrides = options.reputation ?? {}
  const startId = openingNode(graph.nodes)?.id ?? null
  const chosenStart = options.startNodeId ? resolveTarget(byId, options.startNodeId) : null
  const start = chosenStart ?? (startId ? resolveTarget(byId, startId) : null)
  const startOverridden = Boolean(chosenStart && chosenStart.id !== startId)

  // Les flags posés par une réplique figurent dans l'état (et le rail) dès l'ouverture, à faux.
  let evalState = initial.evalState
  for (const node of graph.nodes) {
    const flag = consequenceFlag(node)
    if (flag && evalState.flags[flag] === undefined) {
      evalState = { ...evalState, flags: { ...evalState.flags, [flag]: false } }
    }
  }
  let gameSystemsState = initial.gameSystemsState
  const replayed: ReplayedStep[] = []
  const validSteps: PlayStep[] = []
  const relations: Record<string, PlayRelation> = {}
  const flagSources: Record<string, string> = {}
  const effects: PlayEffectLines[] = []
  const reachedNodeIds: string[] = []
  let currentEntry: PlayEntry | null = null

  /** Réglages du rail à cette position : ils l'emportent ; un flag qui n'est plus vrai perd sa source. */
  const override = (position: number) => {
    const flags = overrides[position]
    evalState = applyOverrides(evalState, flags, reputationOverrides[position])
    for (const [flagId, value] of Object.entries(flags ?? {})) {
      if (value !== true) delete flagSources[flagId]
    }
  }

  /**
   * Entrée d'une réplique : sa condition d'entrée se lit sur l'état d'arrivée (avant son propre
   * flag, cases du rail comprises — une réplique « vue une fois » ne se signale pas elle-même),
   * puis son flag est posé et les cases du rail l'emportent.
   */
  const enter = (node: Node, position: number): PlayEntry => {
    const block = (node.data as { visibilityConditions?: VisibilityConditionsBlock } | undefined)?.visibilityConditions
    reachedNodeIds.push(node.id)
    const warning = choiceBlockReason(
      block,
      applyOverrides(evalState, overrides[position], reputationOverrides[position]),
    )
    const flag = consequenceFlag(node)
    if (flag) {
      evalState = { ...evalState, flags: { ...evalState.flags, [flag]: true } }
      flagSources[flag] = node.id
    }
    override(position)
    const entry: PlayEntry = {}
    if (flag && evalState.flags[flag] === true) entry.flag = flag
    if (warning) entry.warning = warning
    return entry
  }

  const finish = (tail: PlayTail, currentNodeId: string | null): PlaythroughReplay => ({
    startId: start?.id ?? null,
    steps: replayed,
    validSteps,
    tail,
    currentNodeId,
    evalState,
    gameSystemsState,
    scriptSteps: projectScriptSteps(validSteps),
    crumbs: start ? buildCrumbs(start.id, validSteps) : [],
    currentEntry,
    relations,
    flagSources,
    startOverridden,
    effects,
    reachedNodeIds,
  })

  /** Ce qui attend le joueur sur `node` : ses choix, « Continuer », une suite à écrire ou la fin. */
  const tailAt = (node: Node): PlayTail => {
    if (node.type === 'endNode') return { kind: 'end', nodeId: node.id }
    const choices = choicesOf(node)
    if (choices.length === 0) {
      const nextRaw = (node.data as { nextNode?: unknown }).nextNode
      if (typeof nextRaw !== 'string' || isOpenTarget(nextRaw)) return { kind: 'end', nodeId: node.id }
      const next = resolveTarget(byId, nextRaw)
      if (!next) return { kind: 'missing', parentNodeId: node.id, choiceIndex: null, outcome: null }
      return { kind: 'continue', node: nodeView(node), targetId: next.id }
    }
    const ctx = {
      evalState,
      gameSystemsState,
      visitedChoiceKeys: {},
      forcedSkillCheckIssue: null,
      catalogById: initial.catalogById,
      ...(initial.traits ? { traits: initial.traits, playerName: initial.playerName } : {}),
    }
    return {
      kind: 'choices',
      node: nodeView(node),
      choices: choices.map((choice, index): PlayChoiceView => {
        const key = playthroughChoiceKey(node.id, index)
        const text = typeof choice.text === 'string' ? choice.text : ''
        if (choiceIsEmpty(choice)) return { index, text, choice, status: 'empty', key }
        const presentation = getChoicePresentation(
          node.id,
          index,
          choice as Parameters<typeof getChoicePresentation>[2],
          ctx,
        )
        return presentation.selectable
          ? { index, text, choice, status: 'playable', key }
          : {
              index,
              text,
              choice,
              status: 'locked',
              reason: presentation.disabledReason,
              key,
              ...(presentation.status === 'trait_blocked' ? { traitLocked: true as const } : {}),
            }
      }),
    }
  }

  if (!start) return finish({ kind: 'empty' }, null)

  let node: Node = start
  for (let index = 0; ; index += 1) {
    const entry = enter(node, index)
    currentEntry = entry
    const step = steps[index]
    const choices = choicesOf(node)
    const stop = () => finish(tailAt(node), node.id)
    if (!step || node.type === 'endNode') return stop()

    if (step.kind === 'continue') {
      if (choices.length > 0) return stop()
      const next = resolveTarget(byId, (node.data as { nextNode?: unknown }).nextNode)
      if (!next) return stop()
      replayed.push({ index, node: nodeView(node), kind: 'continue', entry })
      validSteps.push({ kind: 'continue' })
      node = next
      continue
    }

    const choice = choices[step.choiceIndex]
    if (!choice || choiceIsEmpty(choice)) return stop()
    const result = applyPlaythroughChoice(
      node.id,
      step.choiceIndex,
      graph,
      evalState,
      gameSystemsState,
      initial.catalogById,
      null,
    )
    if ('error' in result) return stop()

    let resolution: PlayResolution | undefined
    if (choiceIsTested(choice)) {
      const test = String(choice.test)
      const live = playthroughTestDetail(test, gameSystemsState)
      // Scores figés au moment du choix ; sans eux (pas ancien), ceux de l'état courant.
      const detail =
        live && step.scores
          ? playthroughTestDetail(test, {
              attributes: { [live.attribute]: step.scores.a },
              skills: { [live.skill]: step.scores.b },
            })
          : live
      const calculated = detail ? outcomeOfIssue(detail.issue) : DEFAULT_SCRIPT_OUTCOME
      // Une issue non forcée suit le calcul courant (DD ou test changés depuis le choix).
      const outcome = step.forced && isScriptOutcome(step.outcome) ? step.outcome : calculated
      resolution = { test, detail, calculated, outcome, forced: outcome !== calculated }
    }
    validSteps.push({
      kind: 'choice',
      choiceIndex: step.choiceIndex,
      ...(resolution ? { outcome: resolution.outcome } : {}),
      ...(step.scores ? { scores: step.scores } : {}),
      ...(resolution && step.forced ? { forced: true } : {}),
      ...(reachedNodeIds.indexOf(node.id) < reachedNodeIds.length - 1 ? { revisits: node.id } : {}),
    })
    replayed.push({
      index,
      node: nodeView(node),
      kind: 'choice',
      choiceIndex: step.choiceIndex,
      choiceText: choice.text ?? '',
      resolution,
      entry,
    })
    if (result.effectLines.length > 0) effects.push({ position: index, lines: result.effectLines })
    evalState = result.nextEvalState
    for (const flagId of Object.keys(flagSources)) {
      if (evalState.flags[flagId] !== true) delete flagSources[flagId]
    }
    gameSystemsState = result.nextGameSystemsState
    currentEntry = null
    const speaker = nodeView(node).speaker
    const respect = finiteDelta(choice.respectDelta)
    const influence = finiteDelta(choice.influenceDelta)
    if (speaker && (respect || influence)) {
      const previous = relations[speaker] ?? { respect: 0, influence: 0 }
      relations[speaker] = { respect: previous.respect + respect, influence: previous.influence + influence }
    }

    let target: Node | null
    if (resolution) {
      target = resolveTarget(byId, choice[outcomeField(resolution.outcome)])
    } else {
      target = resolveTarget(byId, choice.targetNode)
    }
    if (!target) {
      override(index + 1)
      if (!resolution && isIntendedEnd(choice)) return finish({ kind: 'end', nodeId: node.id }, node.id)
      return finish(
        { kind: 'missing', parentNodeId: node.id, choiceIndex: step.choiceIndex, outcome: resolution?.outcome ?? null },
        node.id,
      )
    }
    node = target
  }
}

function buildCrumbs(startId: string, steps: readonly PlayStep[]): string[] {
  const crumbs = [startId]
  for (const step of steps) {
    if (step.kind !== 'choice') continue
    crumbs.push(pad2(step.choiceIndex + 1))
    if (step.outcome !== undefined) crumbs.push(SCRIPT_OUTCOME_LABELS[step.outcome])
  }
  return crumbs
}

/**
 * Pas qui mènent de l'ouverture à `targetId` par le plus court chemin du Script
 * (`shortestScriptPaths`), « Continuer » insérés sur les répliques sans réponse, issues imposées.
 * `null` : réplique jamais atteinte depuis l'ouverture.
 */
export function playPathTo(graph: PlaythroughGraphContext, targetId: string): PlayStep[] | null {
  const scriptNodes = graph.nodes
    .filter((node) => node.type !== 'testNode')
    .map((node) => ({ ...(node.data as ScriptNode), id: node.id }))
  const path = shortestScriptPaths(scriptNodes).get(targetId)
  if (!path) return null
  const nodes = playableNodes(graph.nodes)
  const byId = new Map(nodes.map((node) => [node.id, node]))
  let node = openingNode(nodes)
  const steps: PlayStep[] = []
  let next = 0
  for (let guard = 0; node && node.id !== targetId && guard <= graph.nodes.length; guard += 1) {
    const choices = choicesOf(node)
    if (choices.length === 0) {
      const target = resolveTarget(byId, (node.data as { nextNode?: unknown }).nextNode)
      if (!target) return steps
      steps.push({ kind: 'continue' })
      node = target
      continue
    }
    const scriptStep = path[next]
    next += 1
    if (!scriptStep) return steps
    const choice = choices[scriptStep.choiceIndex]
    if (!choice) return steps
    if (scriptStep.outcome !== undefined) {
      steps.push({ kind: 'choice', choiceIndex: scriptStep.choiceIndex, outcome: scriptStep.outcome, forced: true })
      node = resolveTarget(byId, choice[outcomeField(scriptStep.outcome)]) ?? undefined
    } else {
      steps.push({ kind: 'choice', choiceIndex: scriptStep.choiceIndex })
      node = resolveTarget(byId, choice.targetNode) ?? undefined
    }
  }
  return steps
}
