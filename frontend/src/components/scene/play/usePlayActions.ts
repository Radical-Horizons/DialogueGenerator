/** Gestes de la partie : choisir, continuer, revenir, rejouer, imposer une issue, aller à une réplique. */
import { useCallback, useState } from 'react'
import { usePlayStore } from '../../../store/playStore'
import { playthroughTestDetail } from '../../../utils/scenarioPlaythroughEngine'
import {
  outcomeOfIssue,
  playPathTo,
  replayPlaythrough,
  type PlayChoiceView,
  type PlayStep as PlayStepModel,
} from '../../../utils/playthroughReplay'
import { choiceIsTested, DEFAULT_SCRIPT_OUTCOME, type ScriptOutcome } from '../../../utils/scriptPath'
import type { PlaySession } from './usePlaySession'

export type PlayActions = ReturnType<typeof usePlayActions>

export function usePlayActions(
  { sceneId, nodes, edges, game, opening, replay }: PlaySession,
  onOpenInScript: (nodeId: string | null) => void,
  onOpenInGraph?: (nodeId: string | null) => void,
) {
  const { tail } = replay
  const store = usePlayStore.getState
  const back = useCallback(() => store().back(sceneId), [store, sceneId])
  const restart = useCallback(() => store().restart(sceneId), [store, sceneId])
  const toggleRail = useCallback(() => store().toggleRail(), [store])
  const force = useCallback(
    (stepIndex: number, outcome: ScriptOutcome, calculated: ScriptOutcome) =>
      store().force(sceneId, stepIndex, outcome, calculated),
    [store, sceneId],
  )
  const choose = useCallback(
    (choice: PlayChoiceView) => {
      if (choice.status !== 'playable') return
      const step: Omit<Extract<PlayStepModel, { kind: 'choice' }>, 'kind'> = { choiceIndex: choice.index }
      if (choiceIsTested(choice.choice)) {
        // Le score du moment est figé dans le pas ; l'issue calculée, sans dé, sauf issue imposée.
        const detail = playthroughTestDetail(String(choice.choice.test), replay.gameSystemsState)
        const calculated = detail ? outcomeOfIssue(detail.issue) : DEFAULT_SCRIPT_OUTCOME
        const imposed = game.forcedIssue
        step.outcome = imposed ?? calculated
        if (imposed !== null && imposed !== calculated) step.forced = true
        if (detail) step.scores = { a: detail.a, b: detail.b }
      }
      store().choose(sceneId, step, choice.key)
    },
    [store, sceneId, replay.gameSystemsState, game.forcedIssue],
  )
  const continueLinear = useCallback(() => {
    if (tail.kind === 'continue') store().continueLinear(sceneId)
  }, [store, sceneId, tail.kind])
  const openInScript = useCallback(
    (nodeId: string | null) => onOpenInScript(nodeId ?? replay.currentNodeId),
    [onOpenInScript, replay.currentNodeId],
  )
  const openInGraph = useCallback(
    () => onOpenInGraph?.(replay.currentNodeId),
    [onOpenInGraph, replay.currentNodeId],
  )

  // J : la partie devient le plus court chemin jusqu'à la réplique ; jamais atteinte, elle en est le début.
  const [jumpOpen, setJumpOpen] = useState(false)
  const openJump = useCallback(() => setJumpOpen(true), [])
  const jump = useCallback(
    (nodeId: string) => {
      setJumpOpen(false)
      const graph = { nodes, edges }
      const path = playPathTo(graph, nodeId)
      if (path) {
        // Le plus court chemin ignore conditions et effort : on le rejoue avec les réglages de
        // l'ouverture ; s'il n'y mène pas, la réplique devient le départ de la partie.
        const atOpening = <T,>(overrides: Record<number, T>): Record<number, T> =>
          overrides[0] ? { 0: overrides[0] } : {}
        const trial = replayPlaythrough(graph, path, opening, atOpening(game.flagOverrides), {
          reputation: atOpening(game.reputationOverrides),
        })
        if (trial.currentNodeId === nodeId && trial.validSteps.length === path.length) {
          // Issue imposée par le chemin : forcée seulement si elle diffère du calcul, scores figés.
          const steps = trial.validSteps.map((step, index): PlayStepModel => {
            const resolution = trial.steps.find((replayed) => replayed.index === index)?.resolution
            if (step.kind !== 'choice' || !resolution) return step
            return {
              kind: 'choice',
              choiceIndex: step.choiceIndex,
              outcome: resolution.outcome,
              ...(resolution.detail ? { scores: { a: resolution.detail.a, b: resolution.detail.b } } : {}),
              ...(resolution.outcome !== resolution.calculated ? { forced: true } : {}),
            }
          })
          store().jumpTo(sceneId, steps, null)
          return
        }
      }
      store().jumpTo(sceneId, [], nodeId)
    },
    [nodes, edges, store, sceneId, game.flagOverrides, game.reputationOverrides, opening],
  )

  return {
    back,
    restart,
    toggleRail,
    force,
    choose,
    continueLinear,
    openInScript,
    canOpenGraph: Boolean(onOpenInGraph),
    openInGraph,
    jump,
    jumpOpen,
    openJump,
    closeJump: useCallback(() => setJumpOpen(false), []),
  }
}
