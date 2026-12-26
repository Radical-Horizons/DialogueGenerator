/** Sections de simulation du rail : effort, réputation, issue des tests, visibilité, historique, couverture. */
import { useCallback, useMemo } from 'react'
import { usePlayStore } from '../../../store/playStore'
import { collectKeysFromGraphNodes } from '../../../utils/collectPreviewKeys'
import { computeDialoguePreviewCounts } from '../../../utils/dialoguePreviewStats'
import { collectPreviewSimulationLimits } from '../../../utils/previewSimulationLimits'
import { computePlaythroughCoverage, listUntestedChoices } from '../../../utils/scenarioPlaythroughEngine'
import { choiceIsTested, pad2, type ScriptOutcome } from '../../../utils/scriptPath'
import { choicesOfNode, upper } from './playModel'
import type { PlaySimUntested } from './PlaySimulation'
import type { PlaySession } from './usePlaySession'

export function usePlaySimulation(
  { sceneId, nodes, edges, gameSystemsState, game, replay }: PlaySession,
  titleOf: (nodeId: string) => string,
  jump: (nodeId: string) => void,
) {
  const store = usePlayStore.getState
  const graphKeys = useMemo(() => collectKeysFromGraphNodes(nodes), [nodes])
  const effortShown = replay.gameSystemsState.effortPool
  const setEffort = useCallback(
    (shown: number) => {
      const base = game.effortBase ?? gameSystemsState.effortPool
      store().setEffortBase(sceneId, base + (shown - effortShown))
    },
    [store, sceneId, game.effortBase, gameSystemsState.effortPool, effortShown],
  )
  const reputation = useMemo(
    () =>
      graphKeys.reputationKeys.map((key) => {
        const [axis = key, faction = ''] = key.split('::')
        return { key, axis, faction, value: replay.evalState.reputation[key] ?? 0 }
      }),
    [graphKeys.reputationKeys, replay.evalState.reputation],
  )
  const setReputation = useCallback(
    (key: string, value: number) => store().setReputation(sceneId, key, value),
    [store, sceneId],
  )
  const hasTests = useMemo(() => nodes.some((node) => choicesOfNode(node).some((choice) => choiceIsTested(choice))), [nodes])
  const setForcedIssue = useCallback(
    (outcome: ScriptOutcome | null) => store().setForcedIssue(sceneId, outcome),
    [store, sceneId],
  )
  const hasConditions = useMemo(
    () =>
      nodes.some((node) => {
        const data = node.data as { visibilityConditions?: { items?: unknown[] } } | undefined
        if (data?.visibilityConditions?.items?.length) return true
        return choicesOfNode(node).some(
          (choice) => ((choice as { visibilityConditions?: { items?: unknown[] } }).visibilityConditions?.items?.length ?? 0) > 0,
        )
      }),
    [nodes],
  )
  const visibility = useMemo(
    () => (hasConditions ? computeDialoguePreviewCounts(nodes, replay.evalState, true) : null),
    [hasConditions, nodes, replay.evalState],
  )
  const limits = useMemo(
    () => collectPreviewSimulationLimits({ reputation_values: replay.gameSystemsState.reputationValues }),
    [replay.gameSystemsState.reputationValues],
  )
  const history = useMemo(() => {
    const clearedAt = game.historyClearedAt
    if (replay.effects.length === 0 && clearedAt === null) return null
    const lines = replay.effects.filter((entry) => clearedAt === null || entry.position >= clearedAt).flatMap((entry) => entry.lines)
    return { lines, cleared: clearedAt !== null }
  }, [replay.effects, game.historyClearedAt])
  const clearHistory = useCallback(() => store().clearHistory(sceneId), [store, sceneId])

  const graph = useMemo(() => ({ nodes, edges }), [nodes, edges])
  const coverageStats = useMemo(
    () => computePlaythroughCoverage(graph, replay.evalState, game.visited, game.tested),
    [graph, replay.evalState, game.visited, game.tested],
  )
  const testedCount = coverageStats.totalAccessibleChoiceCount - coverageStats.untestedChoiceCount
  const coverage = useMemo(() => {
    if (coverageStats.totalDialogueNodes === 0) return null
    const untested: PlaySimUntested[] = listUntestedChoices(graph, replay.evalState, game.tested).map((ref) => ({
      key: ref.key,
      nodeId: ref.nodeId,
      label: `${upper(titleOf(ref.nodeId))} · RÉPONSE ${pad2(ref.choiceIndex + 1)}`,
    }))
    return {
      seen: coverageStats.visitedNodeCount,
      total: coverageStats.totalDialogueNodes,
      tested: testedCount,
      testable: coverageStats.totalAccessibleChoiceCount,
      untested,
    }
  }, [coverageStats, testedCount, graph, replay.evalState, game.tested, titleOf])
  const goToUntested = useCallback((item: PlaySimUntested) => jump(item.nodeId), [jump])

  return {
    effort: graphKeys.usesEffort ? effortShown : null,
    setEffort,
    reputation,
    setReputation,
    hasTests,
    setForcedIssue,
    visibility,
    limits,
    history,
    clearHistory,
    coverage,
    goToUntested,
  }
}
