/**
 * Vue Script d'une scène (story 20.6, lot A ; boards `Main` et `Etats`) : le chemin suivi
 * depuis l'ouverture, bloc par bloc, et le fil à droite. Lecture de `document.nodes` ; le
 * chemin vit dans `scriptPathStore`. Fil d'Ariane et « FIL ▾ » partent dans la barre de vue.
 * Lot B : TAB (aucun contrôle focalisé) mène à la suite vide suivante, les flèches parcourent
 * réponses et issues, CTRL+CLIC ouvre la réplique dans le graphe.
 * Story 20.12 lot C : tant qu'une réplique du lot est À VALIDER, TAB (hors champ) mène à la
 * suivante dans l'ordre du lot, par son plus court chemin ; sinon, à la suite vide suivante.
 * Story 20.10 : bandeau de lecture seule et chargement montés par `SceneShell` et partagés avec
 * la vue Graphe.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { useCommandPaletteStore } from '../../../store/commandPaletteStore'
import { useScriptPath, useScriptPathStore } from '../../../store/scriptPathStore'
import { useSceneSheet } from '../../../hooks/useSceneSheet'
import { useSceneReadOnly } from '../../../hooks/useSceneReadOnly'
import { useMediaQuery } from '../../../hooks/useMediaQuery'
import { useVisibleReviewNotes } from '../../../store/sceneReviewStore'
import { REVIEW_MARGIN_GAP, REVIEW_MARGIN_WIDTH } from './ScriptReviewNote'
import { normalizeDialogueFilenameKey } from '../../../utils/formatDialogueTitle'
import { redesignAccent, redesignDim, redesignText } from '../../../theme/redesignTokens'
import { ThreadLotEntry } from '../lot/ThreadLotEntry'
import { useLotSlotMark, useOpenSceneLot } from '../lot/useSceneLot'
import { LOT_LABELS, lotReviewQueue, nodeStatusMap } from '../../../utils/sceneLotModel'
import {
  endingSlotKey,
  followStep,
  listOpenSlots,
  nextOpenSlot,
  pad2,
  readNodes,
  resolveScriptPath,
  scriptCounters,
  scriptSlotKey,
  shortestScriptPaths,
  type ScriptOutcome,
  type ScriptReading,
} from '../../../utils/scriptPath'
import type { SceneTier } from '../../../hooks/useSceneBinderLayout'
import { FOCUS_SLOT_BLOCK, useSceneFocusStore } from '../shell/useSceneFocus'
import { scrollBehavior } from '../../../utils/appearance'
import { ScriptBlock } from './ScriptBlock'
import { ScriptReturnLink } from './ScriptReturnLink'
import { ScriptSlot } from './ScriptSlot'
import { SCRIPT_MARGIN_INSET, scriptMargin, speakerEntryId } from './scriptMarginModel'
import { useSceneAmbiance } from '../../../hooks/useSceneAmbiance'
import { useScenePhone } from '../../../hooks/useSceneBinderLayout'
import { redesignHairline } from '../../../theme/redesignTokens'
import { useWriteSlotStore } from '../../../store/writeSlotStore'
import type { WriteSlotTarget } from '../../../store/writeSlot/model'
import { TEST_RESULT_EDGE_CONFIG } from '../../../utils/graphEdgeBuilders'
import { SceneLoading } from '../shell/SceneLoading'
import {
  ScriptThreadAside,
  ScriptThreadButton,
  ScriptThreadPopover,
  type ThreadEntry,
} from './ScriptThread'
import { monoText, speakerColor } from './scriptModel'
import { writeContinuation, writeOpening } from '../../../store/writeSlot/documentWrites'
import { isControlFocused, isModalOpen, moveScriptFocus } from './scriptKeyboard'

export interface ScriptViewProps {
  sceneId: string
  /** Le store tient-il déjà le document de cette scène ? */
  loaded: boolean
  /** Répliques annoncées par le classeur, pour « CHARGEMENT · n RÉPLIQUES ». */
  replyCount: number | null
  tier: SceneTier
  /** Emplacement du fil d'Ariane dans la barre de vue. */
  crumbSlot: HTMLElement | null
  /** Emplacement de « FIL ▾ » dans la barre de vue. */
  threadSlot: HTMLElement | null
  /** CTRL+CLIC sur un bloc : la réplique dans le graphe. */
  onOpenInGraph?: (nodeId: string) => void
  /** Ouvre le tiroir Lot (story 20.12 lot B) ; absent sans droit au tiroir. */
  onOpenLot?: () => void
  /** Mode Focus (story 20.16) : fil masqué, blocs hors focus à 0,5. */
  focusActive?: boolean
}

const scrollerStyle: CSSProperties = {
  flex: 1,
  minWidth: 0,
  overflowY: 'auto',
  position: 'relative',
  WebkitMaskImage: 'linear-gradient(to bottom, transparent 0, #000 34px)',
  maskImage: 'linear-gradient(to bottom, transparent 0, #000 34px)',
}

/** Notes de relecture en marge du bloc dès cette largeur (board `Problemes`). */
export const SCRIPT_REVIEW_MARGIN_QUERY = '(min-width: 1280px)'

/** Mesure de lecture de l'apparence (story 20.16) plus les gouttières ; 640 px par défaut. */
const columnStyle: CSSProperties = {
  maxWidth: 'calc(var(--dg-reading-measure, 640px) + 40px)',
  boxSizing: 'border-box',
  margin: '0 auto',
  padding: '34px 20px 240px',
}

/** Ambiance (story 20.20) : la marge des pastilles s'ajoute à gauche, le texte garde sa mesure. */
const marginColumnStyle: CSSProperties = {
  ...columnStyle,
  maxWidth: `calc(var(--dg-reading-measure, 640px) + ${40 + SCRIPT_MARGIN_INSET}px)`,
}

const marginInset: CSSProperties = { paddingLeft: SCRIPT_MARGIN_INSET }

function scrollIntoView(element: HTMLElement | null | undefined, block: ScrollLogicalPosition = 'start') {
  if (element && typeof element.scrollIntoView === 'function') {
    // Mouvement réduit (story 20.16) : défilement instantané.
    element.scrollIntoView({ block, behavior: scrollBehavior() })
  }
}

/** Une réplique relue a sa propre ligne : son id ne suffit plus à la distinguer. */
const passageKey = (block: ScriptReading['blocks'][number], index: number) =>
  block.revisited ? `${block.node.id}·${index}` : block.node.id

/** Bloc du Script qui contient `target` : id de réplique, la suite en cours, ou rien. */
function focusBlockOf(target: EventTarget | null, slot: HTMLElement | null): string | null {
  if (!(target instanceof Element)) return null
  if (slot?.contains(target)) return FOCUS_SLOT_BLOCK
  return target.closest('[data-block]')?.getAttribute('data-block') ?? null
}

export function ScriptView(props: ScriptViewProps) {
  const isLoading = useGraphStore((s) => s.isLoading)
  if (!props.loaded || isLoading) return <SceneLoading replyCount={props.replyCount} testId="script-loading" />
  return <ScriptReadingView {...props} />
}

function ScriptReadingView({
  sceneId,
  tier,
  crumbSlot,
  threadSlot,
  onOpenInGraph,
  onOpenLot,
  focusActive = false,
}: ScriptViewProps) {
  const nodes = useGraphStore((s) => (s.document as { nodes?: unknown } | null)?.nodes)
  const savedPath = useScriptPath(sceneId)
  const setPath = useScriptPathStore((s) => s.setPath)
  const { sheet } = useSceneSheet()
  const readOnly = useSceneReadOnly()

  const reading = useMemo(() => resolveScriptPath(nodes, savedPath), [nodes, savedPath])
  const counters = useMemo(() => scriptCounters(nodes), [nodes])
  const playerName = (sheet.pc?.name ?? 'PJ').toUpperCase()
  const firstNpc = sheet.npcs[0]?.name ?? ''

  const reviewNotes = useVisibleReviewNotes()
  const wideEnough = useMediaQuery(SCRIPT_REVIEW_MARGIN_QUERY)
  const reviewMargin = wideEnough && reviewNotes.some((note) => reading.blocks.some((block) => block.node.id === note.node_id))

  const blockRefs = useRef(new Map<string, HTMLElement>())
  const slotRef = useRef<HTMLDivElement>(null)
  const slotSectionRef = useRef<HTMLElement>(null)
  const scrollerRef = useRef<HTMLDivElement>(null)
  const [pendingScroll, setPendingScroll] = useState<string | null>(null)
  // Passage Graphe → Script : la réplique sélectionnée dans le graphe, amenée en vue.
  const scrollRequest = useScriptPathStore((s) => s.scrollRequest)
  useEffect(() => {
    if (!scrollRequest) return
    useScriptPathStore.getState().clearScrollRequest(scrollRequest.seq)
    // Une demande restée pour une autre scène est périmée : effacée, sans défilement.
    if (scrollRequest.sceneId === normalizeDialogueFilenameKey(sceneId)) setPendingScroll(scrollRequest.nodeId)
  }, [scrollRequest, sceneId])
  useEffect(() => {
    if (!pendingScroll) return
    const element = blockRefs.current.get(pendingScroll)
    if (!element) return
    scrollIntoView(element)
    setPendingScroll(null)
  }, [pendingScroll, reading])

  // Suite vide atteinte par TAB : bandeau et halo tant que la lecture finit sur elle.
  const [tabTarget, setTabTarget] = useState<string | null>(null)
  const [focusSlot, setFocusSlot] = useState(0)
  const openSlots = useMemo(() => listOpenSlots(nodes), [nodes])
  const currentSlotKey = endingSlotKey(reading.ending)
  const slotLotMark = useLotSlotMark(currentSlotKey)
  const highlight = useMemo(() => {
    if (!tabTarget || tabTarget !== currentSlotKey) return null
    const index = openSlots.findIndex((slot) => scriptSlotKey(slot) === tabTarget)
    return index < 0 ? null : { rank: index + 1, total: openSlots.length }
  }, [tabTarget, currentSlotKey, openSlots])

  const jumpToSlot = useCallback(
    (backwards: boolean): boolean => {
      const next = nextOpenSlot(openSlots, currentSlotKey, backwards)
      if (!next) return false
      setPath(sceneId, next.slot.steps)
      setTabTarget(scriptSlotKey(next.slot))
      setFocusSlot((count) => count + 1)
      return true
    },
    [openSlots, currentSlotKey, sceneId, setPath],
  )

  // Répliques du lot À VALIDER, dans l'ordre du lot (jamais en lecture seule).
  const lotJob = useOpenSceneLot()
  const graphNodes = useGraphStore((s) => s.nodes)
  // TAB ne mène qu'aux répliques À VALIDER que le Script sait atteindre, dans l'ordre du lot.
  const pendingLot = useMemo(() => {
    if (readOnly || !lotJob) return { entries: [], paths: new Map() as ReturnType<typeof shortestScriptPaths> }
    const paths = shortestScriptPaths(nodes)
    const position = new Map(lotJob.slots.map((slot, i) => [slot.key, i]))
    const entries = lotReviewQueue(lotJob, nodeStatusMap(graphNodes), new Set())
      .filter((row) => row.status === 'pending' && paths.has(row.nodeId))
      .map((row) => ({ position: position.get(row.slot.key) ?? 0, nodeId: row.nodeId }))
    return { entries, paths }
  }, [readOnly, lotJob, graphNodes, nodes])
  // Curseur = rang dans l'ordre complet du lot : une réplique gardée ou rejetée ne le perd pas.
  const [lotTabPosition, setLotTabPosition] = useState<number | null>(null)
  const jumpToPending = useCallback(
    (backwards: boolean): boolean => {
      const { entries, paths } = pendingLot
      if (entries.length === 0) return false
      const target =
        lotTabPosition === null
          ? backwards ? entries[entries.length - 1] : entries[0]
          : backwards
            ? [...entries].reverse().find((e) => e.position < lotTabPosition) ?? entries[entries.length - 1]
            : entries.find((e) => e.position > lotTabPosition) ?? entries[0]
      setPath(sceneId, paths.get(target.nodeId) ?? [])
      setTabTarget(null)
      setLotTabPosition(target.position)
      setPendingScroll(target.nodeId)
      return true
    },
    [pendingLot, lotTabPosition, sceneId, setPath],
  )
  const tabJump = useCallback(
    (backwards: boolean): boolean => (pendingLot.entries.length > 0 ? jumpToPending(backwards) : jumpToSlot(backwards)),
    [pendingLot.entries.length, jumpToPending, jumpToSlot],
  )
  const jumpRef = useRef(tabJump)
  jumpRef.current = tabJump
  // La palette « Suite vide suivante » garde son sens, lot ou pas.
  const slotJumpRef = useRef(jumpToSlot)
  slotJumpRef.current = jumpToSlot
  // Au-delà des bouts de la chaîne d'un bloc (story 18.9), TAB garde son sens : la suite vide suivante.
  const chainBoundary = useCallback((backwards: boolean) => jumpRef.current(backwards), [])

  useEffect(() => {
    if (!focusSlot) return
    const section = slotSectionRef.current
    if (!section) return
    scrollIntoView(slotRef.current)
    section.focus({ preventScroll: true })
  }, [focusSlot])

  const threadOpenRef = useRef(false)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || event.defaultPrevented) return
      if (event.ctrlKey || event.altKey || event.metaKey) return
      if (threadOpenRef.current || useCommandPaletteStore.getState().isOpen || isModalOpen()) return
      if (isControlFocused(document.activeElement)) return
      event.preventDefault()
      jumpRef.current(event.shiftKey)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  // Palette « Suite vide suivante » : une demande arrivée après le montage.
  const nextSlotRequests = useScriptPathStore((s) => s.nextSlotRequests)
  const servedRequests = useRef(nextSlotRequests)
  useEffect(() => {
    if (nextSlotRequests === servedRequests.current) return
    servedRequests.current = nextSlotRequests
    slotJumpRef.current(false)
  }, [nextSlotRequests])

  const follow = useCallback(
    (stepIndex: number, choiceIndex: number, outcome?: ScriptOutcome) => {
      setTabTarget(null)
      setPath(sceneId, followStep(reading.steps, stepIndex, choiceIndex, outcome))
    },
    [reading.steps, sceneId, setPath],
  )

  const ending = reading.ending
  const write = useCallback(() => {
    if (ending.kind !== 'slot') return
    // Le chemin affiché devient le chemin gardé : la nouvelle réplique s'y affiche.
    setPath(sceneId, reading.steps)
    setTabTarget(null)
    const id = writeContinuation(ending)
    setPendingScroll(id)
    // La réplique créée s'écrit dans son bloc, curseur en fin (story 18.5b).
    if (id) useGraphViewStore.getState().requestNodeEdit(id)
  }, [ending, reading.steps, sceneId, setPath])

  // Même emplacement que dans le Graphe : l'issue s'y nomme par son port.
  const endingTarget = useMemo<WriteSlotTarget | null>(
    () =>
      ending.kind === 'slot'
        ? {
            parentNodeId: ending.parentNodeId,
            choiceIndex: ending.choiceIndex,
            outcome: ending.outcome === null ? null : TEST_RESULT_EDGE_CONFIG[ending.outcome].handleId,
            speaker: ending.speaker,
          }
        : null,
    [ending],
  )
  // Générer garde le chemin affiché : la réplique reçue s'y affiche.
  const keepShownPath = useCallback(() => {
    setPath(sceneId, reading.steps)
    setTabTarget(null)
  }, [reading.steps, sceneId, setPath])

  const writeFirst = useCallback(() => {
    const id = writeOpening(firstNpc)
    useWriteSlotStore.getState().forgetReply(id)
    setPendingScroll(id)
    useGraphViewStore.getState().requestNodeEdit(id)
  }, [firstNpc])

  const [threadOpen, setThreadOpen] = useState(false)
  const threadButtonRef = useRef<HTMLButtonElement>(null)
  const threadInline = tier === 'wide'
  threadOpenRef.current = threadOpen && !threadInline
  useEffect(() => {
    if (threadInline) setThreadOpen(false)
  }, [threadInline])
  const closeThread = useCallback(() => setThreadOpen(false), [])

  const threadEntries = useMemo<ThreadEntry[]>(() => {
    const entries: ThreadEntry[] = reading.blocks.map((block, index) => {
      const choices = Array.isArray(block.node.choices) ? block.node.choices.length : 0
      return {
        key: passageKey(block, index),
        name: block.title,
        sub: block.step
          ? `RÉPONSE ${pad2(block.step.choiceIndex + 1)} SUR ${choices}`
          : choices > 0
            ? `${choices} RÉPONSES`
            : 'AUCUNE RÉPONSE',
        open: false,
        onSelect: () => scrollIntoView(blockRefs.current.get(block.node.id)),
      }
    })
    if (ending.kind === 'slot') {
      entries.push({
        key: 'slot',
        name: 'À écrire',
        sub: `SUITE DE LA ${ending.link}`,
        open: true,
        onSelect: () => scrollIntoView(slotRef.current),
      })
    }
    return entries
  }, [reading.blocks, ending])

  const lotEntry = onOpenLot ? <ThreadLotEntry onOpen={onOpenLot} /> : null
  const tabHint = pendingLot.entries.length > 0 ? LOT_LABELS.threadKeysPending : LOT_LABELS.threadKeysSlot

  const npcs = sheet.npcs
  const ambiance = useSceneAmbiance()
  const phone = useScenePhone()
  const withMargin = ambiance.shown && !phone
  const marginRing = ambiance.washes?.ring ?? redesignHairline.chip
  const isEmpty = reading.blocks.length === 0

  // Mode Focus : le bloc désigné (clic, focus clavier, sélection, emplacement ouvert) ; à défaut,
  // la suite vide en cours, sinon la dernière réplique lue.
  const chosenBlock = useSceneFocusStore((s) => s.block)
  const lastBlockId = reading.blocks.length > 0 ? reading.blocks[reading.blocks.length - 1].node.id : null
  const focusBlock = !focusActive
    ? null
    : chosenBlock !== null && (chosenBlock === FOCUS_SLOT_BLOCK ? ending.kind === 'slot' : reading.blocks.some((b) => b.node.id === chosenBlock))
      ? chosenBlock
      : ending.kind === 'slot'
        ? FOCUS_SLOT_BLOCK
        : lastBlockId
  const markFocusBlock = useCallback(
    (target: EventTarget | null) => {
      if (!focusActive) return
      const block = focusBlockOf(target, slotRef.current)
      if (block) useSceneFocusStore.getState().setBlock(block)
    },
    [focusActive],
  )
  // Entrer en Focus amène la suite en cours au milieu, comme le board.
  const wasFocusActive = useRef(focusActive)
  useEffect(() => {
    const entered = focusActive && !wasFocusActive.current
    wasFocusActive.current = focusActive
    if (entered && useSceneFocusStore.getState().block === null) scrollIntoView(slotRef.current, 'center')
  }, [focusActive])
  const showThread = !focusActive
  // Deux PNJ ou plus (board `Etats` 07) : une réponse dit qui parle ensuite.
  const speakerOf = useMemo(() => {
    if (npcs.length < 2) return undefined
    const speakers = new Map(readNodes(nodes).map((node) => [node.id, node.speaker]))
    return (nodeId: string) => speakers.get(nodeId)
  }, [nodes, npcs.length])

  return (
    <div data-testid="script-view" style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      {crumbSlot &&
        reading.crumbs.length > 0 &&
        createPortal(
          <span
            data-testid="script-crumb"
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
            {reading.crumbs.join(' › ')}
          </span>,
          crumbSlot,
        )}
      {threadSlot &&
        showThread &&
        !threadInline &&
        !isEmpty &&
        createPortal(
          <ScriptThreadButton open={threadOpen} onToggle={() => setThreadOpen((open) => !open)} buttonRef={threadButtonRef} />,
          threadSlot,
        )}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', position: 'relative' }}>
        <div
          ref={scrollerRef}
          data-testid="script-scroller"
          style={
            reviewMargin
              ? { ...scrollerStyle, paddingRight: REVIEW_MARGIN_GAP + REVIEW_MARGIN_WIDTH - 20, overflowX: 'hidden' }
              : scrollerStyle
          }
          onKeyDown={(event) => {
            if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return
            if (!event.key.startsWith('Arrow') || !scrollerRef.current) return
            if (moveScriptFocus(scrollerRef.current, event.target as Element, event.key)) event.preventDefault()
          }}
        >
          <div
            style={withMargin ? marginColumnStyle : columnStyle}
            data-script-margin={withMargin ? '' : undefined}
            onPointerDownCapture={(event) => markFocusBlock(event.target)}
            onFocusCapture={(event) => markFocusBlock(event.target)}
          >
            {isEmpty ? (
              <div style={withMargin ? marginInset : undefined}>
              <ScriptSlot
                opening
                target={{ parentNodeId: '', choiceIndex: null, outcome: null, speaker: firstNpc }}
                label="Première réplique à écrire"
                linkText="PREMIÈRE RÉPLIQUE — À ÉCRIRE"
                sideLabel="OUVERTURE"
                speakerColor={speakerColor(firstNpc, npcs)}
                readOnly={readOnly}
                onWrite={writeFirst}
              />
              </div>
            ) : (
              reading.blocks.map((block, index) => block.revisited ? (
                <ScriptReturnLink
                  key={passageKey(block, index)}
                  testId="script-revisit"
                  title={block.title}
                  step={block.step}
                  inset={withMargin ? SCRIPT_MARGIN_INSET : 0}
                  onGo={() => scrollIntoView(blockRefs.current.get(block.node.id))}
                />
              ) : (
                <ScriptBlock
                  key={block.node.id}
                  block={block}
                  speakerColor={speakerColor(block.node.speaker, npcs)}
                  playerName={playerName}
                  onFollow={follow}
                  onOpenInGraph={onOpenInGraph}
                  onChainBoundary={chainBoundary}
                  readOnly={readOnly}
                  speakerOf={speakerOf}
                  reviewMargin={reviewMargin}
                  dimmed={focusBlock !== null && focusBlock !== block.node.id}
                  margin={
                    withMargin
                      ? scriptMargin(
                          block.node.speaker ?? '',
                          speakerColor(block.node.speaker, npcs),
                          marginRing,
                          speakerEntryId(block.node.speaker ?? '', sheet),
                        )
                      : null
                  }
                  articleRef={(element) => {
                    if (element) blockRefs.current.set(block.node.id, element)
                    else blockRefs.current.delete(block.node.id)
                  }}
                />
              ))
            )}
            {ending.kind === 'slot' && (
              <div
                ref={slotRef}
                style={{
                  scrollMarginTop: 34,
                  ...(withMargin && marginInset),
                  ...(focusActive && {
                    opacity: focusBlock === FOCUS_SLOT_BLOCK ? 1 : redesignDim.focusBlock,
                    transition: 'opacity var(--dg-motion-base, 160ms) ease-out',
                  }),
                }}
              >
                {slotLotMark && (
                  <span
                    data-testid="script-slot-lot-mark"
                    style={{ ...monoText(10, '0.08em'), display: 'block', marginBottom: 9, color: redesignAccent.text }}
                  >
                    {slotLotMark}
                  </span>
                )}
                <ScriptSlot
                  target={endingTarget ?? { parentNodeId: ending.parentNodeId, choiceIndex: null, outcome: null, speaker: '' }}
                  onBeforeGenerate={keepShownPath}
                  label="Suite à écrire"
                  linkText={`SUITE DE LA ${ending.link} — À ÉCRIRE`}
                  sideLabel={`SUITE DE LA ${ending.link}`}
                  speakerColor={speakerColor(ending.speaker, npcs)}
                  readOnly={readOnly}
                  onWrite={write}
                  highlight={highlight}
                  sectionRef={slotSectionRef}
                />
              </div>
            )}
            {ending.kind === 'return' && (
              <ScriptReturnLink
                testId="script-return"
                title={ending.title}
                inset={withMargin ? SCRIPT_MARGIN_INSET : 0}
                onGo={() => scrollIntoView(blockRefs.current.get(ending.targetId))}
              />
            )}
          </div>
        </div>
        {showThread && threadInline && !isEmpty && <ScriptThreadAside entries={threadEntries} counters={counters} lotEntry={lotEntry} tabHint={tabHint} />}
        {showThread && !threadInline && threadOpen && !isEmpty && (
          <ScriptThreadPopover
            entries={threadEntries}
            counters={counters}
            lotEntry={lotEntry}
            tabHint={tabHint}
            onClose={closeThread}
            returnFocusRef={threadButtonRef}
          />
        )}
      </div>
    </div>
  )
}
