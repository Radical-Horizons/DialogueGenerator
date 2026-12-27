import { useGraphViewStore, type SceneCheckKind } from '../../../../store/graphViewStore'
import { useSceneDiagnosticsStore } from '../../../../store/sceneDiagnosticsStore'
import { redesignHairline, redesignText } from '../../../../theme/redesignTokens'
import { exportCheckLine } from '../sceneHealth'
import { popoverLinkStyle, statusColors } from '../statusBarStyles'
import { checkUnityExport } from './checkUnityExport'
import { footButton, healthMono } from './healthStyles'
import { ReviewError, ReviewRun } from './ReviewRun'

const MAX_EXPORT_ERRORS = 5

const OTHER_CHECKS: { kind: SceneCheckKind | 'flags'; label: string }[] = [
  { kind: 'cycles', label: 'Cycles' },
  { kind: 'flags', label: 'Flags' },
  { kind: 'lore', label: 'Lore' },
  { kind: 'context', label: 'Contexte tronqué' },
  { kind: 'quality', label: 'Note de qualité' },
]

/** Pied du popover : les vérifications qui se demandent (relecture, export Unity, et les autres). */
export function HealthFooter({
  canReview,
  onClose,
  onOpenFlags,
}: {
  canReview: boolean
  onClose: () => void
  onOpenFlags: () => void
}) {
  const exportCheck = useSceneDiagnosticsStore((s) => s.exportCheck)

  const openCheck = (kind: SceneCheckKind | 'flags') => {
    onClose()
    if (kind === 'flags') onOpenFlags()
    else useGraphViewStore.getState().requestSceneCheck(kind)
  }

  return (
    <div
      style={{
        borderTop: `1px solid ${redesignHairline.standard}`,
        padding: '14px 14px 14px 20px',
        display: 'flex',
        flexDirection: 'column',
        gap: 9,
      }}
    >
      <div style={{ display: 'flex', gap: 9, flexWrap: 'wrap' }}>
        {canReview && <ReviewRun />}
        <button
          type="button"
          data-testid="scene-health-export-check"
          style={footButton}
          disabled={exportCheck.status === 'running'}
          onClick={() => void checkUnityExport()}
        >
          Vérifier l'export Unity
        </button>
      </div>
      {canReview && <ReviewError />}
      <span
        data-testid="scene-health-export-state"
        role="status"
        style={{
          ...healthMono,
          lineHeight: 1.5,
          color: exportCheck.status === 'invalid' ? statusColors.error : redesignText.muted,
        }}
      >
        {exportCheckLine(exportCheck)}
      </span>
      {exportCheck.status === 'invalid' && exportCheck.errors.length > 0 && (
        <ul
          data-testid="scene-health-export-errors"
          style={{ margin: 0, paddingLeft: 14, fontSize: '12px', lineHeight: 1.45, color: redesignText.body }}
        >
          {exportCheck.errors.slice(0, MAX_EXPORT_ERRORS).map((message, i) => (
            <li key={i}>{message}</li>
          ))}
          {exportCheck.errors.length > MAX_EXPORT_ERRORS && (
            <li>{`… et ${exportCheck.errors.length - MAX_EXPORT_ERRORS} autres`}</li>
          )}
        </ul>
      )}
      {exportCheck.status === 'failed' && (
        <span data-testid="scene-health-export-failed" style={{ fontSize: '12px', color: redesignText.secondary }}>
          {exportCheck.message}
        </span>
      )}
      <span style={{ ...healthMono, lineHeight: 1.7, color: redesignText.muted }}>
        AUTRES VÉRIFICATIONS :{' '}
        {OTHER_CHECKS.map((check, i) => (
          <span key={check.kind}>
            {i > 0 && ' · '}
            <button
              type="button"
              data-testid={`scene-health-check-${check.kind}`}
              style={{ ...popoverLinkStyle, fontSize: '12px' }}
              onClick={() => openCheck(check.kind)}
            >
              {check.label}
            </button>
          </span>
        ))}
      </span>
    </div>
  )
}
