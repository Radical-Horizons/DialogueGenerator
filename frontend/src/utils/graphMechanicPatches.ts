import {
  UNITY_FLAG_PATTERN,
  type ChoiceMechanicsField,
  type GraphState,
  type NodeMechanicsField,
} from '../store/types/graphState'
import { choiceHasNonemptyTest, isOpenTarget } from './graphChoiceLabels'
import { TEST_RESULT_EDGE_CONFIG } from './graphEdgeBuilders'

/**
 * Valeur d'une mécanique telle qu'elle s'écrit : `undefined` retire le champ (delta vide ou `NaN`,
 * test vide, bloc de conditions sans condition, liste vide).
 */
export function normalizeMechanicValue(field: ChoiceMechanicsField, value: unknown): unknown {
  if (value === undefined || value === null) return undefined
  switch (field) {
    case 'respectDelta':
    case 'influenceDelta': {
      // Le jeu lit un entier ; 0 ne change rien, c'est l'absence de delta.
      const number = typeof value === 'string' ? (value.trim() === '' ? Number.NaN : Number(value)) : value
      if (typeof number !== 'number' || !Number.isFinite(number)) return undefined
      const rounded = Math.round(number)
      return rounded === 0 ? undefined : rounded
    }
    case 'condition':
    case 'test':
      return typeof value === 'string' && value.trim() !== '' ? value : undefined
    case 'visibilityConditions': {
      const items = (value as { items?: unknown[] }).items
      return Array.isArray(items) && items.length > 0 ? value : undefined
    }
    case 'traitRequirements':
    case 'choiceEffects':
      return Array.isArray(value) && value.length > 0 ? value : undefined
  }
}

/**
 * La réponse avec sa mécanique écrite. Poser un test retire `targetNode` (un choix testé n'en a
 * jamais) et la fin voulue ; une cible vers une carte devient l'issue « Réussite » (décision du
 * 2026-12-11). Retirer le test emporte ses 4 issues : si « Réussite » était la seule écrite, elle
 * redevient la cible ; sinon les cartes restent dans le graphe, détachées, et la réponse repart
 * vers `END`, comme une réponse neuve.
 */
export function withChoiceMechanic(
  choice: Record<string, unknown>,
  field: ChoiceMechanicsField,
  value: unknown
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...choice }
  if (value === undefined) delete next[field]
  else next[field] = value
  if (field !== 'test') return next
  const hadTest = choiceHasNonemptyTest(choice)
  if (hadTest && value === undefined) {
    const written = TEST_RESULT_EDGE_CONFIG.filter(
      ({ field: outcome }) => !isOpenTarget(choice[outcome] as string | null | undefined)
    ).map(({ field: outcome }) => outcome)
    for (const { field: outcome } of TEST_RESULT_EDGE_CONFIG) delete next[outcome]
    next.targetNode =
      written.length === 1 && written[0] === 'testSuccessNode' ? choice.testSuccessNode : 'END'
  }
  if (!hadTest && value !== undefined) {
    // Des issues restées d'un ancien test redeviendraient des liens : elles partent d'abord.
    for (const { field: outcome } of TEST_RESULT_EDGE_CONFIG) delete next[outcome]
    const target = choice.targetNode as string | null | undefined
    if (!isOpenTarget(target)) next.testSuccessNode = target
    delete next.targetNode
    delete next.intendedEnd
  }
  return next
}

/**
 * Cartes de la scène : une mécanique sans test ne touche ni arête ni barre de test. On l'écrit
 * dans la réponse du nœud et du document sans reprojeter le graphe.
 */
export function patchChoiceMechanicOnly(
  nodeId: string,
  index: number,
  field: ChoiceMechanicsField,
  value: unknown,
  state: GraphState
): Partial<GraphState> {
  const doc = state.document as Record<string, unknown>
  const write = (choices: unknown) =>
    Array.isArray(choices)
      ? choices.map((c, i) => (i === index ? withChoiceMechanic(c as Record<string, unknown>, field, value) : c))
      : choices
  return {
    document: {
      ...doc,
      nodes: (doc.nodes as Record<string, unknown>[]).map((n) =>
        n.id === nodeId ? { ...n, choices: write(n.choices) } : n
      ),
    },
    nodes: state.nodes.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, choices: write(n.data?.choices) } } : n)),
  }
}

/**
 * Mécanique d'une réplique telle qu'elle s'écrit (story 20.9 lot B) ; `undefined` retire le champ,
 * `null` refuse l'écriture (flag hors du format Unity).
 */
export function normalizeNodeMechanicValue(
  field: NodeMechanicsField,
  value: unknown,
  current: unknown
): unknown {
  if (field === 'visibilityConditions') {
    const items = (value as { items?: unknown[] } | null | undefined)?.items
    return Array.isArray(items) && items.length > 0 ? value : undefined
  }
  if (field === 'test') {
    const test = typeof value === 'string' ? value.trim() : ''
    return test === '' ? undefined : test
  }
  const flag = typeof value === 'string' ? value.trim() : ''
  if (flag === '') return undefined
  if (!UNITY_FLAG_PATTERN.test(flag)) return null
  const description = (current as { description?: unknown } | null | undefined)?.description
  return typeof description === 'string' && description !== '' ? { flag, description } : { flag }
}

/**
 * Une mécanique de la réplique ne touche ni arête ni barre de test : écrite telle quelle dans le
 * nœud du graphe et dans celui du document, sans reprojection.
 */
export function patchNodeMechanicOnly(
  nodeId: string,
  field: NodeMechanicsField,
  value: unknown,
  state: GraphState
): Partial<GraphState> {
  const write = <T extends Record<string, unknown>>(holder: T): T => {
    const next: Record<string, unknown> = { ...holder }
    if (value === undefined) delete next[field]
    else next[field] = value
    return next as T
  }
  const doc = state.document as Record<string, unknown> | null
  return {
    ...(doc != null && {
      document: {
        ...doc,
        nodes: (doc.nodes as Record<string, unknown>[]).map((n) => (n.id === nodeId ? write(n) : n)),
      },
    }),
    nodes: state.nodes.map((n) => (n.id === nodeId ? { ...n, data: write(n.data ?? {}) } : n)),
  }
}
