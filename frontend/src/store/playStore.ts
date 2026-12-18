/**
 * Partie de la vue Jouer (story 20.24, lot A), par scène et pour la session : les pas joués, les
 * choix déjà testés, les flags imposés et le rail ouvert. Passer au Script ou au Graphe puis revenir
 * reprend la partie où elle était ; R la recommence. Rien n'est écrit dans le document : la partie
 * se rejoue depuis le graphe courant (`replayPlaythrough`). Chaque changement recopie le chemin
 * joué dans `scriptPathStore`, que le Script lit.
 *
 * Lot B : traits du PJ et bases de respect et d'influence sont des réglages de la partie, pas des
 * pas : ils ne tronquent jamais la partie, et R comme RETOUR ARRIÈRE les gardent.
 *
 * Lot C : effort de départ, issue imposée aux tests à venir, répliques vues et réponses jouées
 * (couverture) sont aussi des réglages ; flags compteur ou texte et réputation s'imposent à une
 * position comme les cases ; J remplace les pas, et peut faire partir la partie d'une réplique
 * jamais atteinte (`startNodeId`, que R oublie) ; « Effacer » masque l'historique des effets.
 */
import { create } from 'zustand'
import { normalizeDialogueFilenameKey } from '../utils/formatDialogueTitle'
import {
  projectScriptSteps,
  type PlayFlagOverrides,
  type PlayFlagValue,
  type PlayReputationOverrides,
  type PlayStep,
} from '../utils/playthroughReplay'
import type { ScriptOutcome } from '../utils/scriptPath'
import { useScriptPathStore } from './scriptPathStore'

export interface SceneGame {
  steps: PlayStep[]
  /** Clés `playthroughChoiceKey` des choix joués dans la session (« ✓ TESTÉ »). */
  tested: Record<string, true>
  flagOverrides: PlayFlagOverrides
  /** Traits du PJ édités dans le rail (nom du trait tel qu'écrit dans `traitRequirements`). */
  traits: Record<string, number>
  /** Bases éditées dans le rail, par locuteur ; la valeur affichée y ajoute les deltas joués. */
  relationBase: Record<string, PlayRelationBase>
  reputationOverrides: PlayReputationOverrides
  /** Points d'effort au départ de la partie ; `null` : ceux de l'état de simulation. */
  effortBase: number | null
  /** Issue imposée à chaque test joué ensuite ; `null` : l'issue calculée. */
  forcedIssue: ScriptOutcome | null
  /** Nombre de pas au moment d'« Effacer » : les effets d'avant sont masqués. */
  historyClearedAt: number | null
  /** Répliques où la partie est entrée pendant la session. */
  visited: Record<string, true>
  /** Départ de la partie choisi par J ; `null` : l'ouverture. */
  startNodeId: string | null
  /**
   * Le départ choisi par J a été supprimé ailleurs : la partie est repartie de l'ouverture, et la
   * vue Jouer le dit (story 20.18 lot C) jusqu'au premier geste qui fait bouger la partie.
   */
  startLost?: true
}

export interface PlayRelationBase {
  respect: number
  influence: number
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
  /** Impose un flag (booléen, compteur ou texte) à la position courante. */
  setFlag: (sceneId: string, flagId: string, value: PlayFlagValue) => void
  /** Impose une réputation `axe::faction` à la position courante. */
  setReputation: (sceneId: string, key: string, value: number) => void
  setEffortBase: (sceneId: string, value: number) => void
  setForcedIssue: (sceneId: string, outcome: ScriptOutcome | null) => void
  /** Masque l'historique des effets jusqu'ici. */
  clearHistory: (sceneId: string) => void
  /** Ajoute des répliques vues (rien si elles le sont toutes déjà). */
  markVisited: (sceneId: string, nodeIds: readonly string[]) => void
  /** J : remplace la partie par `steps`, joués depuis `startNodeId` (`null` : l'ouverture). */
  jumpTo: (sceneId: string, steps: PlayStep[], startNodeId: string | null) => void
  /** Départ de J disparu du graphe : la partie repart de l'ouverture, avec `startLost`. */
  loseStart: (sceneId: string) => void
  /** Règle la valeur d'un trait du PJ pour la suite de la partie. */
  setTrait: (sceneId: string, trait: string, value: number) => void
  /** Règle la base de respect ou d'influence envers un locuteur. */
  setRelationBase: (sceneId: string, speaker: string, field: keyof PlayRelationBase, value: number) => void
  /** Remplace les pas par ceux qui restent valides sur le graphe courant. */
  replaceSteps: (sceneId: string, steps: PlayStep[]) => void
  toggleRail: () => void
  /** Tests : oublie la session. */
  reset: () => void
}

export const EMPTY_GAME: SceneGame = {
  steps: [],
  tested: {},
  flagOverrides: {},
  traits: {},
  relationBase: {},
  reputationOverrides: {},
  effortBase: null,
  forcedIssue: null,
  historyClearedAt: null,
  visited: {},
  startNodeId: null,
}

const keyOf = (sceneId: string) => normalizeDialogueFilenameKey(sceneId)

/** Réglages imposés au-delà de la dernière position atteinte : partis avec les pas retirés. */
function keepOverrides<T>(overrides: Record<number, T>, length: number): Record<number, T> {
  const kept: Record<number, T> = {}
  for (const [position, values] of Object.entries(overrides)) {
    if (Number(position) <= length) kept[Number(position)] = values
  }
  return kept
}

/**
 * Réplique où la partie de chaque scène attend, posée par la vue Jouer à chaque rejeu. Hors état :
 * personne n'a à se redessiner quand elle change ; ALT+1 et ALT+2 la lisent au changement de vue.
 */
const playingAtByScene = new Map<string, string>()

export function setPlayingAt(sceneId: string, nodeId: string | null): void {
  if (nodeId) playingAtByScene.set(keyOf(sceneId), nodeId)
  else playingAtByScene.delete(keyOf(sceneId))
}

export function playingAt(sceneId: string): string | null {
  return playingAtByScene.get(keyOf(sceneId)) ?? null
}

export const usePlayStore = create<PlayState>((set, get) => {
  /** Écrit la partie de la scène et recopie le chemin joué pour le Script. */
  const write = (sceneId: string, next: (game: SceneGame) => SceneGame, startLost = false) => {
    const key = keyOf(sceneId)
    const current = get().games[key] ?? EMPTY_GAME
    let game = next(current)
    if (startLost) game = { ...game, startLost: true }
    else if (game.startLost && (game.steps !== current.steps || game.startNodeId !== current.startNodeId)) {
      // La partie a bougé : l'avis du départ perdu a été lu.
      game = { ...game }
      delete game.startLost
    }
    set((state) => ({ games: { ...state.games, [key]: game } }))
    if (game.steps !== current.steps || game.startNodeId !== current.startNodeId) {
      // Une partie partie d'ailleurs que l'ouverture n'a pas de chemin de Script.
      useScriptPathStore.getState().setPath(sceneId, projectScriptSteps(game.startNodeId ? [] : game.steps))
    }
  }
  const withSteps = (game: SceneGame, steps: PlayStep[]): SceneGame => ({
    ...game,
    steps,
    flagOverrides: keepOverrides<PlayFlagOverrides[number]>(game.flagOverrides, steps.length),
    reputationOverrides: keepOverrides<PlayReputationOverrides[number]>(game.reputationOverrides, steps.length),
    historyClearedAt: game.historyClearedAt !== null && game.historyClearedAt > steps.length ? null : game.historyClearedAt,
  })

  const jumped = (game: SceneGame, steps: PlayStep[], startNodeId: string | null): SceneGame => ({
    ...game,
    steps,
    // Les réglages de l'ouverture restent : ce sont eux qui ouvrent le chemin choisi.
    flagOverrides: keepOverrides<PlayFlagOverrides[number]>(game.flagOverrides, 0),
    reputationOverrides: keepOverrides<PlayReputationOverrides[number]>(game.reputationOverrides, 0),
    historyClearedAt: null,
    startNodeId,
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
    restart: (sceneId) =>
      write(sceneId, (game) => ({
        ...game,
        steps: [],
        flagOverrides: {},
        reputationOverrides: {},
        historyClearedAt: null,
        startNodeId: null,
      })),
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
    setReputation: (sceneId, key, value) =>
      write(sceneId, (game) => {
        const position = game.steps.length
        return {
          ...game,
          reputationOverrides: {
            ...game.reputationOverrides,
            [position]: { ...game.reputationOverrides[position], [key]: value },
          },
        }
      }),
    setEffortBase: (sceneId, value) => write(sceneId, (game) => ({ ...game, effortBase: value })),
    setForcedIssue: (sceneId, outcome) => write(sceneId, (game) => ({ ...game, forcedIssue: outcome })),
    clearHistory: (sceneId) => write(sceneId, (game) => ({ ...game, historyClearedAt: game.steps.length })),
    markVisited: (sceneId, nodeIds) => {
      const game = get().games[keyOf(sceneId)] ?? EMPTY_GAME
      const fresh = nodeIds.filter((id) => !game.visited[id])
      if (fresh.length === 0) return
      write(sceneId, (current) => {
        const visited = { ...current.visited }
        for (const id of fresh) visited[id] = true
        return { ...current, visited }
      })
    },
    jumpTo: (sceneId, steps, startNodeId) => write(sceneId, (game) => jumped(game, steps, startNodeId)),
    loseStart: (sceneId) => write(sceneId, (game) => jumped(game, [], null), true),
    setTrait: (sceneId, trait, value) =>
      write(sceneId, (game) => ({ ...game, traits: { ...game.traits, [trait]: value } })),
    setRelationBase: (sceneId, speaker, field, value) =>
      write(sceneId, (game) => {
        const base = game.relationBase[speaker] ?? { respect: 0, influence: 0 }
        return { ...game, relationBase: { ...game.relationBase, [speaker]: { ...base, [field]: value } } }
      }),
    replaceSteps: (sceneId, steps) => write(sceneId, (game) => withSteps(game, steps)),
    toggleRail: () => set((state) => ({ railOpen: !state.railOpen })),
    reset: () => {
      playingAtByScene.clear()
      set({ games: {}, railOpen: true })
    },
  }
})

/** Partie de la scène (vide si jamais jouée). */
export function usePlayGame(sceneId: string | null): SceneGame {
  return usePlayStore((state) => (sceneId ? state.games[keyOf(sceneId)] : undefined) ?? EMPTY_GAME)
}
