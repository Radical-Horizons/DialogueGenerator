/**
 * PROBLÈMES de la barre d'état et popover « Santé de la scène » (board `Problemes`, story 20.14) :
 * diagnostics continus du front (`sceneDiagnosticsStore`), une ligne par erreur avec « aller à »
 * et sa correction (« écrire » ouvre le champ, « délier » vide la cible), une ligne par sorte
 * d'avertissement avec « suivante » qui les parcourt. Pied : « Vérifier l'export Unity »
 * (verdict du schéma sur le fichier livré, seul à bloquer l'export) et les autres vérifications.
 *
 * Lot B : « Relire la scène · ≈ x € » lance une passe de relecture (un appel LLM, estimation du
 * serveur en euros) ; ses notes forment le groupe RELECTURE, daté, jamais compté dans le résumé ni
 * dans la barre d'état. Lecture seule, téléphone : ni bouton ni correctif ; invité : rien.
 *
 * Groupes et pied : `health/`. Fermé, seuls le libellé et le ton du bouton suivent la scène : le
 * contenu n'existe qu'ouvert.
 */
import { useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useSceneReadOnly } from '../../../hooks/useSceneReadOnly'
import { useSceneDiagnosticsStore } from '../../../store/sceneDiagnosticsStore'
import { redesignText } from '../../../theme/redesignTokens'
import { sceneHealthStatus } from '../../../utils/sceneDiagnostics'
import type { SceneView } from '../../../utils/sceneRoute'
import { DrawerErrorBoundary } from '../../shared/AppErrorBoundary'
import { HealthErrors } from './health/HealthErrors'
import { HealthFooter } from './health/HealthFooter'
import { HealthReview } from './health/HealthReview'
import { HealthWarnings, type WarningCursor } from './health/HealthWarnings'
import { SCENE_HEALTH_EMPTY_TEXT, sceneHealthSummary } from './sceneHealth'
import { SceneFlagsWindow } from './sceneParts'
import { ShrinkableLabel, StatusBarPopover, StatusPopoverHeader } from './StatusBarPopover'
import { statusColors } from './statusBarStyles'

export const SCENE_HEALTH_POPOVER_ID = 'scene-health-popover'

interface Props {
  open: boolean
  onToggle: () => void
  onClose: () => void
  /** Barre d'état réduite (< 768 px) : popover tenu dans la fenêtre. */
  compact?: boolean
  /** Vue affichée : en Script, « aller à » fait défiler le Script au lieu d'ouvrir le graphe. */
  view?: SceneView
}

interface ContentProps extends Pick<Props, 'onClose' | 'view'> {
  compact: boolean
  cursor: WarningCursor
  setCursor: Dispatch<SetStateAction<WarningCursor>>
  onOpenFlags: () => void
}

function SceneHealthContent({ onClose, compact, view, cursor, setCursor, onOpenFlags }: ContentProps) {
  const summary = useSceneDiagnosticsStore(useShallow((s) => sceneHealthSummary(s.diagnostics)))
  const canReview = !useSceneReadOnly() && !compact

  return (
    <>
      <div style={{ padding: '14px 14px 9px 20px', display: 'flex', flexDirection: 'column', gap: 9 }}>
        <StatusPopoverHeader title="SANTÉ DE LA SCÈNE" onClose={onClose} />
        <span data-testid="scene-health-summary" style={{ fontSize: '13px', lineHeight: 1.45, color: redesignText.body }}>
          {summary ? `${summary.errors}${summary.warnings ? ` ${summary.warnings}` : ''}` : SCENE_HEALTH_EMPTY_TEXT}
        </span>
      </div>
      <div style={{ maxHeight: 'min(50vh, 420px)', overflowY: 'auto' }}>
        <HealthErrors view={view} compact={compact} onClose={onClose} />
        <HealthWarnings view={view} cursor={cursor} setCursor={setCursor} />
        <HealthReview view={view} canFix={canReview} onClose={onClose} />
      </div>
      <HealthFooter view={view} canReview={canReview} onClose={onClose} onOpenFlags={onOpenFlags} />
    </>
  )
}

export function SceneHealthPopover({ open, onToggle, onClose, compact = false, view }: Props) {
  const health = useSceneDiagnosticsStore(useShallow((s) => sceneHealthStatus(s.diagnostics)))
  const [cursor, setCursor] = useState<WarningCursor>({ emptyChoices: 0, unreached: 0 })
  const [flagsOpen, setFlagsOpen] = useState(false)
  const flagsTrigger = useRef<HTMLElement | null>(null)
  const readOnly = useSceneReadOnly()

  const openFlags = () => {
    flagsTrigger.current = document.querySelector<HTMLElement>('[data-testid="scene-health-button"]')
    setFlagsOpen(true)
  }
  const closeFlags = () => setFlagsOpen(false)

  return (
    <>
      <StatusBarPopover
        compact={compact}
        id={SCENE_HEALTH_POPOVER_ID}
        label="Santé de la scène"
        open={open}
        onToggle={onToggle}
        onClose={onClose}
        width={394}
        buttonTestId="scene-health-button"
        shrinkable
        buttonColor={health.tone === 'error' ? statusColors.error : undefined}
        buttonContent={
          <>
            <span
              aria-hidden="true"
              style={{ flex: 'none', width: 6, height: 6, borderRadius: 99, background: statusColors[health.tone] }}
            />
            <ShrinkableLabel>{health.label}</ShrinkableLabel>
            <span aria-hidden="true" style={{ color: redesignText.muted }}>
              {open ? '▾' : '▴'}
            </span>
          </>
        }
      >
        <SceneHealthContent
          onClose={onClose}
          compact={compact}
          view={view}
          cursor={cursor}
          setCursor={setCursor}
          onOpenFlags={openFlags}
        />
      </StatusBarPopover>
      {flagsOpen && (
        <DrawerErrorBoundary onClose={closeFlags}>
          <SceneFlagsWindow readOnly={readOnly} trigger={flagsTrigger} onClose={closeFlags} />
        </DrawerErrorBoundary>
      )}
    </>
  )
}
