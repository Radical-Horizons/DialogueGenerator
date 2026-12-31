/**
 * Partie d'une scène : le graphe, les pas gardés par `playStore`, et ce que donne leur rejeu depuis
 * l'ouverture. Tient aussi le store à jour (répliques vues, position, pas devenus invalides).
 */
import { useEffect, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { Node } from 'reactflow'
import { getTraitAxes, traitAxesQueryKey } from '../../../api/gddFiches'
import { useFlagCatalog } from '../../../hooks/useFlagCatalog'
import { useSceneSheet } from '../../../hooks/useSceneSheet'
import { useAuthStore } from '../../../store/authStore'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore, type PreviewCatalogMap } from '../../../store/graphViewStore'
import { setPlayingAt, usePlayGame, usePlayStore } from '../../../store/playStore'
import { buildInitialEvalState } from '../../../utils/playInitialState'
import { replayPlaythrough } from '../../../utils/playthroughReplay'
import { possessedCharacter } from '../../../utils/sceneDramatis'
import { traitValueFromAxes } from '../../../utils/traitAxes'
import { speakerEntryId } from '../script/scriptMarginModel'
import { choicesOfNode, upper } from './playModel'

/** Traits cités par une exigence de la scène, par ordre alphabétique. */
function citedTraits(nodes: readonly Node[]): string[] {
  const names = new Set<string>()
  for (const node of nodes) {
    for (const choice of choicesOfNode(node)) {
      for (const requirement of choice.traitRequirements ?? []) {
        const trait = requirement.trait?.trim()
        if (trait) names.add(trait)
      }
    }
  }
  return [...names].sort((a, b) => a.localeCompare(b, 'fr'))
}

export type PlaySession = ReturnType<typeof usePlaySession>

export function usePlaySession(sceneId: string) {
  const nodes = useGraphStore((s) => s.nodes)
  const edges = useGraphStore((s) => s.edges)
  const bindings = useGraphStore((s) => s.dialogueFlagBindings)
  const gameSystemsState = useGraphViewStore((s) => s.previewGameSystemsState)
  const catalogById = useGraphViewStore((s) => s.previewCatalogById)
  const game = usePlayGame(sceneId)

  // Catalogue des flags : nature (compteur, énumération) et bornes des compteurs. Sans lui, la
  // nature d'un flag se déduit de sa liaison ou de sa valeur : c'est le cas de l'invité, à qui il est fermé.
  const isGuest = useAuthStore((s) => s.user?.role === 'guest')
  const { flags: flagCatalog } = useFlagCatalog(!isGuest)
  useEffect(() => {
    if (flagCatalog.length === 0) return
    const map: PreviewCatalogMap = Object.fromEntries(flagCatalog.map((flag) => [flag.id, flag]))
    useGraphViewStore.getState().setPreviewCatalogById(map)
  }, [flagCatalog])
  const { sheet } = useSceneSheet()

  // Valeur de départ des traits : la base « Axes de caractère » pour le PJ de la fiche, sinon 0.
  const pcEntryId = sheet.pc?.entryId ?? null
  const axesQuery = useQuery({
    queryKey: traitAxesQueryKey(pcEntryId ?? ''),
    queryFn: () => getTraitAxes(pcEntryId as string),
    enabled: Boolean(pcEntryId),
    staleTime: Infinity,
    retry: false,
  })
  const axes = axesQuery.data?.axes
  const traitNames = useMemo(() => citedTraits(nodes), [nodes])
  const traitValues = useMemo(() => {
    const values: Record<string, number> = {}
    for (const name of traitNames) values[name] = game.traits[name] ?? traitValueFromAxes(name, axes ?? [])
    return values
  }, [traitNames, game.traits, axes])
  const pcName = sheet.pc?.name?.trim() || undefined

  const initialEvalState = useMemo(() => buildInitialEvalState(bindings, nodes), [bindings, nodes])
  /** État à l'ouverture, avant le premier pas : le rejeu et le chemin de J en partent tous les deux. */
  const opening = useMemo(
    () => ({
      evalState: initialEvalState,
      gameSystemsState: game.effortBase === null ? gameSystemsState : { ...gameSystemsState, effortPool: game.effortBase },
      catalogById,
      traits: traitValues,
      playerName: pcName,
    }),
    [initialEvalState, gameSystemsState, game.effortBase, catalogById, traitValues, pcName],
  )
  const replay = useMemo(
    () =>
      replayPlaythrough({ nodes, edges }, game.steps, opening, game.flagOverrides, {
        reputation: game.reputationOverrides,
        startNodeId: game.startNodeId,
      }),
    [nodes, edges, game.steps, opening, game.flagOverrides, game.reputationOverrides, game.startNodeId],
  )

  useEffect(() => {
    usePlayStore.getState().markVisited(sceneId, replay.reachedNodeIds)
  }, [replay.reachedNodeIds, sceneId])

  useEffect(() => {
    setPlayingAt(sceneId, replay.currentNodeId)
  }, [replay.currentNodeId, sceneId])

  // Départ de J supprimé ailleurs : ses pas ne valent rien depuis l'ouverture, la partie repart,
  // et la vue le dit (`startLost`, story 20.18 lot C) au lieu de changer de début en silence.
  const startMissing = Boolean(game.startNodeId) && nodes.length > 0 && !nodes.some((node) => node.id === game.startNodeId)
  useEffect(() => {
    if (startMissing) usePlayStore.getState().loseStart(sceneId)
  }, [startMissing, sceneId])

  // Un pas devenu invalide (édition ailleurs) tronque la partie : le store et le Script suivent.
  useEffect(() => {
    if (startMissing) return
    if (JSON.stringify(replay.validSteps) !== JSON.stringify(game.steps)) {
      usePlayStore.getState().replaceSteps(sceneId, replay.validSteps)
    }
  }, [replay.validSteps, game.steps, sceneId, startMissing])

  return {
    sceneId,
    nodes,
    edges,
    bindings,
    gameSystemsState,
    catalogById,
    game,
    opening,
    replay,
    traitNames,
    traitValues,
    playerName: upper(pcName ?? 'PJ'),
    possessedName: possessedCharacter(sheet.pc?.name, sheet.npcs.map((npc) => npc.name)),
    place: sheet.place?.name ?? '',
    npcs: sheet.npcs,
    entryIdOf: (speaker: string) => speakerEntryId(speaker, sheet),
    playerEntryId: pcEntryId,
    canGoBack: game.steps.length > 0,
  }
}
