/** Rail « ÉTAT DE LA PARTIE » : flags, respect et influence du PJ possédé, traits, scores des tests à venir, trace. */
import { useCallback, useMemo } from 'react'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { usePlayStore } from '../../../store/playStore'
import { parseAttributeSkillTest } from '../../../utils/attributeSkillTest'
import { classifyPlayFlag, counterBounds } from '../../../utils/playFlagKinds'
import { traitBlockReason } from '../../../utils/scenarioPlaythroughEngine'
import { pad2, scriptNodeTitle, type ScriptNode } from '../../../utils/scriptPath'
import { choicesOfNode, traceSub, upper } from './playModel'
import type {
  PlayRailFlag,
  PlayRailRelation,
  PlayRailScore,
  PlayRailTrait,
  PlayRailTraceEntry,
} from './PlayRail'
import type { PlaySimFlag } from './PlaySimulation'
import type { PlaySession } from './usePlaySession'

/** Une réponse de la scène modifie respect ou influence. */
const hasRelationDelta = (nodes: PlaySession['nodes']): boolean =>
  nodes.some((node) => choicesOfNode(node).some((choice) => Boolean(choice.respectDelta || choice.influenceDelta)))

export function usePlayRail({
  sceneId,
  nodes,
  bindings,
  gameSystemsState,
  catalogById,
  game,
  replay,
  traitNames,
  traitValues,
  possessedName,
}: PlaySession) {
  const store = usePlayStore.getState
  const { tail } = replay
  const scores = useMemo<PlayRailScore[]>(() => {
    if (tail.kind !== 'choices') return []
    const list: PlayRailScore[] = []
    const seen = new Set<string>()
    const add = (kind: PlayRailScore['kind'], name: string) => {
      if (!name || seen.has(`${kind}:${name}`)) return
      seen.add(`${kind}:${name}`)
      const source = kind === 'attribute' ? gameSystemsState.attributes : gameSystemsState.skills
      list.push({ kind, name, value: source[name] ?? 0 })
    }
    for (const choice of tail.choices) {
      if (typeof choice.choice.test !== 'string' || !choice.choice.test.trim()) continue
      const parts = parseAttributeSkillTest(choice.choice.test)
      add('attribute', parts.attribute)
      add('skill', parts.skill)
    }
    return list
  }, [tail, gameSystemsState])

  const setScore = useCallback((score: PlayRailScore, value: number) => {
    const view = useGraphViewStore.getState()
    if (score.kind === 'attribute') view.setPreviewAttribute(score.name, value)
    else view.setPreviewSkill(score.name, value)
  }, [])

  const nodeById = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes])
  const titleOf = useCallback(
    (nodeId: string) => {
      const data = (nodeById.get(nodeId)?.data ?? {}) as ScriptNode
      return scriptNodeTitle({ id: nodeId, title: data.title, displayName: data.displayName })
    },
    [nodeById],
  )

  // Les booléens se cochent dans FLAGS ; compteurs, énumérations et textes vont dans AUTRES FLAGS.
  const bindingById = useMemo(() => new Map(bindings.map((binding) => [binding.flagId, binding])), [bindings])
  const flagEntries = useMemo(
    () =>
      Object.entries(replay.evalState.flags).map(([id, value]) => {
        const meta = catalogById?.[id]
        return { id, value, meta, kind: classifyPlayFlag(value, bindingById.get(id), meta) }
      }),
    [replay.evalState.flags, catalogById, bindingById],
  )
  const flags = useMemo<PlayRailFlag[]>(
    () =>
      flagEntries
        .filter((entry) => entry.kind === 'bool')
        .map(({ id, value }) => {
          const on = value === true
          const source = replay.flagSources[id]
          return { id, on, state: !on ? 'NON POSÉ' : source ? `POSÉ · ${upper(titleOf(source))}` : 'POSÉ' }
        }),
    [flagEntries, replay.flagSources, titleOf],
  )
  const otherFlags = useMemo<PlaySimFlag[]>(
    () =>
      flagEntries
        .filter((entry) => entry.kind !== 'bool')
        .map(({ id, value, meta, kind }) => {
          if (kind === 'compteur') {
            const numeric = typeof value === 'number' ? value : Number(value)
            return { id, kind, value: Number.isFinite(numeric) ? numeric : 0, ...counterBounds(meta) }
          }
          if (kind === 'enum') return { id, kind, value: String(value), options: meta?.enumValues ?? [] }
          return { id, kind: 'texte' as const, value: String(value) }
        }),
    [flagEntries],
  )
  const setFlag = useCallback(
    (flagId: string, value: boolean | number | string) => store().setFlag(sceneId, flagId, value),
    [store, sceneId],
  )

  const { relationBase } = game
  const relationDelta = replay.relation
  const relation = useMemo<PlayRailRelation | null>(() => {
    if (!possessedName) return null
    return {
      label: `${upper(possessedName)} — ENVERS L'ÉTHÉRÉE`,
      rows: [
        { field: 'respect', name: 'Respect', value: relationBase.respect + relationDelta.respect },
        { field: 'influence', name: 'Influence', value: relationBase.influence + relationDelta.influence },
      ],
    }
  }, [possessedName, relationBase, relationDelta])
  const relationUntracked = useMemo(() => !possessedName && hasRelationDelta(nodes), [possessedName, nodes])
  const setRelation = useCallback(
    (field: 'respect' | 'influence', shown: number) =>
      store().setRelationBase(sceneId, field, shown - relationDelta[field]),
    [store, sceneId, relationDelta],
  )

  const traits = useMemo<PlayRailTrait[]>(
    () =>
      traitNames.map((name) => {
        const value = traitValues[name] ?? 0
        // Seules les réponses que ce trait verrouille vraiment : statut du moteur, et c'est la
        // première exigence en échec (celle que donne la raison du verrou).
        const blocked =
          tail.kind === 'choices'
            ? tail.choices.filter(
                (choice) =>
                  choice.traitLocked &&
                  (choice.choice.traitRequirements ?? [])
                    .find((requirement) => traitBlockReason([requirement], traitValues) !== undefined)
                    ?.trait?.trim() === name,
              ).length
            : 0
        return { name, value, blocked }
      }),
    [traitNames, traitValues, tail],
  )
  const setTrait = useCallback((trait: string, value: number) => store().setTrait(sceneId, trait, value), [store, sceneId])

  const trace = useMemo<PlayRailTraceEntry[]>(() => {
    const entries: PlayRailTraceEntry[] = replay.steps.map((step) => ({
      key: `step-${step.index}`,
      n: pad2(step.index + 1),
      name: step.node.title,
      sub: traceSub(step),
      current: false,
      forced: Boolean(step.resolution?.forced),
    }))
    const n = pad2(replay.steps.length + 1)
    if (tail.kind === 'choices') {
      entries.push({
        key: 'current',
        n,
        name: tail.node.title,
        sub: `EN COURS · ${tail.choices.length} ${tail.choices.length > 1 ? 'RÉPONSES' : 'RÉPONSE'}`,
        current: true,
        forced: false,
      })
    } else if (tail.kind === 'continue') {
      entries.push({ key: 'current', n, name: tail.node.title, sub: 'EN COURS · CONTINUER', current: true, forced: false })
    } else if (tail.kind === 'missing') {
      entries.push({ key: 'current', n, name: 'Suite à écrire', sub: 'EN COURS · FIN DE CE QUI EST ÉCRIT', current: true, forced: false })
    } else if (tail.kind === 'end') {
      entries.push({ key: 'current', n, name: 'Fin de la scène', sub: 'EN COURS · FIN', current: true, forced: false })
    }
    return entries
  }, [replay.steps, tail])

  return {
    scores,
    setScore,
    flags,
    otherFlags,
    setFlag,
    relation,
    relationUntracked,
    setRelation,
    traits,
    setTrait,
    trace,
    titleOf,
  }
}
