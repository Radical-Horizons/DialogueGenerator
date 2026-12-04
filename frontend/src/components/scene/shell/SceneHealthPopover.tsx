/**
 * PROBLÈMES de la barre d'état et popover « Santé de la scène » (board `Problemes`) :
 * erreurs puis avertissements calculés en continu, une ligne par problème avec « aller à ».
 * Relecture et vérification de l'export viennent avec la story 20.14.
 */
import { useMemo } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { redesignFont, redesignHairline, redesignText } from '../../../theme/redesignTokens'
import { summarizeSceneHealth, type SceneHealthProblem } from './sceneHealth'
import { StatusBarPopover, StatusPopoverHeader } from './StatusBarPopover'
import { popoverLinkStyle, statusColors } from './statusBarStyles'

export const SCENE_HEALTH_POPOVER_ID = 'scene-health-popover'

interface Props {
  open: boolean
  onToggle: () => void
  onClose: () => void
  /** Barre d'état réduite (< 768 px) : popover tenu dans la fenêtre. */
  compact?: boolean
}

function ProblemGroup({
  label,
  color,
  problems,
  onGoTo,
}: {
  label: string
  color: string
  problems: SceneHealthProblem[]
  onGoTo: (nodeId: string) => void
}) {
  return (
    <div style={{ borderTop: `1px solid ${redesignHairline.standard}`, padding: '9px 0 5px' }}>
      <span
        style={{
          display: 'block',
          padding: '0 14px 5px 20px',
          fontFamily: redesignFont.mono,
          fontSize: '10px',
          letterSpacing: '0.12em',
          color,
        }}
      >
        {label}
      </span>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {problems.map((p, i) => (
          <li
            key={`${p.nodeId ?? 'scene'}-${i}`}
            data-testid="scene-health-problem"
            style={{
              display: 'grid',
              gridTemplateColumns: '6px minmax(0, 1fr) auto',
              columnGap: 9,
              alignItems: 'baseline',
              padding: '7px 14px 7px 20px',
            }}
          >
            <span
              aria-hidden="true"
              style={{ width: 6, height: 6, borderRadius: 99, background: color, transform: 'translateY(-2px)' }}
            />
            <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
              <span style={{ fontSize: '13px', lineHeight: 1.35, color: redesignText.strong }}>{p.message}</span>
              <span style={{ display: 'flex', alignItems: 'baseline', gap: 7, minWidth: 0 }}>
                <span
                  style={{
                    fontSize: '12px',
                    color: redesignText.secondary,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    minWidth: 0,
                  }}
                >
                  {p.where}
                </span>
                {p.speaker && (
                  <span
                    style={{
                      fontFamily: redesignFont.mono,
                      fontSize: '10px',
                      letterSpacing: '0.04em',
                      color: redesignText.muted,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {p.speaker}
                  </span>
                )}
              </span>
            </span>
            {p.canGoTo && p.nodeId ? (
              <button
                type="button"
                aria-label={`aller à « ${p.where} »`}
                style={popoverLinkStyle}
                onClick={() => onGoTo(p.nodeId as string)}
              >
                aller à
              </button>
            ) : (
              <span />
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function SceneHealthPopover({ open, onToggle, onClose, compact = false }: Props) {
  const nodes = useGraphStore((s) => s.nodes)
  const edges = useGraphStore((s) => s.edges)
  const validationErrors = useGraphStore((s) => s.validationErrors)
  const intentionalCycles = useGraphStore((s) => s.intentionalCycles)
  const health = useMemo(
    () => summarizeSceneHealth(nodes, edges, validationErrors, intentionalCycles),
    [nodes, edges, validationErrors, intentionalCycles],
  )
  const color = statusColors[health.tone]

  const goTo = (nodeId: string) => {
    useGraphStore.getState().jumpToNode(nodeId)
    useGraphViewStore.getState().requestRevealGraph()
    onClose()
  }

  return (
    <StatusBarPopover
      compact={compact}
      id={SCENE_HEALTH_POPOVER_ID}
      label="Santé de la scène"
      open={open}
      onToggle={onToggle}
      onClose={onClose}
      width={394}
      buttonTestId="scene-health-button"
      buttonColor={health.tone === 'error' ? statusColors.error : undefined}
      buttonContent={
        <>
          <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: 99, background: color }} />
          {health.label}
          <span aria-hidden="true" style={{ color: redesignText.muted }}>
            {open ? '▾' : '▴'}
          </span>
        </>
      }
    >
      <div style={{ padding: '14px 14px 9px 20px' }}>
        <StatusPopoverHeader title="SANTÉ DE LA SCÈNE" onClose={onClose} />
      </div>
      <div style={{ maxHeight: 'min(60vh, 520px)', overflowY: 'auto' }}>
        {health.errors.length === 0 && health.warnings.length === 0 ? (
          <p
            style={{
              margin: 0,
              padding: '9px 14px 14px 20px',
              borderTop: `1px solid ${redesignHairline.standard}`,
              fontSize: '13px',
              color: redesignText.secondary,
            }}
          >
            Aucune erreur ni avertissement.
          </p>
        ) : (
          <>
            {health.errors.length > 0 && (
              <ProblemGroup
                label={`ERREURS · ${health.errors.length.toLocaleString('fr-FR')}`}
                color={statusColors.error}
                problems={health.errors}
                onGoTo={goTo}
              />
            )}
            {health.warnings.length > 0 && (
              <ProblemGroup
                label={`AVERTISSEMENTS · ${health.warnings.length.toLocaleString('fr-FR')} — CALCULÉS EN CONTINU`}
                color={statusColors.pending}
                problems={health.warnings}
                onGoTo={goTo}
              />
            )}
          </>
        )}
      </div>
    </StatusBarPopover>
  )
}
