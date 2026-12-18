/**
 * Vue Jouer d'une scène (story 20.24, lot A ; board `Jouer`) : la partie dans une colonne de 740 px,
 * le rail « ÉTAT DE LA PARTIE » à droite, le fil et les outils dans la barre de vue. La partie se
 * rejoue depuis l'ouverture à chaque rendu (`replayPlaythrough`) ; `playStore` ne garde que ses pas.
 * Rien n'est écrit dans le document ; l'invité joue aussi.
 *
 * Lot B : traits du PJ (départ lu dans la base « Axes de caractère » pour le PJ de la fiche, puis
 * édités dans le rail), respect et influence par locuteur, flags posés à l'entrée d'une réplique
 * et condition d'entrée signalée. Tout reste dans la partie (`playStore`).
 *
 * Lot C : sections de simulation du rail (effort, réputation, autres flags, issue des tests à
 * venir, visibilité, historique des effets, couverture), J (aller à une réplique) et G (ouvrir dans
 * le graphe) ; au téléphone, ni rail ni outils de barre : puces d'état et choix au bas de l'écran.
 *
 * Touches (hors champ, rien d'ouvert par-dessus) : 1–9 choisissent (position de la touche : la
 * rangée du haut d'un clavier AZERTY compte), RETOUR ARRIÈRE revient, R rejoue, D replie le rail,
 * J va à une réplique, G l'ouvre dans le graphe, ENTRÉE continue une réplique sans réponse.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import type { Node } from 'reactflow'
import { listFlags } from '../../../api/flags'
import { getTraitAxes, traitAxesQueryKey } from '../../../api/gddFiches'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore, type PreviewCatalogMap } from '../../../store/graphViewStore'
import { useCommandPaletteStore } from '../../../store/commandPaletteStore'
import { setPlayingAt, usePlayGame, usePlayStore } from '../../../store/playStore'
import { useSceneSheet } from '../../../hooks/useSceneSheet'
import { useNarrowInlineSize } from '../../../hooks/useNarrowInlineSize'
import { buildInitialEvalState } from '../../../utils/playInitialState'
import { redesignFont, redesignHairline, redesignSurface, redesignText } from '../../../theme/redesignTokens'
import { parseAttributeSkillTest } from '../../../utils/attributeSkillTest'
import { collectKeysFromGraphNodes } from '../../../utils/collectPreviewKeys'
import { computeDialoguePreviewCounts } from '../../../utils/dialoguePreviewStats'
import { classifyPlayFlag, counterBounds } from '../../../utils/playFlagKinds'
import { collectPreviewSimulationLimits } from '../../../utils/previewSimulationLimits'
import {
  computePlaythroughCoverage,
  listUntestedChoices,
  playthroughTestDetail,
  traitBlockReason,
} from '../../../utils/scenarioPlaythroughEngine'
import {
  outcomeOfIssue,
  playPathTo,
  replayPlaythrough,
  type PlayChoiceView,
  type PlayStep as PlayStepModel,
} from '../../../utils/playthroughReplay'
import {
  choiceIsTested,
  DEFAULT_SCRIPT_OUTCOME,
  pad2,
  scriptNodeTitle,
  type ScriptChoice,
  type ScriptNode,
  type ScriptOutcome,
} from '../../../utils/scriptPath'
import { traitValueFromAxes } from '../../../utils/traitAxes'
import { JumpToNodeModal } from '../../graph/JumpToNodeModal'
import { SceneLoading } from '../shell/SceneLoading'
import { isModalOpen } from '../script/scriptKeyboard'
import { monoText, speakerColor } from '../script/scriptModel'
import { keyHintStyle, toolButtonStyle, traceSub } from './playModel'
import { PlayChoices } from './PlayChoices'
import {
  PlayRail,
  type PlayRailFlag,
  type PlayRailRelation,
  type PlayRailScore,
  type PlayRailTrait,
  type PlayRailTraceEntry,
} from './PlayRail'
import { PlayEntryLines, PlayMarkerLine, PlayNodeLine, PlayStep, PlayStepSection } from './PlayStep'
import { PlaySimulation, type PlaySimFlag, type PlaySimUntested } from './PlaySimulation'
import { isTextEntryElement } from '../../../utils/keyboardTargets'

export interface PlayViewProps {
  sceneId: string
  /** Le store tient-il déjà le document de cette scène ? */
  loaded: boolean
  replyCount: number | null
  /** Emplacement du fil dans la barre de vue. */
  crumbSlot: HTMLElement | null
  /** Emplacement de « ↶ Revenir d'un choix », « Rejouer » et « Ouvrir dans le script ». */
  toolsSlot: HTMLElement | null
  /** Ouvre le Script sur une réplique (le chemin joué y est déjà recopié). */
  onOpenInScript: (nodeId: string | null) => void
  /** G : ouvre le graphe sur une réplique. */
  onOpenInGraph?: (nodeId: string | null) => void
  /** Téléphone (< 768 px, board `Mobile`) : ni rail ni outils de barre, choix au bas de l'écran. */
  compact?: boolean
}

const scrollerStyle: CSSProperties = {
  flex: 1,
  minWidth: 0,
  overflowY: 'auto',
  position: 'relative',
  WebkitMaskImage: 'linear-gradient(to bottom, transparent 0, #000 24px)',
  maskImage: 'linear-gradient(to bottom, transparent 0, #000 24px)',
}

/** Mesure de lecture de l'apparence (story 20.16) : 740 px par défaut, comme avant. */
const columnStyle: CSSProperties = {
  maxWidth: 'calc(var(--dg-reading-measure, 640px) + 100px)',
  boxSizing: 'border-box',
  margin: '0 auto',
  padding: '34px 20px',
}

const compactColumnStyle: CSSProperties = { ...columnStyle, padding: '20px 14px' }

const chipStyle: CSSProperties = {
  height: 22,
  boxSizing: 'border-box',
  display: 'inline-flex',
  alignItems: 'center',
  padding: '0 8px',
  borderRadius: 99,
  border: `1px solid ${redesignHairline.chip}`,
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.06em',
  color: redesignText.secondary,
  whiteSpace: 'nowrap',
}

const squareButtonStyle: CSSProperties = {
  width: 44,
  height: 44,
  flex: 'none',
  border: 'none',
  borderRadius: 6,
  background: 'transparent',
  color: redesignText.body,
  fontSize: '18px',
  cursor: 'pointer',
}

const pinnedStyle: CSSProperties = {
  flex: 'none',
  maxHeight: '55%',
  overflowY: 'auto',
  boxSizing: 'border-box',
  padding: '9px 14px 14px',
  borderTop: `1px solid ${redesignHairline.standard}`,
  background: redesignSurface.base,
}

const srOnly: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0,
}

/**
 * Largeurs de la vue (≈ barre de vue) sous lesquelles les outils de la barre perdent leur touche,
 * puis raccourcissent leur libellé : GÉNÉRER et ÉDITER, absents du board, y prennent la place.
 */
const TOOL_HINTS_MIN_WIDTH = 1320
const TOOL_LABELS_MIN_WIDTH = 1180

const endBoxStyle: CSSProperties = {
  marginTop: 34,
  border: `1px dashed ${redesignHairline.keycap}`,
  borderRadius: 8,
  padding: 20,
  display: 'flex',
  flexDirection: 'column',
  gap: 9,
}

const startLostStyle: CSSProperties = {
  margin: '-9px 0 20px',
  fontSize: '13px',
  lineHeight: 1.5,
  color: redesignText.secondary,
}

const endTextStyle: CSSProperties = {
  margin: 0,
  fontFamily: redesignFont.serif,
  fontSize: '19.5px',
  lineHeight: 1.5,
  color: redesignText.muted,
}

/** Une case à cocher ou un bouton du rail ne prend pas les touches de la partie ; un champ, si. */
const isTextEntry = isTextEntryElement

/** Chiffre 1–9 par position de touche (AZERTY sans Maj), sinon par caractère. */
function digitOf(event: KeyboardEvent): number | null {
  const byCode = /^(?:Digit|Numpad)([1-9])$/.exec(event.code ?? '')
  if (byCode) return Number(byCode[1])
  return /^[1-9]$/.test(event.key) ? Number(event.key) : null
}

const upper = (value: string) => value.toLocaleUpperCase('fr-FR')

function choicesOfNode(node: Node): ScriptChoice[] {
  const raw = (node.data as { choices?: unknown } | undefined)?.choices
  return Array.isArray(raw) ? (raw as ScriptChoice[]) : []
}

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

export function PlayView(props: PlayViewProps) {
  const isLoading = useGraphStore((s) => s.isLoading)
  if (!props.loaded || isLoading) return <SceneLoading replyCount={props.replyCount} testId="play-loading" />
  return <PlayGame {...props} />
}

function PlayGame({ sceneId, crumbSlot, toolsSlot, onOpenInScript, onOpenInGraph, compact = false }: PlayViewProps) {
  const nodes = useGraphStore((s) => s.nodes)
  const edges = useGraphStore((s) => s.edges)
  const bindings = useGraphStore((s) => s.dialogueFlagBindings)
  const gameSystemsState = useGraphViewStore((s) => s.previewGameSystemsState)
  const catalogById = useGraphViewStore((s) => s.previewCatalogById)
  const game = usePlayGame(sceneId)

  // Catalogue des flags : nature (compteur, énumération) et bornes des compteurs.
  useEffect(() => {
    let cancelled = false
    listFlags()
      .then((res) => {
        if (cancelled) return
        const map: PreviewCatalogMap = {}
        for (const flag of res.flags) map[flag.id] = flag
        useGraphViewStore.getState().setPreviewCatalogById(map)
      })
      .catch(() => {
        // Sans catalogue, la nature d'un flag se déduit de sa liaison ou de sa valeur.
      })
    return () => {
      cancelled = true
    }
  }, [])
  const railOpen = usePlayStore((s) => s.railOpen)
  const { sheet } = useSceneSheet()
  const { ref: hintsRef, isNarrow: noHints } = useNarrowInlineSize(TOOL_HINTS_MIN_WIDTH)
  const { ref: labelsRef, isNarrow: shortLabels } = useNarrowInlineSize(TOOL_LABELS_MIN_WIDTH)
  const rootRef = useCallback(
    (node: HTMLDivElement | null) => {
      hintsRef(node)
      labelsRef(node)
    },
    [hintsRef, labelsRef],
  )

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
  const initialGameSystems = useMemo(
    () => (game.effortBase === null ? gameSystemsState : { ...gameSystemsState, effortPool: game.effortBase }),
    [gameSystemsState, game.effortBase],
  )
  const replay = useMemo(
    () =>
      replayPlaythrough(
        { nodes, edges },
        game.steps,
        { evalState: initialEvalState, gameSystemsState: initialGameSystems, catalogById, traits: traitValues, playerName: pcName },
        game.flagOverrides,
        { reputation: game.reputationOverrides, startNodeId: game.startNodeId },
      ),
    [
      nodes,
      edges,
      game.steps,
      game.flagOverrides,
      game.reputationOverrides,
      game.startNodeId,
      initialEvalState,
      initialGameSystems,
      catalogById,
      traitValues,
      pcName,
    ],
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

  const playerName = upper(pcName ?? 'PJ')
  const place = sheet.place?.name ?? ''
  const npcs = sheet.npcs
  const { tail } = replay
  const canGoBack = game.steps.length > 0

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
        const opening = <T,>(overrides: Record<number, T>): Record<number, T> =>
          overrides[0] ? { 0: overrides[0] } : {}
        const trial = replayPlaythrough(
          graph,
          path,
          { evalState: initialEvalState, gameSystemsState: initialGameSystems, catalogById, traits: traitValues, playerName: pcName },
          opening(game.flagOverrides),
          { reputation: opening(game.reputationOverrides) },
        )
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
    [nodes, edges, store, sceneId, game.flagOverrides, game.reputationOverrides, initialEvalState, initialGameSystems, catalogById, traitValues, pcName],
  )

  const keyRef = useRef<(event: KeyboardEvent) => void>(() => {})
  keyRef.current = (event) => {
    if (tail.kind === 'empty') return
    const digit = digitOf(event)
    if (digit !== null) {
      // Touche tenue : un seul choix, pas une réponse par répétition.
      if (event.repeat) {
        event.preventDefault()
        return
      }
      if (tail.kind !== 'choices') return
      const choice = tail.choices[digit - 1]
      if (!choice) return
      if (choice.status === 'empty') {
        event.preventDefault()
        openInScript(tail.node.id)
        return
      }
      if (choice.status !== 'playable') return
      event.preventDefault()
      choose(choice)
      return
    }
    if (event.key === 'Backspace') {
      event.preventDefault()
      back()
      return
    }
    const letter = event.key.toLowerCase()
    if (letter === 'r' && !event.repeat) {
      event.preventDefault()
      restart()
      return
    }
    if (letter === 'd' && !event.repeat && !compact) {
      event.preventDefault()
      toggleRail()
      return
    }
    if ((event.code === 'KeyJ' || letter === 'j') && !event.repeat) {
      event.preventDefault()
      openJump()
      return
    }
    if ((event.code === 'KeyG' || letter === 'g') && !event.repeat && onOpenInGraph) {
      event.preventDefault()
      openInGraph()
      return
    }
    if (event.key === 'Enter' && tail.kind === 'continue') {
      // ENTRÉE sur un bouton garde son sens natif.
      const active = document.activeElement
      if (active && active !== document.body && active.closest('button, a[href], [role="button"]')) return
      event.preventDefault()
      continueLinear()
    }
  }
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return
      if (useCommandPaletteStore.getState().isOpen || isModalOpen()) return
      if (isTextEntry(document.activeElement) || isTextEntry(event.target as Element | null)) return
      keyRef.current(event)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  // Défilement vers le pas courant : la dernière résolution si le dernier pas en a une, sinon la suite.
  const scrollerRef = useRef<HTMLDivElement>(null)
  const lastResolutionRef = useRef<HTMLDivElement>(null)
  const tailRef = useRef<HTMLElement>(null)
  const scrollSignature = JSON.stringify(game.steps)
  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    if (game.steps.length === 0) {
      scroller.scrollTop = 0
      return
    }
    const anchor = lastResolutionRef.current ?? tailRef.current
    if (anchor) scroller.scrollTop = Math.max(0, anchor.offsetTop - 12)
  }, [scrollSignature, game.steps.length])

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

  // Respect et influence du locuteur de la réplique courante : base éditée + deltas joués.
  const currentSpeaker = (() => {
    if (!replay.currentNodeId) return ''
    const speaker = (nodeById.get(replay.currentNodeId)?.data as ScriptNode | undefined)?.speaker
    return typeof speaker === 'string' ? speaker.trim() : ''
  })()
  const relationBase = currentSpeaker ? game.relationBase[currentSpeaker] : undefined
  const relationDelta = currentSpeaker ? replay.relations[currentSpeaker] : undefined
  const relation = useMemo<PlayRailRelation | null>(() => {
    if (!currentSpeaker) return null
    const base = relationBase ?? { respect: 0, influence: 0 }
    const delta = relationDelta ?? { respect: 0, influence: 0 }
    return {
      label: `${upper(currentSpeaker)} — ENVERS ${playerName}`,
      rows: [
        { field: 'respect', name: 'Respect', value: base.respect + delta.respect },
        { field: 'influence', name: 'Influence', value: base.influence + delta.influence },
      ],
    }
  }, [currentSpeaker, relationBase, relationDelta, playerName])
  const setRelation = useCallback(
    (field: 'respect' | 'influence', shown: number) => {
      if (!currentSpeaker) return
      store().setRelationBase(sceneId, currentSpeaker, field, shown - (relationDelta?.[field] ?? 0))
    },
    [store, sceneId, currentSpeaker, relationDelta],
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

  // Simulation (lot C) : ce que réglait le tiroir de l'ancien aperçu de scénario.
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

  const lastStep = replay.steps[replay.steps.length - 1]
  const colorOf = (speaker: string) => speakerColor(speaker, npcs)
  const startTitle = replay.startOverridden && replay.startId ? upper(titleOf(replay.startId)) : null

  // Annonce polie : la réplique atteinte, précédée de la résolution du dernier pas.
  const announcement = (() => {
    const resolved = lastStep ? `${traceSub(lastStep)}. ` : ''
    if (tail.kind === 'choices' || tail.kind === 'continue')
      return `${resolved}${tail.node.title}, ${tail.node.speaker || 'locuteur à préciser'}.`
    if (tail.kind === 'missing') return `${resolved}Suite à écrire.`
    if (tail.kind === 'end') return `${resolved}Fin de la scène.`
    return ''
  })()

  const buttonHeight = compact ? 44 : 30

  const chips = useMemo(() => {
    const list: string[] = []
    if (relation) for (const row of relation.rows) list.push(`${upper(row.name)} ${row.value}`)
    for (const flag of flags) if (flag.on) list.push(`FLAG ${flag.id}`)
    return list
  }, [relation, flags])

  return (
    <div ref={rootRef} data-testid="play-view" style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      {crumbSlot &&
        replay.crumbs.length > 0 &&
        createPortal(
          <span
            data-testid="play-crumb"
            style={{
              ...monoText(10, '0.05em'),
              display: 'block',
              minWidth: 0,
              color: redesignText.label,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {replay.crumbs.join(' › ')}
          </span>,
          crumbSlot,
        )}
      {toolsSlot &&
        !compact &&
        createPortal(
          <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <button
              type="button"
              aria-disabled={!canGoBack || undefined}
              aria-label={shortLabels ? "Revenir d'un choix" : undefined}
              aria-keyshortcuts="Backspace"
              onClick={back}
              style={{ ...toolButtonStyle(), color: canGoBack ? redesignText.body : redesignText.label, cursor: canGoBack ? 'pointer' : 'default' }}
            >
              {shortLabels ? '↶ Revenir' : "↶ Revenir d'un choix"}
              {!noHints && <span style={keyHintStyle}>RETOUR ARRIÈRE</span>}
            </button>
            <button
              type="button"
              aria-keyshortcuts="R"
              aria-label={shortLabels ? 'Rejouer depuis le début' : undefined}
              onClick={restart}
              style={toolButtonStyle()}
            >
              {shortLabels ? 'Rejouer' : 'Rejouer depuis le début'}
              {!noHints && <span style={keyHintStyle}>R</span>}
            </button>
            <button
              type="button"
              aria-label={shortLabels ? 'Ouvrir dans le script' : undefined}
              onClick={() => openInScript(null)}
              style={toolButtonStyle()}
            >
              {shortLabels ? 'Script' : 'Ouvrir dans le script'}
              {!noHints && <span style={keyHintStyle}>CTRL+CLIC</span>}
            </button>
          </span>,
          toolsSlot,
        )}
      <div role="status" aria-live="polite" data-testid="play-announcer" style={srOnly}>
        {announcement}
      </div>
      {compact && (
        <div
          data-testid="play-chips"
          style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 5, padding: '0 9px 0 14px' }}
        >
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexWrap: 'wrap', gap: 5, padding: '9px 0' }}>
            {chips.map((chip) => (
              <span key={chip} style={chipStyle}>
                {chip}
              </span>
            ))}
          </div>
          <button
            type="button"
            aria-label="Revenir d'un choix"
            aria-disabled={!canGoBack || undefined}
            onClick={back}
            style={{ ...squareButtonStyle, color: canGoBack ? redesignText.body : redesignText.label }}
          >
            ↶
          </button>
          <button type="button" aria-label="Rejouer la partie" aria-keyshortcuts="R" onClick={restart} style={squareButtonStyle}>
            ↺
          </button>
        </div>
      )}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: compact ? 'column' : 'row' }}>
        <div ref={scrollerRef} data-testid="play-scroller" style={scrollerStyle}>
          <div style={compact ? compactColumnStyle : columnStyle}>
            {tail.kind === 'empty' ? (
              <p data-testid="play-empty" style={{ ...endTextStyle, fontSize: '17px' }}>
                Cette scène n'a encore aucune réplique : rien à jouer. Écrivez l'ouverture dans le script.
              </p>
            ) : (
              <>
                <PlayMarkerLine
                  prefix={startTitle ? `DÉBUT DE LA PARTIE À ${startTitle}` : 'DÉBUT DE LA SCÈNE'}
                  flag={(replay.steps.length > 0 ? replay.steps[0].entry : replay.currentEntry)?.flag}
                />
                {game.startLost && (
                  <p data-testid="play-start-lost" style={startLostStyle}>
                    La réplique choisie comme début de la partie a été supprimée : la partie repart de l'ouverture.
                    {compact ? ' Choisissez une réponse pour continuer.' : " Pour partir d'une autre réplique : J."}
                  </p>
                )}
                {replay.steps.map((step) => (
                  <PlayStep
                    key={`${step.index}:${step.node.id}`}
                    step={step}
                    color={colorOf(step.node.speaker)}
                    place={place}
                    playerName={playerName}
                    onForce={force}
                    onOpenInScript={openInScript}
                    resolutionRef={step === lastStep ? lastResolutionRef : undefined}
                    compact={compact}
                  />
                ))}
                {(tail.kind === 'choices' || tail.kind === 'continue') && (
                  <PlayStepSection
                    nodeId={tail.node.id}
                    label={`Réplique en cours ${tail.node.title} de ${tail.node.speaker || 'locuteur à préciser'}`}
                    onOpenInScript={openInScript}
                    sectionRef={tailRef}
                  >
                    <div data-testid="play-current">
                      <PlayEntryLines entry={replay.currentEntry} opening={replay.steps.length === 0} />
                      <PlayNodeLine node={tail.node} color={colorOf(tail.node.speaker)} place={place} />
                      {!compact &&
                        (tail.kind === 'choices' ? (
                          <PlayChoices
                            playerName={playerName}
                            choices={tail.choices}
                            tested={game.tested}
                            traits={traitValues}
                            onChoose={choose}
                            onOpenEmpty={() => openInScript(tail.node.id)}
                          />
                        ) : (
                          <button
                            type="button"
                            aria-keyshortcuts="Enter"
                            onClick={continueLinear}
                            style={{ ...toolButtonStyle(30), gap: 9, padding: '0 12px', marginTop: 14 }}
                          >
                            Continuer<span style={keyHintStyle}>ENTRÉE</span>
                          </button>
                        ))}
                    </div>
                  </PlayStepSection>
                )}
                {tail.kind === 'missing' && (
                  <section ref={tailRef} aria-label="Fin de ce qui est écrit" data-testid="play-missing" style={endBoxStyle}>
                    <span style={{ ...monoText(10, '0.08em'), color: redesignText.label }}>
                      {tail.choiceIndex === null
                        ? 'SUITE DE LA RÉPLIQUE — À ÉCRIRE'
                        : `SUITE DE LA RÉPONSE ${tail.choiceIndex + 1} — À ÉCRIRE`}
                    </span>
                    <p style={endTextStyle}>
                      {tail.choiceIndex === null
                        ? "La partie s'arrête ici : la suite de cette réplique n'est pas encore écrite."
                        : "La partie s'arrête ici : la suite de cette réponse n'est pas encore écrite."}
                    </p>
                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 9, marginTop: 5 }}>
                      <button
                        type="button"
                        onClick={() => openInScript(tail.parentNodeId)}
                        style={{ ...toolButtonStyle(buttonHeight), gap: 9, padding: '0 12px' }}
                      >
                        Écrire la suite dans le script{!compact && <span style={keyHintStyle}>CTRL+CLIC</span>}
                      </button>
                      {canGoBack && (
                        <button type="button" onClick={back} style={{ ...toolButtonStyle(buttonHeight), gap: 9, padding: '0 12px' }}>
                          {compact ? 'Choisir une autre réponse' : "↶ Revenir d'un choix"}
                        </button>
                      )}
                    </div>
                  </section>
                )}
                {tail.kind === 'end' && (
                  <PlayEntryLines entry={replay.currentEntry} opening={replay.steps.length === 0} />
                )}
                {tail.kind === 'end' && (
                  <section ref={tailRef} aria-label="Fin de la scène" data-testid="play-end" style={endBoxStyle}>
                    <span style={{ ...monoText(10, '0.08em'), color: redesignText.label }}>FIN DE LA SCÈNE</span>
                    <p style={endTextStyle}>La scène se termine ici.</p>
                    {coverage && coverage.testable > 0 && (
                      <span data-testid="play-end-coverage" style={{ ...monoText(10, '0.08em'), color: redesignText.secondary }}>
                        RÉPONSES TESTÉES {coverage.tested} / {coverage.testable}
                      </span>
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginTop: 5 }}>
                      <button type="button" onClick={restart} style={{ ...toolButtonStyle(buttonHeight), gap: 9, padding: '0 12px' }}>
                        Rejouer depuis le début{!compact && <span style={keyHintStyle}>R</span>}
                      </button>
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        </div>
        {compact && (tail.kind === 'choices' || tail.kind === 'continue') && (
          <div data-testid="play-pinned" style={pinnedStyle}>
            {tail.kind === 'choices' ? (
              <PlayChoices
                compact
                playerName={playerName}
                choices={tail.choices}
                tested={game.tested}
                traits={traitValues}
                onChoose={choose}
                onOpenEmpty={() => openInScript(tail.node.id)}
              />
            ) : (
              <button
                type="button"
                aria-keyshortcuts="Enter"
                onClick={continueLinear}
                style={{ ...toolButtonStyle(44), width: '100%', justifyContent: 'center' }}
              >
                Continuer
              </button>
            )}
          </div>
        )}
        {!compact && (
          <PlayRail
            open={railOpen}
            onToggle={toggleRail}
            flags={flags}
            onFlag={setFlag}
            relation={relation}
            onRelation={setRelation}
            playerName={playerName}
            traits={traits}
            onTrait={setTrait}
            scores={scores}
            onScore={setScore}
            trace={trace}
            onJump={openJump}
            onOpenGraph={openInGraph}
            simulation={
              <PlaySimulation
                effort={graphKeys.usesEffort ? effortShown : null}
                onEffort={setEffort}
                reputation={reputation}
                onReputation={setReputation}
                otherFlags={otherFlags}
                onFlag={setFlag}
                hasTests={hasTests}
                forcedIssue={game.forcedIssue}
                onForcedIssue={setForcedIssue}
                visibility={visibility}
                limits={limits}
                history={history}
                onClearHistory={clearHistory}
                coverage={coverage}
                onUntested={goToUntested}
              />
            }
          />
        )}
      </div>
      <JumpToNodeModal isOpen={jumpOpen} onClose={() => setJumpOpen(false)} onSelectNodeId={jump} />
    </div>
  )
}

