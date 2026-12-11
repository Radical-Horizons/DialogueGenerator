/**
 * Partie de la vue Jouer (story 20.24, lot A), par scène et pour la session : les pas joués, les
 * choix déjà testés, les flags imposés et le rail ouvert. Passer au Script ou au Graphe puis revenir
 * reprend la partie où elle était ; R la recommence. Rien n'est écrit dans le document : la partie
 * se rejoue depuis le graphe courant (`replayPlaythrough`). Chaque changement recopie le chemin
 * joué dans `scriptPathStore`, que le Script lit.
 */
import { create } from 'zustand'
import { normalizeDialogueFilenameKey } from '../utils/formatDialogueTitle'
import { projectScriptSteps, type PlayFlagOverrides, type PlayStep } from '../utils/playthroughReplay'
import type { ScriptOutcome } from '../utils/scriptPath'
import { useScriptPathStore } from './scriptPathStore'

export interface SceneGame {
  steps: PlayStep[]
  /** Clés `playthroughChoiceKey` des choix joués dans la session (« ✓ TESTÉ »). */
  tested: Record<string, true>
  flagOverrides: PlayFlagOverrides
}

type ChoiceStep = Extract<PlayStep, { kind: 'choice' }>

interface PlayState {
  games: Record<string, SceneGame>
  /** Rail « ÉTAT DE LA PARTIE » déplié (D). */
  railOpen: boolean
  choose: (sceneId: string, step: Omit<ChoiceStep, 'kind'>, testedKey: string) => void
  continueLinear: (sceneId: string) => void
  /** Revient avant le dernier choix (les « Continuer » qui le suivent partent avec lui). */
  back: (sceneId: string) => void
  restart: (sceneId: string) => void
  /**
   * Impose l'issue du pas `stepIndex` et tronque la partie après lui ; rien si c'est déjà l'issue
   * suivie. Revenir à l'issue calculée (`calculated`) lève le forçage.
   */
  force: (sceneId: string, stepIndex: number, outcome: ScriptOutcome, calculated: ScriptOutcome) => void
  /** Impose un flag à la position courante. */
  setFlag: (sceneId: string, flagId: string, value: boolean) => void
  /** Remplace les pas par ceux qui restent valides sur le graphe courant. */
  replaceSteps: (sceneId: string, steps: PlayStep[]) => void
  toggleRail: () => void
  /** Tests : oublie la session. */
  reset: () => void
}

export const EMPTY_GAME: SceneGame = { steps: [], tested: {}, flagOverrides: {} }

const keyOf = (sceneId: string) => normalizeDialogueFilenameKey(sceneId)

/** Flags imposés au-delà de la dernière position atteinte : partis avec les pas retirés. */
function keepOverrides(overrides: PlayFlagOverrides, length: number): PlayFlagOverrides {
  const kept: PlayFlagOverrides = {}
  for (const [position, flags] of Object.entries(overrides)) {
    if (Number(position) <= length) kept[Number(position)] = flags
  }
  return kept
}

export const usePlayStore = create<PlayState>((set, get) => {
  /** Écrit la partie de la scène et recopie le chemin joué pour le Script. */
  const write = (sceneId: string, next: (game: SceneGame) => SceneGame) => {
    const key = keyOf(sceneId)
    const current = get().games[key] ?? EMPTY_GAME
    const game = next(current)
    set((state) => ({ games: { ...state.games, [key]: game } }))
    if (game.steps !== current.steps) {
      useScriptPathStore.getState().setPath(sceneId, projectScriptSteps(game.steps))
    }
  }
  const withSteps = (game: SceneGame, steps: PlayStep[]): SceneGame => ({
    ...game,
    steps,
    flagOverrides: keepOverrides(game.flagOverrides, steps.length),
  })

  return {
    games: {},
    railOpen: true,
    choose: (sceneId, step, testedKey) =>
      write(sceneId, (game) => ({
        ...game,
        steps: [...game.steps, { kind: 'choice', ...step }],
        tested: { ...game.tested, [testedKey]: true },
      })),
    continueLinear: (sceneId) =>
      write(sceneId, (game) => ({ ...game, steps: [...game.steps, { kind: 'continue' }] })),
    back: (sceneId) =>
      write(sceneId, (game) => {
        if (game.steps.length === 0) return game
        const steps = [...game.steps]
        while (steps.length && steps[steps.length - 1].kind === 'continue') steps.pop()
        steps.pop()
        return withSteps(game, steps)
      }),
    restart: (sceneId) => write(sceneId, (game) => ({ ...game, steps: [], flagOverrides: {} })),
    force: (sceneId, stepIndex, outcome, calculated) =>
      write(sceneId, (game) => {
        const step = game.steps[stepIndex]
        if (!step || step.kind !== 'choice' || step.outcome === outcome) return game
        const steps = game.steps.slice(0, stepIndex + 1)
        const next: ChoiceStep = { ...step, outcome }
        if (outcome === calculated) delete next.forced
        else next.forced = true
        steps[stepIndex] = next
        return withSteps(game, steps)
      }),
    setFlag: (sceneId, flagId, value) =>
      write(sceneId, (game) => {
        const position = game.steps.length
        return {
          ...game,
          flagOverrides: {
            ...game.flagOverrides,
            [position]: { ...game.flagOverrides[position], [flagId]: value },
          },
        }
      }),
    replaceSteps: (sceneId, steps) => write(sceneId, (game) => withSteps(game, steps)),
    toggleRail: () => set((state) => ({ railOpen: !state.railOpen })),
    reset: () => set({ games: {}, railOpen: true }),
  }
})

/** Partie de la scène (vide si jamais jouée). */
export function usePlayGame(sceneId: string | null): SceneGame {
  return usePlayStore((state) => (sceneId ? state.games[keyOf(sceneId)] : undefined) ?? EMPTY_GAME)
}
