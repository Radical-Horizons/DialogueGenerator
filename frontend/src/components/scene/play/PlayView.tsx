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
 * La partie est dans `usePlaySession`, ses gestes dans `usePlayActions`, ses touches dans
 * `usePlayKeyboard`, le rail dans `usePlayRail` et `usePlaySimulation` ; la colonne est `PlayStory`.
 */
import { useCallback, useMemo, type CSSProperties } from 'react'
import { useNarrowInlineSize } from '../../../hooks/useNarrowInlineSize'
import { useGraphStore } from '../../../store/graphStore'
import { usePlayStore } from '../../../store/playStore'
import { JumpToNodeModal } from '../../graph/JumpToNodeModal'
import { SceneLoading } from '../shell/SceneLoading'
import { PlayCrumb, PlayTools } from './PlayBarSlots'
import { PlayCompactState, PlayPinnedChoices } from './PlayCompact'
import { traceSub, upper } from './playModel'
import { PlayRail } from './PlayRail'
import { PlaySimulation } from './PlaySimulation'
import { PlayStory } from './PlayStory'
import { usePlayActions } from './usePlayActions'
import { usePlayKeyboard } from './usePlayKeyboard'
import { usePlayRail } from './usePlayRail'
import { usePlaySession } from './usePlaySession'
import { usePlaySimulation } from './usePlaySimulation'

export interface PlayViewProps {
  sceneId: string
  /** Le store tient-il déjà le document de cette scène ? */
  loaded: boolean
  replyCount: number | null
  /** Emplacement du fil dans la barre de vue. */
  crumbSlot: HTMLElement | null
  /** Emplacement de « ↶ Revenir à la réponse précédente », « Rejouer » et « Ouvrir dans le script ». */
  toolsSlot: HTMLElement | null
  /** Ouvre le Script sur une réplique (le chemin joué y est déjà recopié). */
  onOpenInScript: (nodeId: string | null) => void
  /** G : ouvre le graphe sur une réplique. */
  onOpenInGraph?: (nodeId: string | null) => void
  /** Téléphone (< 768 px, board `Mobile`) : ni rail ni outils de barre, choix au bas de l'écran. */
  compact?: boolean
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
const TOOL_HINTS_MIN_WIDTH = 1390
const TOOL_LABELS_MIN_WIDTH = 1250

export function PlayView(props: PlayViewProps) {
  const isLoading = useGraphStore((s) => s.isLoading)
  if (!props.loaded || isLoading) return <SceneLoading replyCount={props.replyCount} testId="play-loading" />
  return <PlayGame {...props} />
}

function PlayGame({ sceneId, crumbSlot, toolsSlot, onOpenInScript, onOpenInGraph, compact = false }: PlayViewProps) {
  const railOpen = usePlayStore((s) => s.railOpen)
  const { ref: hintsRef, isNarrow: noHints } = useNarrowInlineSize(TOOL_HINTS_MIN_WIDTH)
  const { ref: labelsRef, isNarrow: shortLabels } = useNarrowInlineSize(TOOL_LABELS_MIN_WIDTH)
  const rootRef = useCallback(
    (node: HTMLDivElement | null) => {
      hintsRef(node)
      labelsRef(node)
    },
    [hintsRef, labelsRef],
  )

  const session = usePlaySession(sceneId)
  const { game, replay, playerName, canGoBack } = session
  const { tail } = replay
  const actions = usePlayActions(session, onOpenInScript, onOpenInGraph)
  usePlayKeyboard(tail, actions, compact)
  const { titleOf, scores, setScore, flags, otherFlags, setFlag, relation, relationUntracked, setRelation, traits, setTrait, trace } =
    usePlayRail(session)
  const simulation = usePlaySimulation(session, titleOf, actions.jump)

  const lastStep = replay.steps[replay.steps.length - 1]
  // Annonce polie : la réplique atteinte, précédée de la résolution du dernier pas.
  const announcement = (() => {
    const resolved = lastStep ? `${traceSub(lastStep)}. ` : ''
    if (tail.kind === 'choices' || tail.kind === 'continue')
      return `${resolved}${tail.node.title}, ${tail.node.speaker || 'locuteur à préciser'}.`
    if (tail.kind === 'missing') return `${resolved}Suite à écrire.`
    if (tail.kind === 'end') return `${resolved}Fin de la scène.`
    return ''
  })()

  const chips = useMemo(() => {
    const list: string[] = []
    if (relation) for (const row of relation.rows) list.push(`${upper(row.name)} ${row.value}`)
    for (const flag of flags) if (flag.on) list.push(`FLAG ${flag.id}`)
    return list
  }, [relation, flags])

  return (
    <div ref={rootRef} data-testid="play-view" style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      {crumbSlot && replay.crumbs.length > 0 && <PlayCrumb slot={crumbSlot} crumbs={replay.crumbs} />}
      {toolsSlot && !compact && (
        <PlayTools slot={toolsSlot} canGoBack={canGoBack} noHints={noHints} shortLabels={shortLabels} actions={actions} />
      )}
      <div role="status" aria-live="polite" data-testid="play-announcer" style={srOnly}>
        {announcement}
      </div>
      {compact && <PlayCompactState chips={chips} canGoBack={canGoBack} actions={actions} />}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: compact ? 'column' : 'row' }}>
        <PlayStory session={session} actions={actions} titleOf={titleOf} coverage={simulation.coverage} compact={compact} />
        {compact && <PlayPinnedChoices session={session} actions={actions} />}
        {!compact && (
          <PlayRail
            open={railOpen}
            onToggle={actions.toggleRail}
            flags={flags}
            onFlag={setFlag}
            relation={relation}
            relationUntracked={relationUntracked}
            onRelation={setRelation}
            playerName={playerName}
            traits={traits}
            onTrait={setTrait}
            scores={scores}
            onScore={setScore}
            trace={trace}
            onJump={actions.openJump}
            onOpenGraph={actions.openInGraph}
            simulation={
              <PlaySimulation
                effort={simulation.effort}
                onEffort={simulation.setEffort}
                reputation={simulation.reputation}
                onReputation={simulation.setReputation}
                otherFlags={otherFlags}
                onFlag={setFlag}
                hasTests={simulation.hasTests}
                forcedIssue={game.forcedIssue}
                onForcedIssue={simulation.setForcedIssue}
                visibility={simulation.visibility}
                history={simulation.history}
                onClearHistory={simulation.clearHistory}
                coverage={simulation.coverage}
                onUntested={simulation.goToUntested}
              />
            }
          />
        )}
      </div>
      <JumpToNodeModal isOpen={actions.jumpOpen} onClose={actions.closeJump} onSelectNodeId={actions.jump} />
    </div>
  )
}
