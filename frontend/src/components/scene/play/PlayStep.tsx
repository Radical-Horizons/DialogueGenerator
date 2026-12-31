/**
 * Une réplique de la partie (board `Jouer`) : portrait du locuteur (sans image, sa pastille d'initiales), nom dans sa couleur, titre à
 * droite, réplique en serif par `DialogueLineText`, sans aucun champ. Un pas passé pâlit,
 * suivi du bloc « PJ · RÉPONSE n » et, pour un test, de sa résolution. CTRL+CLIC ouvre la réplique
 * dans le Script. Au-dessus d'une réplique (lot B) : « FLAG X POSÉ » quand elle pose un flag et
 * « ▲ CONDITION D'ENTRÉE NON REMPLIE — … » quand sa condition échoue à l'arrivée.
 */
import type { CSSProperties, ReactNode, Ref } from 'react'
import { DialogueLineText } from '../../shared/DialogueLineText'
import { GddPortrait } from '../../shared/GddPortrait'
import { redesignFont, redesignHairline, redesignState, redesignSurface, redesignText } from '../../../theme/redesignTokens'
import type { PlayEntry, PlayNodeView, ReplayedStep } from '../../../utils/playthroughReplay'
import type { ScriptOutcome } from '../../../utils/scriptPath'
import { monoText } from '../script/scriptModel'
import { avatarStyle, speakerInitials } from './playModel'
import { PlayResolution } from './PlayResolution'

const NO_SPEAKER = 'Locuteur à préciser'

/**
 * Pas déjà joué : plus pâle que la réplique courante, par ses couleurs et non par une opacité, qui
 * ferait tomber noms et étiquettes sous 4,5:1 (story 14.3).
 */
const quieter = (line: string): CSSProperties =>
  ({
    '--dg-text-dialogue': line,
    '--dg-text-body': line,
    '--dg-text-secondary': redesignText.label,
    '--dg-text-muted': redesignText.label,
  }) as CSSProperties
const PAST_LINE = quieter(redesignText.past)
const PAST_ANSWER = quieter(redesignText.pastAnswer)

/**
 * Ligne mono du board : « DÉBUT DE LA SCÈNE · FLAG MetGrish POSÉ » à l'ouverture, « FLAG X POSÉ »
 * ailleurs ; `prefix` seul quand rien n'est posé.
 */
export function PlayMarkerLine({ prefix, flag }: { prefix?: string; flag?: string }) {
  if (!prefix && !flag) return null
  return (
    <div
      data-testid="play-marker"
      style={{
        ...monoText(10, '0.06em'),
        display: 'flex',
        alignItems: 'center',
        gap: 9,
        marginBottom: 20,
        color: redesignText.label,
      }}
    >
      <span aria-hidden="true" style={{ width: 20, height: 1, flex: 'none', background: redesignHairline.strong }} />
      <span>
        {prefix}
        {prefix && flag && ' · '}
        {flag && (
          <>
            FLAG <span style={{ color: redesignText.secondary }}>{flag}</span> POSÉ
          </>
        )}
      </span>
    </div>
  )
}

/** Ce qui précède une réplique : son flag (hors ouverture, portée par la ligne de début) et sa condition. */
export function PlayEntryLines({ entry, opening }: { entry: PlayEntry | null | undefined; opening: boolean }) {
  if (!entry) return null
  return (
    <>
      {!opening && <PlayMarkerLine flag={entry.flag} />}
      {entry.warning && (
        <div
          role="note"
          data-testid="play-entry-warning"
          style={{ ...monoText(10, '0.06em'), marginBottom: 14, color: redesignState.pending }}
        >
          {`▲ CONDITION D'ENTRÉE NON REMPLIE — ${entry.warning}`}
        </div>
      )}
    </>
  )
}

export function PlayNodeLine({
  node,
  color,
  entryId,
  place,
}: {
  node: PlayNodeView
  color: string
  /** Fiche du locuteur, pour son portrait. */
  entryId: string | null
  /** Lieu de la fiche de scène, sous le nom. */
  place: string
}) {
  const speaker = node.speaker || NO_SPEAKER
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 14 }}>
        <GddPortrait
          entryId={entryId}
          size={34}
          ariaHidden
          testId="play-portrait"
          fallback={
            <span aria-hidden="true" style={avatarStyle(34, color)}>
              {speakerInitials(node.speaker) || '?'}
            </span>
          }
        />
        <span style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
          <span style={{ ...monoText(11, '0.12em'), color, textTransform: 'uppercase' }}>{speaker}</span>
          {place && (
            <span style={{ ...monoText(10, '0.08em'), color: redesignText.label, textTransform: 'uppercase' }}>{place}</span>
          )}
        </span>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: '12px', color: redesignText.muted }}>{node.title}</span>
      </div>
      <div
        data-testid="play-line"
        style={{
          margin: '0 0 14px',
          fontFamily: redesignFont.serif,
          fontSize: 'var(--dg-reading-size, 19px)',
          lineHeight: 1.55,
          color: redesignText.dialogue,
        }}
      >
        <DialogueLineText
          text={node.line}
          narrationStyle={{ margin: '3px 0', fontFamily: redesignFont.sans, fontSize: 'var(--dg-reading-direction-size, 15px)' }}
        />
      </div>
    </div>
  )
}

export function PlayAnswer({
  playerName,
  entryId,
  number,
  text,
}: {
  playerName: string
  /** Fiche du PJ, pour son portrait. */
  entryId: string | null
  number: number
  text: string
}) {
  const place: CSSProperties = { margin: '2px 0 0 4px' }
  return (
    <div style={{ ...PAST_ANSWER, marginTop: 20, display: 'grid', gridTemplateColumns: '34px minmax(0, 1fr)', columnGap: 14 }}>
      <GddPortrait
        entryId={entryId}
        size={26}
        ariaHidden
        testId="play-player-portrait"
        style={place}
        fallback={
          <span aria-hidden="true" style={{ ...avatarStyle(26, redesignSurface.nodeHeader), color: redesignText.body, ...place }}>
            {speakerInitials(playerName) || 'PJ'}
          </span>
        }
      />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        <span style={{ ...monoText(10, '0.1em'), color: redesignText.secondary, textTransform: 'uppercase' }}>
          {`${playerName} · RÉPONSE ${number}`}
        </span>
        <p style={{ margin: 0, fontSize: '15.5px', lineHeight: 1.5, color: redesignText.body }}>
          <DialogueLineText text={text} />
        </p>
      </div>
    </div>
  )
}

export function PlayStepSection({
  nodeId,
  label,
  onOpenInScript,
  sectionRef,
  children,
}: {
  nodeId: string
  label: string
  onOpenInScript: (nodeId: string) => void
  sectionRef?: Ref<HTMLElement>
  children: ReactNode
}) {
  return (
    <section
      ref={sectionRef}
      aria-label={label}
      data-play-node={nodeId}
      onClickCapture={(event) => {
        if (!(event.ctrlKey || event.metaKey)) return
        if ((event.target as Element).closest('button')) return
        event.preventDefault()
        event.stopPropagation()
        onOpenInScript(nodeId)
      }}
      style={{ marginBottom: 20 }}
    >
      {children}
    </section>
  )
}

export function PlayStep({
  step,
  color,
  entryId,
  place,
  playerName,
  playerEntryId,
  onForce,
  onOpenInScript,
  resolutionRef,
}: {
  step: ReplayedStep
  color: string
  entryId: string | null
  place: string
  playerName: string
  playerEntryId: string | null
  onForce: (stepIndex: number, outcome: ScriptOutcome, calculated: ScriptOutcome) => void
  onOpenInScript: (nodeId: string) => void
  resolutionRef?: Ref<HTMLDivElement>
}) {
  const speaker = step.node.speaker || NO_SPEAKER
  return (
    <PlayStepSection
      nodeId={step.node.id}
      label={`Réplique jouée ${step.node.title} de ${speaker}`}
      onOpenInScript={onOpenInScript}
    >
      <PlayEntryLines entry={step.entry} opening={step.index === 0} />
      <div data-testid="play-past-line" style={PAST_LINE}>
        <PlayNodeLine node={step.node} color={color} entryId={entryId} place={place} />
      </div>
      {step.kind === 'choice' && (
        <PlayAnswer
          playerName={playerName}
          entryId={playerEntryId}
          number={(step.choiceIndex ?? 0) + 1}
          text={step.choiceText ?? ''}
        />
      )}
      {step.resolution && (
        <div ref={resolutionRef}>
          <PlayResolution
            resolution={step.resolution}
            onForce={(outcome) => onForce(step.index, outcome, step.resolution!.calculated)}
          />
        </div>
      )}
    </PlayStepSection>
  )
}
