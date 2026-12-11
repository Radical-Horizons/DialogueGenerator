/**
 * Vue Jouer (story 20.24, lot A ; board `Jouer`) : la partie est une suite de pas rejouée depuis
 * l'ouverture à chaque rendu. Rien n'est muté : revenir retire un pas, forcer remplace une issue et
 * tronque la suite, et une édition faite ailleurs se voit aussitôt (un pas devenu invalide tronque
 * la partie là). Effets, effort et verrous passent par `scenarioPlaythroughEngine` ; la suite d'une
 * réponse testée se lit dans ses champs `test*Node`, comme dans le Script, pour que le chemin joué
 * se relise tel quel dans `scriptPathStore`.
 */
import type { Node } from 'reactflow'
import type { FlagDefinition } from '../types/flags'
import type { VisibilityEvalState } from '../types/visibilityConditions'
import type { PreviewGameSystemsState } from '../store/graphViewStore'
import type { SkillCheckIssue } from './skillChecks'
import { choiceHasNonemptyTest, isIntendedEnd, isOpenTarget } from './graphChoiceLabels'
import {
  applyPlaythroughChoice,
  findPlaythroughStartNode,
  getChoicePresentation,
  playthroughChoiceKey,
  playthroughTestDetail,
  type PlaythroughGraphContext,
  type PlaythroughTestDetail,
} from './scenarioPlaythroughEngine'
import {
  choiceIsEmpty,
  choiceIsTested,
  DEFAULT_SCRIPT_OUTCOME,
  isScriptOutcome,
  outcomeField,
  pad2,
  SCRIPT_OUTCOME_LABELS,
  scriptNodeTitle,
  type ScriptChoice,
  type ScriptNode,
  type ScriptOutcome,
  type ScriptStep,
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
    }
  | { kind: 'continue' }

/** Flags imposés par la case du rail, rangés par position (nombre de pas avant la réplique). */
export type PlayFlagOverrides = Record<number, Record<string, boolean>>

export interface PlayInitialState {
  evalState: VisibilityEvalState
  /** État courant des scores (`previewGameSystemsState`) : les tests à venir le lisent. */
  gameSystemsState: PreviewGameSystemsState
  catalogById?: Record<string, FlagDefinition>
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
}

export interface PlayChoiceView {
  index: number
  text: string
  choice: ScriptChoice
  status: 'playable' | 'locked' | 'empty'
  /** Choix verrouillé : la raison en clair (atome qui échoue, effort). */
  reason?: string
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
  /** Pas encore valides sur le graphe courant, normalisés (issue posée là où un test l'exige). */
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

function applyOverrides(state: VisibilityEvalState, overrides: Record<string, boolean> | undefined): VisibilityEvalState {
  if (!overrides || Object.keys(overrides).length === 0) return state
  return { ...state, flags: { ...state.flags, ...overrides } }
}

/** Le Script garde une issue seulement pour une réponse testée. */
export function projectScriptSteps(steps: readonly PlayStep[]): ScriptStep[] {
  const out: ScriptStep[] = []
  for (const step of steps) {
    if (step.kind !== 'choice') continue
    out.push(step.outcome === undefined ? { choiceIndex: step.choiceIndex } : { choiceIndex: step.choiceIndex, outcome: step.outcome })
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
  graph: PlaythroughGraphContext,
  steps: readonly PlayStep[],
  initial: PlayInitialState,
  overrides: PlayFlagOverrides = {},
): PlaythroughReplay {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]))
  const startId = graph.nodes.length ? findPlaythroughStartNode(graph.nodes, graph.edges) : null
  const start = startId ? resolveTarget(byId, startId) : null

  let evalState = initial.evalState
  let gameSystemsState = initial.gameSystemsState
  const replayed: ReplayedStep[] = []
  const validSteps: PlayStep[] = []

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
          : { index, text, choice, status: 'locked', reason: presentation.disabledReason, key }
      }),
    }
  }

  if (!start) return finish({ kind: 'empty' }, null)

  let node: Node = start
  for (let index = 0; ; index += 1) {
    evalState = applyOverrides(evalState, overrides[index])
    const step = steps[index]
    const choices = choicesOf(node)
    const stop = () => finish(tailAt(node), node.id)
    if (!step || node.type === 'endNode') return stop()

    if (step.kind === 'continue') {
      if (choices.length > 0) return stop()
      const next = resolveTarget(byId, (node.data as { nextNode?: unknown }).nextNode)
      if (!next) return stop()
      replayed.push({ index, node: nodeView(node), kind: 'continue' })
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
    })
    replayed.push({
      index,
      node: nodeView(node),
      kind: 'choice',
      choiceIndex: step.choiceIndex,
      choiceText: choice.text ?? '',
      resolution,
    })
    evalState = result.nextEvalState
    gameSystemsState = result.nextGameSystemsState

    let target: Node | null
    if (resolution) {
      target = resolveTarget(byId, choice[outcomeField(resolution.outcome)])
    } else if (choice.skillCheck && !choiceHasNonemptyTest(choice)) {
      // Test structuré (FR94) : la branche que le moteur résout.
      target = resolveTarget(byId, result.nextNodeId)
    } else {
      target = resolveTarget(byId, choice.targetNode)
    }
    if (!target) {
      evalState = applyOverrides(evalState, overrides[index + 1])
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
