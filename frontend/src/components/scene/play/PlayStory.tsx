/** Colonne de la partie : les pas joués, la réplique en cours et ses réponses, ou la fin. */
import { useEffect, useRef, type CSSProperties } from 'react'
import { useSceneTargetHeight } from '../../../hooks/useSceneBinderLayout'
import { redesignText } from '../../../theme/redesignTokens'
import { speakerColor } from '../script/scriptModel'
import { PlayChoices } from './PlayChoices'
import { endTextStyle, keyHintStyle, toolButtonStyle, upper } from './playModel'
import { PlayEntryLines, PlayMarkerLine, PlayNodeLine, PlayStep, PlayStepSection } from './PlayStep'
import { PlayEnd, PlayMissing } from './PlayStops'
import type { PlayActions } from './usePlayActions'
import type { PlaySession } from './usePlaySession'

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

const startLostStyle: CSSProperties = {
  margin: '-9px 0 20px',
  fontSize: '13px',
  lineHeight: 1.5,
  color: redesignText.secondary,
}

export function PlayStory({
  session: { game, replay, traitValues, playerName, playerEntryId, place, npcs, entryIdOf, canGoBack },
  actions,
  titleOf,
  coverage,
  compact,
}: {
  session: PlaySession
  actions: PlayActions
  titleOf: (nodeId: string) => string
  coverage: { tested: number; testable: number } | null
  compact: boolean
}) {
  const { force, choose, continueLinear, openInScript } = actions
  const { tail } = replay
  const continueHeight = useSceneTargetHeight(30)
  const lastStep = replay.steps[replay.steps.length - 1]
  const colorOf = (speaker: string) => speakerColor(speaker, npcs)
  const startTitle = replay.startOverridden && replay.startId ? upper(titleOf(replay.startId)) : null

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

  return (
    <div ref={scrollerRef} data-testid="play-scroller" style={scrollerStyle}>
      <div style={compact ? compactColumnStyle : columnStyle}>
        {tail.kind === 'empty' ? (
          <p data-testid="play-empty" style={{ ...endTextStyle, fontSize: '17px' }}>
            Cette scène n'a encore aucune réplique : rien à jouer. Écrire l'ouverture dans le script.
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
                {compact ? ' Choisir une réponse pour continuer.' : " Pour partir d'une autre réplique : J."}
              </p>
            )}
            {replay.steps.map((step) => (
              <PlayStep
                key={`${step.index}:${step.node.id}`}
                step={step}
                color={colorOf(step.node.speaker)}
                entryId={entryIdOf(step.node.speaker)}
                place={place}
                playerName={playerName}
                playerEntryId={playerEntryId}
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
                  <PlayNodeLine
                    node={tail.node}
                    color={colorOf(tail.node.speaker)}
                    entryId={entryIdOf(tail.node.speaker)}
                    place={place}
                  />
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
                        style={{ ...toolButtonStyle(continueHeight), gap: 9, padding: '0 12px', marginTop: 14 }}
                      >
                        Continuer<span style={keyHintStyle}>ENTRÉE</span>
                      </button>
                    ))}
                </div>
              </PlayStepSection>
            )}
            {tail.kind === 'missing' && (
              <PlayMissing
                choiceIndex={tail.choiceIndex}
                parentNodeId={tail.parentNodeId}
                sectionRef={tailRef}
                canGoBack={canGoBack}
                compact={compact}
                actions={actions}
              />
            )}
            {tail.kind === 'end' && (
              <>
                <PlayEntryLines entry={replay.currentEntry} opening={replay.steps.length === 0} />
                <PlayEnd coverage={coverage} sectionRef={tailRef} compact={compact} onRestart={actions.restart} />
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
