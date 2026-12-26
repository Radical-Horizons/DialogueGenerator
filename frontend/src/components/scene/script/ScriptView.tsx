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
import { useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { useGraphStore } from '../../../store/graphStore'
import { useScriptPath } from '../../../store/scriptPathStore'
import { useVisibleReviewNotes } from '../../../store/sceneReviewStore'
import { useMediaQuery } from '../../../hooks/useMediaQuery'
import { useSceneAmbiance } from '../../../hooks/useSceneAmbiance'
import { useScenePhone, type SceneTier } from '../../../hooks/useSceneBinderLayout'
import { useSceneReadOnly } from '../../../hooks/useSceneReadOnly'
import { useSceneSheet } from '../../../hooks/useSceneSheet'
import { redesignHairline, redesignText } from '../../../theme/redesignTokens'
import { endingSlotKey, readNodes, resolveScriptPath } from '../../../utils/scriptPath'
import { SceneLoading } from '../shell/SceneLoading'
import { FOCUS_SLOT_BLOCK } from '../shell/useSceneFocus'
import { ScriptBlock } from './ScriptBlock'
import { ScriptEnding } from './ScriptEnding'
import { ScriptReturnLink } from './ScriptReturnLink'
import { REVIEW_MARGIN_GAP, REVIEW_MARGIN_WIDTH } from './ScriptReviewNote'
import { ScriptSlot } from './ScriptSlot'
import { ScriptThreadHost } from './ScriptThreadHost'
import { moveScriptFocus } from './scriptKeyboard'
import { SCRIPT_MARGIN_INSET, scriptMargin, speakerEntryId } from './scriptMarginModel'
import { monoText, speakerColor } from './scriptModel'
import { passageKey } from './scriptThreadEntries'
import { useScriptFocusBlock } from './useScriptFocusBlock'
import { useScriptJumps } from './useScriptJumps'
import { useScriptScroll } from './useScriptScroll'
import { useScriptWriting } from './useScriptWriting'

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

const crumbStyle: CSSProperties = {
  ...monoText(10, '0.05em'),
  display: 'block',
  minWidth: 0,
  color: redesignText.label,
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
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
  const reading = useMemo(() => resolveScriptPath(nodes, savedPath), [nodes, savedPath])
  const { blocks, ending } = reading
  const { sheet } = useSceneSheet()
  const npcs = sheet.npcs
  const firstNpc = npcs[0]?.name ?? ''
  const readOnly = useSceneReadOnly()

  const threadInline = tier === 'wide'
  const [threadOpen, setThreadOpen] = useState(false)
  const scroll = useScriptScroll(sceneId, reading)
  const jumps = useScriptJumps({
    sceneId,
    nodes,
    currentSlotKey: endingSlotKey(ending),
    readOnly,
    suspended: threadOpen && !threadInline && !focusActive,
    scroll,
  })
  const writing = useScriptWriting({ sceneId, reading, firstNpc, scroll, jumps })
  const { focusBlock, markFocusBlock } = useScriptFocusBlock(focusActive, reading, scroll)

  const reviewNotes = useVisibleReviewNotes()
  const wideEnough = useMediaQuery(SCRIPT_REVIEW_MARGIN_QUERY)
  const reviewMargin = wideEnough && reviewNotes.some((note) => blocks.some((block) => block.node.id === note.node_id))

  const ambiance = useSceneAmbiance()
  const phone = useScenePhone()
  const withMargin = ambiance.shown && !phone
  const inset = withMargin ? SCRIPT_MARGIN_INSET : 0
  const marginRing = ambiance.washes?.ring ?? redesignHairline.chip
  const marginOf = (speaker = '') =>
    withMargin ? scriptMargin(speaker, speakerColor(speaker, npcs), marginRing, speakerEntryId(speaker, sheet)) : null

  // Deux PNJ ou plus (board `Etats` 07) : une réponse dit qui parle ensuite.
  const speakerOf = useMemo(() => {
    if (npcs.length < 2) return undefined
    const speakers = new Map(readNodes(nodes).map((node) => [node.id, node.speaker]))
    return (nodeId: string) => speakers.get(nodeId)
  }, [nodes, npcs.length])

  const scrollerRef = useRef<HTMLDivElement>(null)
  const isEmpty = blocks.length === 0

  return (
    <div data-testid="script-view" style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      {crumbSlot &&
        reading.crumbs.length > 0 &&
        createPortal(
          <span data-testid="script-crumb" style={crumbStyle}>
            {reading.crumbs.join(' › ')}
          </span>,
          crumbSlot,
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
            {isEmpty && (
              <div style={{ paddingLeft: inset }}>
                <ScriptSlot
                  opening
                  target={{ parentNodeId: '', choiceIndex: null, outcome: null, speaker: firstNpc }}
                  label="Première réplique à écrire"
                  linkText="PREMIÈRE RÉPLIQUE — À ÉCRIRE"
                  sideLabel="OUVERTURE"
                  speakerColor={speakerColor(firstNpc, npcs)}
                  readOnly={readOnly}
                  onWrite={writing.writeFirst}
                />
              </div>
            )}
            {blocks.map((block, index) =>
              block.revisited ? (
                <ScriptReturnLink
                  key={passageKey(block, index)}
                  testId="script-revisit"
                  title={block.title}
                  step={block.step}
                  inset={inset}
                  onGo={() => scroll.showBlock(block.node.id)}
                />
              ) : (
                <ScriptBlock
                  key={passageKey(block, index)}
                  block={block}
                  speakerColor={speakerColor(block.node.speaker, npcs)}
                  playerName={(sheet.pc?.name ?? 'PJ').toUpperCase()}
                  onFollow={writing.follow}
                  onOpenInGraph={onOpenInGraph}
                  onChainBoundary={jumps.onChainBoundary}
                  readOnly={readOnly}
                  speakerOf={speakerOf}
                  reviewMargin={reviewMargin}
                  dimmed={focusBlock !== null && focusBlock !== block.node.id}
                  margin={marginOf(block.node.speaker)}
                  articleRef={(element) => scroll.trackBlock(block.node.id, element)}
                />
              ),
            )}
            <ScriptEnding
              ending={ending}
              target={writing.endingTarget}
              speakerColor={speakerColor(ending.kind === 'slot' ? ending.speaker : '', npcs)}
              readOnly={readOnly}
              highlight={jumps.highlight}
              slotRef={scroll.slotRef}
              sectionRef={jumps.slotSectionRef}
              inset={inset}
              lit={focusActive ? focusBlock === FOCUS_SLOT_BLOCK : null}
              onWrite={writing.write}
              onBeforeGenerate={writing.keepShownPath}
              onShowBlock={scroll.showBlock}
            />
          </div>
        </div>
        {!focusActive && !isEmpty && (
          <ScriptThreadHost
            nodes={nodes}
            reading={reading}
            scroll={scroll}
            inline={threadInline}
            open={threadOpen}
            onOpenChange={setThreadOpen}
            buttonSlot={threadSlot}
            lotPending={jumps.lotPending}
            onOpenLot={onOpenLot}
          />
        )}
      </div>
    </div>
  )
}
