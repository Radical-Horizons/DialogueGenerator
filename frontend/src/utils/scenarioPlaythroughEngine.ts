/**
 * Moteur pur de navigation playthrough (Preview scénario mode Visual Novel).
 */
import type { Edge, Node } from 'reactflow'
import type { FlagDefinition } from '../types/flags'
import type { ChoiceEffect } from '../types/choiceEffects'
import type { VisibilityConditionsBlock, VisibilityEvalState } from '../types/visibilityConditions'
import type { PreviewGameSystemsState } from '../store/graphViewStore'
import type { GraphStructure } from './graphStructure'
import { evaluateVisibilityConditions, formatConditionAtomSummary } from './visibilityConditions'
import { applyChoiceEffectsToEvalState } from './choiceEffects'
import { linesForAppliedChoiceEffects } from './previewEffectHistory'
import { evaluateChoiceEffortAccess } from './effortPreview'
import {
  evaluateSkillCheck,
  formatSkillCheckSummary,
  getChoiceSkillCheckPreview,
  type SkillCheckDefinition,
  type SkillCheckIssue,
} from './skillChecks'
import { parseAttributeSkillTest } from './attributeSkillTest'
import { TEST_RESULT_EDGE_CONFIG } from './graphEdgeBuilders'

export type PlaythroughChoiceStatus = 'untested' | 'tested' | 'masked' | 'effort_blocked' | 'trait_blocked'

export interface PlaythroughChoicePresentation {
  index: number
  text: string
  status: PlaythroughChoiceStatus
  disabledReason?: string
  skillCheckSummary?: string
  hasEffects: boolean
  selectable: boolean
}

export interface PlaythroughStep {
  kind: 'dialogue' | 'test' | 'end'
  nodeId: string
  speaker?: string
  line?: string
  choices: PlaythroughChoicePresentation[]
  continueTarget?: string
  testSummary?: string
  testIssue?: SkillCheckIssue
  autoAdvanceTarget?: string
}

export interface PlaythroughCoverage {
  visitedNodeCount: number
  totalDialogueNodes: number
  untestedChoiceCount: number
  totalAccessibleChoiceCount: number
}

export interface PlaythroughGraphContext {
  nodes: Node[]
  edges: Edge[]
}

export interface PlaythroughRuntimeContext {
  evalState: VisibilityEvalState
  gameSystemsState: PreviewGameSystemsState
  visitedChoiceKeys: Record<string, true>
  forcedSkillCheckIssue: SkillCheckIssue | null
  catalogById?: Record<string, FlagDefinition>
  /**
   * Valeurs des traits du PJ (vue Jouer, story 20.24 lot B). Absent : les exigences de trait
   * ne sont pas simulées (aperçu de scénario de `/`, rejeu des pas déjà joués).
   */
  traits?: Record<string, number>
  /** Nom du PJ de la fiche, dans la raison d'un verrou de trait ; « PJ » par défaut. */
  playerName?: string
}

/** Exigence de trait d'une réponse (`traitRequirements`). */
export interface PlaythroughTraitRequirement {
  trait?: string
  minValue?: number
}

/** Chiffre en mono avec le signe moins typographique (« −20 »). */
const signedNumber = (value: number) => String(value).replace(/^-/, '−')

/**
 * Raison du verrou de trait : la première exigence en défaut (« EMPATHIQUE ≥ 5 — URESAÏR : 3 »),
 * `undefined` si toutes sont satisfaites. Un trait sans valeur vaut 0.
 */
export function traitBlockReason(
  requirements: readonly PlaythroughTraitRequirement[] | undefined,
  traits: Record<string, number>,
  playerName?: string,
): string | undefined {
  const upper = (value: string) => value.toLocaleUpperCase('fr-FR')
  for (const requirement of requirements ?? []) {
    const trait = requirement.trait?.trim()
    if (!trait) continue
    const min = requirement.minValue ?? 0
    const value = traits[trait] ?? 0
    if (value < min) {
      return `${upper(trait)} ≥ ${signedNumber(min)} — ${upper(playerName?.trim() || 'PJ')} : ${signedNumber(value)}`
    }
  }
  return undefined
}

/** Clé stable pour un choix visité dans la session. */
export function playthroughChoiceKey(nodeId: string, choiceIndex: number): string {
  return `${nodeId}::${choiceIndex}`
}

function nodeById(nodes: Node[], id: string): Node | undefined {
  return nodes.find((n) => n.id === id)
}

function dialogueData(node: Node): {
  speaker?: string
  line?: string
  choices?: unknown[]
  nextNode?: string
  visibilityConditions?: VisibilityConditionsBlock
} {
  return (node.data ?? {}) as {
    speaker?: string
    line?: string
    choices?: unknown[]
    nextNode?: string
    visibilityConditions?: VisibilityConditionsBlock
  }
}

/**
 * Raison en clair d'une condition de visibilité qui échoue (atome en défaut), `undefined` si elle
 * est remplie. Sert aux choix et, dans la vue Jouer, à la condition d'entrée d'une réplique.
 */
export function choiceBlockReason(
  block: VisibilityConditionsBlock | undefined,
  state: VisibilityEvalState,
): string | undefined {
  if (!block?.items?.length) return undefined
  const result = evaluateVisibilityConditions(block, state)
  if (result.satisfied) return undefined
  // L'atome qui échoue (vue Jouer, story 20.24) : en ET, le premier en échec ; en OU, tous échouent.
  const failing = block.items.find(
    (atom) =>
      atom &&
      'kind' in atom &&
      !evaluateVisibilityConditions({ combinator: 'AND', items: [atom] }, state).satisfied,
  )
  if (failing) {
    return formatConditionAtomSummary(failing)
  }
  return 'Condition non satisfaite'
}

/** Détail chiffré d'un test `Attribut+Compétence:DD` (vue Jouer, story 20.24) : sans dé. */
export interface PlaythroughTestDetail {
  attribute: string
  skill: string
  /** Valeur de l'attribut lue dans l'état donné. */
  a: number
  /** Valeur de la compétence lue dans l'état donné. */
  b: number
  score: number
  dc: number
  issue: SkillCheckIssue
}

/**
 * Score et issue calculée d'un test au format Unity ; `null` si le test est incomplet (attribut,
 * compétence ou DD manquant).
 */
export function playthroughTestDetail(
  test: string | undefined,
  scores: { attributes: Record<string, number>; skills: Record<string, number> },
): PlaythroughTestDetail | null {
  const parts = parseAttributeSkillTest(test)
  const dc = Number(parts.dc)
  if (!parts.attribute || !parts.skill || !parts.dc || !Number.isFinite(dc)) return null
  const check: SkillCheckDefinition = { attributeId: parts.attribute, skillId: parts.skill, dc }
  const result = evaluateSkillCheck(check, scores)
  return {
    attribute: parts.attribute,
    skill: parts.skill,
    a: scores.attributes[parts.attribute] ?? 0,
    b: scores.skills[parts.skill] ?? 0,
    score: result.score,
    dc,
    issue: result.issue,
  }
}

/**
 * Trouve le nœud de départ : id START, sinon racine sans arête entrante.
 */
export function findPlaythroughStartNode(
  nodes: GraphStructure['nodes'],
  edges: GraphStructure['edges'],
): string | null {
  const explicit = nodes.find((n) => n.id === 'START')
  if (explicit) return explicit.id

  const targets = new Set(edges.map((e) => e.target))
  const roots = nodes.filter((n) => n.type !== 'endNode' && !targets.has(n.id))
  if (roots.length === 1) return roots[0].id
  const dialogueRoots = roots.filter((n) => n.type === 'dialogueNode')
  if (dialogueRoots.length === 1) return dialogueRoots[0].id
  if (roots.length > 0) return roots[0].id
  return nodes.find((n) => n.type === 'dialogueNode')?.id ?? null
}

function skillStateFromPreview(gs: PreviewGameSystemsState) {
  return { attributes: gs.attributes, skills: gs.skills }
}

function resolveTestNodeTarget(
  testNode: Node,
  issue: SkillCheckIssue,
  edges: Edge[],
): string | null {
  const data = testNode.data as Record<string, string | undefined>
  const nodeFieldMap: Record<SkillCheckIssue, string> = {
    succès_critique: 'criticalSuccessNode',
    succès: 'successNode',
    échec: 'failureNode',
    échec_critique: 'criticalFailureNode',
  }
  const key = nodeFieldMap[issue]
  if (data[key]) return data[key] as string

  const handleMap: Record<SkillCheckIssue, string> = {
    succès_critique: 'critical-success',
    succès: 'success',
    échec: 'failure',
    échec_critique: 'critical-failure',
  }
  const handleId = handleMap[issue]
  const edge = edges.find((e) => e.source === testNode.id && e.sourceHandle === handleId)
  if (edge?.target) return edge.target

  for (const config of TEST_RESULT_EDGE_CONFIG) {
    const fallbackEdge = edges.find(
      (e) => e.source === testNode.id && e.sourceHandle === config.handleId,
    )
    if (fallbackEdge?.target) return fallbackEdge.target
  }
  return null
}

function evaluateLegacyTestNode(
  testNode: Node,
  ctx: PlaythroughRuntimeContext,
): { issue: SkillCheckIssue; summary: string } | null {
  const rawTest = (testNode.data as { test?: string }).test
  if (!rawTest?.trim()) return null
  const parts = parseAttributeSkillTest(rawTest)
  const dc = Number(parts.dc)
  if (!parts.attribute || !parts.skill || !Number.isFinite(dc)) return null
  const check: SkillCheckDefinition = {
    attributeId: parts.attribute,
    skillId: parts.skill,
    dc,
  }
  const result = evaluateSkillCheck(check, skillStateFromPreview(ctx.gameSystemsState))
  const issue = ctx.forcedSkillCheckIssue ?? result.issue
  return {
    issue,
    summary: formatSkillCheckSummary(check, { ...result, issue }),
  }
}

function resolveChoiceTarget(
  choice: {
    targetNode?: string
    skillCheck?: SkillCheckDefinition
    test?: string
    testCriticalFailureNode?: string
    testFailureNode?: string
    testSuccessNode?: string
    testCriticalSuccessNode?: string
  },
  ctx: PlaythroughRuntimeContext,
  graph: PlaythroughGraphContext,
  sourceNodeId: string,
  choiceIndex: number,
): { nextNodeId: string | null; skillMessage?: string } {
  const skillPreview = getChoiceSkillCheckPreview(choice, skillStateFromPreview(ctx.gameSystemsState))
  if (choice.skillCheck && skillPreview) {
    const issue = ctx.forcedSkillCheckIssue ?? skillPreview.issue
    const targetFromBranch = choice.skillCheck.branches?.[issue] ?? skillPreview.targetNode
    if (targetFromBranch) {
      return {
        nextNodeId: targetFromBranch,
        skillMessage: formatSkillCheckSummary(choice.skillCheck, { ...skillPreview, issue }),
      }
    }
  }

  if (choice.test?.trim()) {
    const legacyId = `test-node-${sourceNodeId}-choice-${choiceIndex}`
    const testNode = nodeById(graph.nodes, legacyId)
    if (testNode) {
      const evalResult = evaluateLegacyTestNode(testNode, ctx)
      if (evalResult) {
        const target = resolveTestNodeTarget(testNode, evalResult.issue, graph.edges)
        return { nextNodeId: target, skillMessage: evalResult.summary }
      }
    }
    const parts = parseAttributeSkillTest(choice.test)
    const issueFieldMap: Record<SkillCheckIssue, keyof typeof choice> = {
      succès_critique: 'testCriticalSuccessNode',
      succès: 'testSuccessNode',
      échec: 'testFailureNode',
      échec_critique: 'testCriticalFailureNode',
    }
    const check: SkillCheckDefinition = {
      attributeId: parts.attribute,
      skillId: parts.skill,
      dc: Number(parts.dc),
    }
    const result = evaluateSkillCheck(check, skillStateFromPreview(ctx.gameSystemsState))
    const issue = ctx.forcedSkillCheckIssue ?? result.issue
    const field = issueFieldMap[issue]
    const target = choice[field] as string | undefined
    if (target) {
      return {
        nextNodeId: target,
        skillMessage: formatSkillCheckSummary(check, { ...result, issue }),
      }
    }
  }

  if (choice.targetNode) {
    return { nextNodeId: choice.targetNode }
  }

  return { nextNodeId: null }
}

export function getChoicePresentation(
  nodeId: string,
  choiceIndex: number,
  choice: {
    text?: string
    visibilityConditions?: VisibilityConditionsBlock
    effortCost?: number
    choiceEffects?: ChoiceEffect[]
    skillCheck?: SkillCheckDefinition
    traitRequirements?: PlaythroughTraitRequirement[]
  },
  ctx: PlaythroughRuntimeContext,
): PlaythroughChoicePresentation {
  const text = choice.text?.trim() || `Choix ${choiceIndex + 1}`
  const key = playthroughChoiceKey(nodeId, choiceIndex)
  const tested = Boolean(ctx.visitedChoiceKeys[key])
  const maskReason = choiceBlockReason(choice.visibilityConditions, ctx.evalState)
  const effortAccess = evaluateChoiceEffortAccess(choice, {
    availablePool: ctx.gameSystemsState.effortPool,
  })
  const skillPreview = getChoiceSkillCheckPreview(choice, skillStateFromPreview(ctx.gameSystemsState))
  const skillCheckSummary =
    choice.skillCheck && skillPreview
      ? formatSkillCheckSummary(choice.skillCheck, skillPreview)
      : undefined

  if (maskReason) {
    return {
      index: choiceIndex,
      text,
      status: 'masked',
      disabledReason: maskReason,
      skillCheckSummary,
      hasEffects: Boolean(choice.choiceEffects?.length),
      selectable: false,
    }
  }
  if (!effortAccess.accessible) {
    return {
      index: choiceIndex,
      text,
      status: 'effort_blocked',
      disabledReason: effortAccess.disabledReason,
      skillCheckSummary,
      hasEffects: Boolean(choice.choiceEffects?.length),
      selectable: false,
    }
  }
  // Visibilité et effort gardent la priorité sur le trait.
  const traitReason = ctx.traits ? traitBlockReason(choice.traitRequirements, ctx.traits, ctx.playerName) : undefined
  if (traitReason) {
    return {
      index: choiceIndex,
      text,
      status: 'trait_blocked',
      disabledReason: traitReason,
      skillCheckSummary,
      hasEffects: Boolean(choice.choiceEffects?.length),
      selectable: false,
    }
  }
  return {
    index: choiceIndex,
    text,
    status: tested ? 'tested' : 'untested',
    skillCheckSummary,
    hasEffects: Boolean(choice.choiceEffects?.length),
    selectable: true,
  }
}

/**
 * Résout l'écran courant pour le nœud donné.
 */
export function resolvePlaythroughStep(
  nodeId: string,
  graph: PlaythroughGraphContext,
  ctx: PlaythroughRuntimeContext,
): PlaythroughStep | null {
  const node = nodeById(graph.nodes, nodeId)
  if (!node) return null

  if (node.type === 'endNode') {
    return { kind: 'end', nodeId, line: 'Fin du dialogue.', choices: [] }
  }

  if (node.type === 'testNode') {
    const evalResult = evaluateLegacyTestNode(node, ctx)
    const issue = evalResult?.issue ?? 'succès'
    const autoTarget = resolveTestNodeTarget(node, issue, graph.edges)
    return {
      kind: 'test',
      nodeId,
      line: (node.data as { line?: string }).line,
      testSummary: evalResult?.summary,
      testIssue: issue,
      autoAdvanceTarget: autoTarget ?? undefined,
      choices: [],
    }
  }

  const data = dialogueData(node)
  const nodeBlockReason = choiceBlockReason(data.visibilityConditions, ctx.evalState)
  const choicesRaw = (data.choices ?? []) as Array<{
    text?: string
    visibilityConditions?: VisibilityConditionsBlock
    effortCost?: number
    choiceEffects?: ChoiceEffect[]
    skillCheck?: SkillCheckDefinition
    targetNode?: string
    test?: string
  }>

  const choices = choicesRaw.map((ch, idx) => getChoicePresentation(nodeId, idx, ch, ctx))
  const hasChoices = choices.length > 0

  return {
    kind: 'dialogue',
    nodeId,
    speaker: data.speaker,
    line: nodeBlockReason ? `[Masqué] ${nodeBlockReason}` : data.line,
    choices: hasChoices ? choices : [],
    continueTarget: !hasChoices ? data.nextNode : undefined,
  }
}

export interface PlaythroughChoiceResult {
  nextNodeId: string | null
  effectLines: string[]
  skillMessage?: string
  effortCost: number
  choiceKey: string
  nextEvalState: VisibilityEvalState
  nextGameSystemsState: PreviewGameSystemsState
}

/**
 * Applique un choix : effets, effort, résolution cible. Les exigences de trait ne sont vérifiées
 * que si `traitCheck` est passé : la vue Jouer rejoue ses pas sans lui (un pas valide quand il a
 * été joué le reste si le trait baisse ensuite).
 */
export function applyPlaythroughChoice(
  nodeId: string,
  choiceIndex: number,
  graph: PlaythroughGraphContext,
  evalState: VisibilityEvalState,
  gameSystemsState: PreviewGameSystemsState,
  catalogById: Record<string, FlagDefinition> | undefined,
  forcedSkillCheckIssue: SkillCheckIssue | null,
  traitCheck?: { traits: Record<string, number>; playerName?: string },
): PlaythroughChoiceResult | { error: string } {
  const node = nodeById(graph.nodes, nodeId)
  if (!node || node.type !== 'dialogueNode') {
    return { error: 'Nœud dialogue introuvable.' }
  }
  const data = dialogueData(node)
  const choices = (data.choices ?? []) as Array<{
    text?: string
    visibilityConditions?: VisibilityConditionsBlock
    effortCost?: number
    choiceEffects?: ChoiceEffect[]
    skillCheck?: SkillCheckDefinition
    targetNode?: string
    test?: string
    testCriticalFailureNode?: string
    testFailureNode?: string
    testSuccessNode?: string
    testCriticalSuccessNode?: string
    traitRequirements?: PlaythroughTraitRequirement[]
  }>
  const choice = choices[choiceIndex]
  if (!choice) return { error: 'Choix invalide.' }

  const ctx: PlaythroughRuntimeContext = {
    evalState,
    gameSystemsState,
    visitedChoiceKeys: {},
    forcedSkillCheckIssue,
    catalogById,
    ...(traitCheck ? { traits: traitCheck.traits, playerName: traitCheck.playerName } : {}),
  }
  const presentation = getChoicePresentation(nodeId, choiceIndex, choice, ctx)
  if (!presentation.selectable) {
    return { error: presentation.disabledReason ?? 'Choix inaccessible.' }
  }

  const prevEval = evalState
  const effects = choice.choiceEffects ?? []
  const nextEval = applyChoiceEffectsToEvalState(prevEval, effects, catalogById)
  const effectLines = linesForAppliedChoiceEffects(prevEval, effects, catalogById)

  const effortAccess = evaluateChoiceEffortAccess(choice, {
    availablePool: gameSystemsState.effortPool,
  })
  const cost = effortAccess.cost
  const nextGs: PreviewGameSystemsState = {
    ...gameSystemsState,
    effortPool: Math.max(0, gameSystemsState.effortPool - cost),
  }

  const runtimeCtx: PlaythroughRuntimeContext = {
    evalState: nextEval,
    gameSystemsState: nextGs,
    visitedChoiceKeys: {},
    forcedSkillCheckIssue,
    catalogById,
  }
  const { nextNodeId, skillMessage } = resolveChoiceTarget(
    choice,
    runtimeCtx,
    graph,
    nodeId,
    choiceIndex,
  )

  if (skillMessage) {
    effectLines.push(skillMessage)
  }

  return {
    nextNodeId,
    effectLines,
    skillMessage,
    effortCost: cost,
    choiceKey: playthroughChoiceKey(nodeId, choiceIndex),
    nextEvalState: nextEval,
    nextGameSystemsState: nextGs,
  }
}

/** Réponse jouable de la scène (vue Jouer, couverture). */
export interface PlaythroughChoiceRef {
  nodeId: string
  choiceIndex: number
  key: string
}

/** Couverture : l'effort ne retire aucune réponse du compte (une réponse coûteuse reste à tester). */
const COVERAGE_GAME_SYSTEMS: PreviewGameSystemsState = {
  attributes: {},
  skills: {},
  effortPool: Number.POSITIVE_INFINITY,
  reputationValues: {},
  factionTitles: {},
  simulationLimits: [],
}

/**
 * Réponses qui comptent pour la couverture : écrites, et ni masquées par une condition ni
 * bloquées par l'effort ou un trait sur `evalState`. Ordre des répliques, puis des réponses.
 */
export function listAccessibleChoices(
  graph: PlaythroughGraphContext,
  evalState: VisibilityEvalState,
): PlaythroughChoiceRef[] {
  const ctx: PlaythroughRuntimeContext = {
    evalState,
    gameSystemsState: COVERAGE_GAME_SYSTEMS,
    visitedChoiceKeys: {},
    forcedSkillCheckIssue: null,
  }
  const out: PlaythroughChoiceRef[] = []
  for (const n of graph.nodes) {
    if (n.type !== 'dialogueNode') continue
    const choices = (dialogueData(n).choices ?? []) as Array<{ text?: unknown }>
    choices.forEach((ch, idx) => {
      if (typeof ch?.text !== 'string' || !ch.text.trim()) return
      const pres = getChoicePresentation(n.id, idx, ch as Parameters<typeof getChoicePresentation>[2], ctx)
      if (pres.status === 'masked' || pres.status === 'effort_blocked' || pres.status === 'trait_blocked') return
      out.push({ nodeId: n.id, choiceIndex: idx, key: playthroughChoiceKey(n.id, idx) })
    })
  }
  return out
}

/** Réponses accessibles pas encore jouées dans la session. */
export function listUntestedChoices(
  graph: PlaythroughGraphContext,
  evalState: VisibilityEvalState,
  visitedChoiceKeys: Record<string, true>,
): PlaythroughChoiceRef[] {
  return listAccessibleChoices(graph, evalState).filter((ref) => !visitedChoiceKeys[ref.key])
}

/**
 * Métriques de couverture de la session : répliques vues sur répliques de la scène, réponses
 * accessibles pas encore jouées.
 */
export function computePlaythroughCoverage(
  graph: PlaythroughGraphContext,
  evalState: VisibilityEvalState,
  visitedNodeIds: Record<string, true>,
  visitedChoiceKeys: Record<string, true>,
): PlaythroughCoverage {
  const dialogueIds = new Set(graph.nodes.filter((n) => n.type === 'dialogueNode').map((n) => n.id))
  const accessible = listAccessibleChoices(graph, evalState)
  return {
    visitedNodeCount: Object.keys(visitedNodeIds).filter((id) => dialogueIds.has(id)).length,
    totalDialogueNodes: dialogueIds.size,
    untestedChoiceCount: accessible.filter((ref) => !visitedChoiceKeys[ref.key]).length,
    totalAccessibleChoiceCount: accessible.length,
  }
}
