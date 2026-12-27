/**
 * Résolution d'un test joué (board `Jouer`) : « TEST ARTISANAT · DD 12 — SCORE 14 (RAISON 8 +
 * ARTISANAT 6) · RÉUSSITE », calculée sans dé sur les scores figés au moment du choix. « FORCER
 * L'ISSUE » en impose une autre : la calculée est barrée et la partie repart de cette issue.
 */
import { useSceneTargetHeight } from '../../../hooks/useSceneBinderLayout'
import { redesignHairline, redesignSurface, redesignText, redesignAccent, redesignPalette } from '../../../theme/redesignTokens'
import { OUTCOME_LONG_LABELS, type PlayResolution as PlayResolutionModel } from '../../../utils/playthroughReplay'
import { SCRIPT_OUTCOME_LABELS, type ScriptOutcome } from '../../../utils/scriptPath'
import { monoText } from '../script/scriptModel'
import { OUTCOME_COLORS, resolutionScoreLabel, resolutionTestLabel } from './playModel'

export function PlayResolution({
  resolution,
  onForce,
}: {
  resolution: PlayResolutionModel
  onForce: (outcome: ScriptOutcome) => void
}) {
  const height = useSceneTargetHeight(24)
  const score = resolutionScoreLabel(resolution)
  const { calculated, outcome, forced } = resolution
  return (
    <div
      role="group"
      aria-label="Résolution du test"
      data-play-resolution
      style={{
        marginTop: 14,
        padding: '9px 0',
        borderTop: `1px solid ${redesignHairline.standard}`,
        borderBottom: `1px solid ${redesignHairline.standard}`,
        display: 'flex',
        flexDirection: 'column',
        gap: 9,
      }}
    >
      <span
        data-testid="play-resolution-line"
        style={{
          ...monoText(10.5, '0.06em'),
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 9,
          color: redesignText.body,
        }}
      >
        <span>
          {resolutionTestLabel(resolution)}
          {score ? ` — ${score}` : ''}
          {' · '}
          <span
            style={{
              color: forced ? redesignText.muted : OUTCOME_COLORS[calculated],
              textDecoration: forced ? 'line-through' : 'none',
            }}
          >
            {OUTCOME_LONG_LABELS[calculated]}
          </span>
        </span>
        {forced && (
          <span style={{ color: redesignAccent.text }}>{`› ${OUTCOME_LONG_LABELS[outcome]}, ISSUE FORCÉE`}</span>
        )}
      </span>
      <span style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 5 }}>
        <span style={{ ...monoText(10, '0.1em'), marginRight: 9, color: redesignText.label }}>FORCER L'ISSUE</span>
        {SCRIPT_OUTCOME_LABELS.map((label, rank) => {
          const on = outcome === rank
          const color = OUTCOME_COLORS[rank]
          return (
            <button
              key={label}
              type="button"
              aria-pressed={on}
              aria-label={`Forcer l'issue ${label}${rank === calculated ? ' (calculée)' : ''}`}
              onClick={() => onForce(rank as ScriptOutcome)}
              style={{
                ...monoText(10, '0.06em'),
                height,
                padding: '0 9px',
                borderRadius: 99,
                border: `1px solid ${on ? color : redesignPalette.border}`,
                background: on ? redesignSurface.nodeHeader : 'transparent',
                color: on ? redesignText.strong : color,
                whiteSpace: 'nowrap',
                cursor: 'pointer',
              }}
            >
              {rank === calculated ? `• ${label}` : label}
            </button>
          )
        })}
        <span style={{ flex: 1 }} />
        <span style={{ ...monoText(10, '0.06em'), color: redesignText.label }}>• ISSUE CALCULÉE</span>
      </span>
    </div>
  )
}
