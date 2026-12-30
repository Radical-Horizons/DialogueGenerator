import { useGraphViewStore, type SceneCheckKind } from '../../../../store/graphViewStore'
import { useSceneDiagnosticsStore } from '../../../../store/sceneDiagnosticsStore'
import { redesignHairline, redesignText } from '../../../../theme/redesignTokens'
import { exportIssueWhere, revealExportIssue } from '../../../../store/utils/exportIssuePlace'
import type { SceneView } from '../../../../utils/sceneRoute'
import { SchemaValidationIssueList } from '../../../graph/SchemaValidationIssueList'
import { RetryNotice } from '../../../shared/RetryNotice'
import { exportCheckLine } from '../sceneHealth'
import { popoverLinkStyle, statusColors } from '../statusBarStyles'
import { checkUnityExport } from './checkUnityExport'
import { footButton, healthMono } from './healthStyles'
import { ReviewError, ReviewRun } from './ReviewRun'
import { useHeldFailure } from '../../../../hooks/useHeldFailure'
import { useSampleSceneReason } from '../../../../hooks/useSceneReadOnly'
import { InactiveAction } from '../../../shared/InactiveAction'

const MAX_EXPORT_ERRORS = 5

const OTHER_CHECKS: { kind: SceneCheckKind | 'flags'; label: string }[] = [
  { kind: 'cycles', label: 'Cycles' },
  { kind: 'flags', label: 'Flags' },
  { kind: 'lore', label: 'Lore' },
  { kind: 'context', label: 'Fiches non utilisées' },
  { kind: 'quality', label: 'Note de qualité' },
]

/** Pied du popover : les vérifications qui se demandent (relecture, export Unity, et les autres). */
export function HealthFooter({
  view,
  canReview,
  onClose,
  onOpenFlags,
}: {
  view: SceneView | undefined
  canReview: boolean
  onClose: () => void
  onOpenFlags: () => void
}) {
  const exportCheck = useSceneDiagnosticsStore((s) => s.exportCheck)
  const exportFailure = useHeldFailure(
    exportCheck.status === 'failed' ? exportCheck.message : null,
    exportCheck.status === 'running',
  )

  const sampleReason = useSampleSceneReason()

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
        <InactiveAction reason={sampleReason}>
          <button
            type="button"
            data-testid="scene-health-export-check"
            style={footButton}
            disabled={exportCheck.status === 'running'}
            onClick={() => void checkUnityExport()}
          >
            Vérifier l'export Unity
          </button>
        </InactiveAction>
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
      {exportCheck.status === 'invalid' && (
        <SchemaValidationIssueList
          issues={exportCheck.issues}
          variant="error"
          max={MAX_EXPORT_ERRORS}
          whereOf={exportIssueWhere}
          onReveal={(issue) => {
            revealExportIssue(issue, view)
            onClose()
          }}
          testIdPrefix="scene-health-export-error"
        />
      )}
      {exportFailure && (
        <RetryNotice
          testId="scene-health-export-failed"
          message={exportFailure}
          onRetry={() => void checkUnityExport()}
          busy={exportCheck.status === 'running'}
        />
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
