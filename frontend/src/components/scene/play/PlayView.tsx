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
 * Touches (hors champ, rien d'ouvert par-dessus) : 1–9 choisissent (position de la touche : la
 * rangée du haut d'un clavier AZERTY compte), RETOUR ARRIÈRE revient, R rejoue, D replie le rail,
 * ENTRÉE continue une réplique sans réponse.
 */
import { useCallback, useEffect, useMemo, useRef, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import type { Node } from 'reactflow'
import { getTraitAxes, traitAxesQueryKey } from '../../../api/gddFiches'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { useCommandPaletteStore } from '../../../store/commandPaletteStore'
import { usePlayGame, usePlayStore } from '../../../store/playStore'
import { useSceneSheet } from '../../../hooks/useSceneSheet'
import { useNarrowInlineSize } from '../../../hooks/useNarrowInlineSize'
import { buildInitialEvalState } from '../../../hooks/useScenarioPlaythrough'
import { redesignFont, redesignHairline, redesignText } from '../../../theme/redesignTokens'
import { parseAttributeSkillTest } from '../../../utils/attributeSkillTest'
import { playthroughTestDetail, traitBlockReason } from '../../../utils/scenarioPlaythroughEngine'
import {
  outcomeOfIssue,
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
}

const scrollerStyle: CSSProperties = {
  flex: 1,
  minWidth: 0,
  overflowY: 'auto',
  position: 'relative',
  WebkitMaskImage: 'linear-gradient(to bottom, transparent 0, #000 24px)',
  maskImage: 'linear-gradient(to bottom, transparent 0, #000 24px)',
}

const columnStyle: CSSProperties = {
  maxWidth: 740,
  boxSizing: 'border-box',
  margin: '0 auto',
  padding: '34px 20px',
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

const endTextStyle: CSSProperties = {
  margin: 0,
  fontFamily: redesignFont.serif,
  fontSize: '19.5px',
  lineHeight: 1.5,
  color: redesignText.muted,
}

/** Une case à cocher ou un bouton du rail ne prend pas les touches de la partie ; un champ, si. */
const NON_TEXT_INPUTS = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image'])

function isTextEntry(element: Element | null): boolean {
  if (!element) return false
  const el = element as HTMLElement
  if (el.tagName === 'INPUT') return !NON_TEXT_INPUTS.has((el as HTMLInputElement).type)
  return el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
}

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

function PlayGame({ sceneId, crumbSlot, toolsSlot, onOpenInScript }: PlayViewProps) {
  const nodes = useGraphStore((s) => s.nodes)
  const edges = useGraphStore((s) => s.edges)
  const bindings = useGraphStore((s) => s.dialogueFlagBindings)
  const gameSystemsState = useGraphViewStore((s) => s.previewGameSystemsState)
  const catalogById = useGraphViewStore((s) => s.previewCatalogById)
  const game = usePlayGame(sceneId)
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
  const replay = useMemo(
    () =>
      replayPlaythrough(
        { nodes, edges },
        game.steps,
        { evalState: initialEvalState, gameSystemsState, catalogById, traits: traitValues, playerName: pcName },
        game.flagOverrides,
      ),
    [nodes, edges, game.steps, game.flagOverrides, initialEvalState, gameSystemsState, catalogById, traitValues, pcName],
  )

  // Un pas devenu invalide (édition ailleurs) tronque la partie : le store et le Script suivent.
  useEffect(() => {
    if (JSON.stringify(replay.validSteps) !== JSON.stringify(game.steps)) {
      usePlayStore.getState().replaceSteps(sceneId, replay.validSteps)
    }
  }, [replay.validSteps, game.steps, sceneId])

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
        // Le score du moment est figé dans le pas ; l'issue calculée, sans dé.
        const detail = playthroughTestDetail(String(choice.choice.test), replay.gameSystemsState)
        step.outcome = detail ? outcomeOfIssue(detail.issue) : DEFAULT_SCRIPT_OUTCOME
        if (detail) step.scores = { a: detail.a, b: detail.b }
      }
      store().choose(sceneId, step, choice.key)
    },
    [store, sceneId, replay.gameSystemsState],
  )
  const continueLinear = useCallback(() => {
    if (tail.kind === 'continue') store().continueLinear(sceneId)
  }, [store, sceneId, tail.kind])
  const openInScript = useCallback(
    (nodeId: string | null) => onOpenInScript(nodeId ?? replay.currentNodeId),
    [onOpenInScript, replay.currentNodeId],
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
      if (!choice || choice.status !== 'playable') return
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
    if (letter === 'd' && !event.repeat) {
      event.preventDefault()
      toggleRail()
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

  // Seuls les flags booléens se cochent ; compteurs et chaînes relèvent du tiroir de simulation (lot C).
  const flags = useMemo<PlayRailFlag[]>(
    () =>
      Object.entries(replay.evalState.flags)
        .filter(([, value]) => typeof value === 'boolean')
        .map(([id, value]) => {
          const on = value === true
          const source = replay.flagSources[id]
          return { id, on, state: !on ? 'NON POSÉ' : source ? `POSÉ · ${upper(titleOf(source))}` : 'POSÉ' }
        }),
    [replay.evalState.flags, replay.flagSources, titleOf],
  )
  const setFlag = useCallback((flagId: string, value: boolean) => store().setFlag(sceneId, flagId, value), [store, sceneId])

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

  const lastStep = replay.steps[replay.steps.length - 1]
  const colorOf = (speaker: string) => speakerColor(speaker, npcs)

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
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <div ref={scrollerRef} data-testid="play-scroller" style={scrollerStyle}>
          <div style={columnStyle}>
            {tail.kind === 'empty' ? (
              <p data-testid="play-empty" style={{ ...endTextStyle, fontSize: '17px' }}>
                Cette scène n'a encore aucune réplique : rien à jouer. Écrivez l'ouverture dans le script.
              </p>
            ) : (
              <>
                <PlayMarkerLine
                  prefix="DÉBUT DE LA SCÈNE"
                  flag={(replay.steps.length > 0 ? replay.steps[0].entry : replay.currentEntry)?.flag}
                />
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
                      {tail.kind === 'choices' ? (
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
                      )}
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
                        style={{ ...toolButtonStyle(30), gap: 9, padding: '0 12px' }}
                      >
                        Écrire la suite dans le script<span style={keyHintStyle}>CTRL+CLIC</span>
                      </button>
                      {canGoBack && (
                        <button type="button" onClick={back} style={{ ...toolButtonStyle(30), gap: 9, padding: '0 12px' }}>
                          ↶ Revenir d'un choix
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
                    <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginTop: 5 }}>
                      <button type="button" onClick={restart} style={{ ...toolButtonStyle(30), gap: 9, padding: '0 12px' }}>
                        Rejouer depuis le début<span style={keyHintStyle}>R</span>
                      </button>
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        </div>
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
        />
      </div>
    </div>
  )
}

