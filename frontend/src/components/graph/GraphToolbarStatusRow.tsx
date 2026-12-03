/**
 * Badge santé graphe, indicateur sauvegarde et menu batch (Story 17.9).
 */
import type { ReactNode } from 'react'
import type { Edge, Node } from 'reactflow'
import { theme } from '../../theme'
import { redesignAccent, redesignFont, redesignText } from '../../theme/redesignTokens'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { useJournalAvailability } from '../../utils/graphJournal'
import { deriveGraphSaveStatus } from '../../utils/graphSaveStatus'
import { useUiLayoutStore } from '../../store/uiLayoutStore'
import { BatchOperationsMenu } from './BatchOperationsMenu'
import {
  formatGraphWarningBadgeLabel,
  summarizeGraphValidationWarnings,
} from '../../utils/graphValidationSummary'
import type { ValidationErrorDetail } from '../../types/graph'
import type { GraphToolbarChromeTokens } from './graphToolbarTypes'

export interface GraphToolbarStatusRowProps {
  isNarrowToolbar: boolean
  chrome: GraphToolbarChromeTokens
  /** Sous-ensemble à rendre en mode confort (défaut : tout). Ignoré en narrow row. */
  segments?: Array<'batch' | 'health' | 'save'>
  /** Contenu outils (layout, raccourcis…) — rendu dans row-status en narrow uniquement. */
  toolsGroup?: ReactNode
  selectedNodeIds: string[]
  canEditGraph: boolean
  onBatchDeleteClick: () => void
  onBatchTagApply: (tag: string) => void
  onBatchValidateClick: () => void
  onBatchGenerateClick?: () => void
  isBatchGenerating?: boolean
  nodes: Node[]
  edges: Edge[]
  graphValidationErrors: ValidationErrorDetail[]
  intentionalCycles: string[]
  showValidationPanel: boolean
  setShowValidationPanel: React.Dispatch<React.SetStateAction<boolean>>
  activeDialogueFilename: string | null
  lastSaveError: string | null
  isGraphSaving: boolean
  hasUnsavedChanges: boolean
  /** Timestamp ms — `GraphState.lastSavedAt`. */
  lastSavedAt: number | null
  syncStatus: 'synced' | 'offline' | 'error'
}

function GraphHealthBadge({
  isNarrowToolbar,
  nodes,
  edges,
  graphValidationErrors,
  intentionalCycles,
  showValidationPanel,
  setShowValidationPanel,
}: Pick<
  GraphToolbarStatusRowProps,
  | 'isNarrowToolbar'
  | 'nodes'
  | 'edges'
  | 'graphValidationErrors'
  | 'intentionalCycles'
  | 'showValidationPanel'
  | 'setShowValidationPanel'
>) {
  const graphErrs = graphValidationErrors ?? []
  const errors = graphErrs.filter((e) => e.severity === 'error')
  const warningSummary = summarizeGraphValidationWarnings(
    nodes,
    edges,
    graphErrs,
    intentionalCycles
  )
  const warnings = warningSummary.visibleWarnings
  const hasErrors = errors.length > 0
  const hasWarnings = warnings.length > 0 && !hasErrors
  const isValid = !hasErrors && !hasWarnings
  const canToggle = hasErrors || hasWarnings
  const warningLabel = formatGraphWarningBadgeLabel(warningSummary)
  const title = isValid
    ? 'Graphe valide (validation automatique à chaque sauvegarde)'
    : canToggle
      ? showValidationPanel
        ? 'Cliquer pour masquer les détails'
        : 'Cliquer pour afficher les détails'
      : hasErrors
        ? `${errors.length} erreur(s) détectée(s)`
        : warningSummary.disconnectedBranchCount > 0
          ? `${warnings.length} avertissement(s), dont ${warningSummary.disconnectedBranchCount} branche(s) déconnectée(s)`
          : `${warnings.length} avertissement(s) détecté(s)`
  const label = isValid
    ? isNarrowToolbar
      ? 'Valide'
      : 'Graphe valide'
    : hasErrors
      ? `${errors.length} erreur${errors.length > 1 ? 's' : ''}`
      : warningLabel

  // Refonte UI : point + libellé mono, plus de pastille à fond coloré.
  const dotColor = isValid
    ? theme.state.accepted.border
    : hasErrors
      ? theme.state.error.color
      : theme.state.pending.border

  // Cliquable ⇒ vrai bouton : le point + libellé mono ne doit pas coûter l'accès clavier.
  const Tag = (canToggle ? 'button' : 'span') as 'button' | 'span'

  return (
    <Tag
      {...(canToggle ? { type: 'button' as const } : {})}
      data-testid="graph-health-badge"
      title={title}
      onClick={
        canToggle
          ? () => {
              // Écran 2e : le badge santé ouvre l'onglet SANTÉ de l'inspecteur.
              // Le booléen historique reste piloté pour la variante narrow (overlay).
              useUiLayoutStore.getState().toggleInspectorTab('health')
              setShowValidationPanel((v) => !v)
            }
          : undefined
      }
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        border: 'none',
        background: 'none',
        padding: 0,
        margin: 0,
        cursor: canToggle ? 'pointer' : 'default',
        fontFamily: redesignFont.mono,
        fontSize: '10.5px',
        letterSpacing: '0.05em',
        textTransform: 'uppercase',
        color: theme.text.secondary,
        whiteSpace: 'nowrap',
      }}
    >
      <span
        aria-hidden
        style={{
          width: 6,
          height: 6,
          borderRadius: '50%',
          backgroundColor: dotColor,
          flexShrink: 0,
        }}
      />
      {label}
    </Tag>
  )
}

const SAVE_PULSE_ANIMATION = 'graph-save-status-pulse'

/**
 * État d'enregistrement en mono (board `Gestes` 01) — même rendu en barre large et étroite.
 * L'état se lit dans le libellé, jamais par la seule couleur de la pastille.
 */
export function GraphSaveStatusIndicator({
  activeDialogueFilename,
  lastSaveError,
  isGraphSaving,
  hasUnsavedChanges,
  lastSavedAt,
  syncStatus,
}: Pick<
  GraphToolbarStatusRowProps,
  | 'activeDialogueFilename'
  | 'lastSaveError'
  | 'isGraphSaving'
  | 'hasUnsavedChanges'
  | 'lastSavedAt'
  | 'syncStatus'
>) {
  const online = useOnlineStatus()
  const journalAvailable = useJournalAvailability((s) => s.available)
  if (!activeDialogueFilename) return null

  const status = deriveGraphSaveStatus({
    syncStatus,
    isSaving: isGraphSaving,
    hasUnsavedChanges,
    lastSavedAt,
    lastSaveError,
    online,
    journalAvailable,
  })
  const textColor =
    status.kind === 'error'
      ? theme.state.error.color
      : status.kind === 'offline'
        ? theme.state.pending.border
        : redesignText.body
  const dotColor =
    status.kind === 'saving'
      ? redesignAccent.base
      : status.kind === 'saved'
        ? theme.state.accepted.border
        : textColor

  return (
    <span
      data-testid="graph-save-status-mono"
      data-save-status={status.kind}
      title={status.detail}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 7,
        fontFamily: redesignFont.mono,
        fontSize: '10.5px',
        letterSpacing: '0.05em',
        color: textColor,
        whiteSpace: 'nowrap',
        flexShrink: 0,
      }}
    >
      <span
        aria-hidden
        data-testid="graph-save-status-dot"
        className={status.kind === 'saving' ? SAVE_PULSE_ANIMATION : undefined}
        style={{
          width: 6,
          height: 6,
          borderRadius: 99,
          backgroundColor: dotColor,
          flexShrink: 0,
        }}
      />
      {status.label}
      {status.kind === 'saving' && (
        <style>{`@keyframes ${SAVE_PULSE_ANIMATION} { 0%, 100% { opacity: 1 } 50% { opacity: 0.25 } } .${SAVE_PULSE_ANIMATION} { animation: ${SAVE_PULSE_ANIMATION} 1.2s ease-out infinite } @media (prefers-reduced-motion: reduce) { .${SAVE_PULSE_ANIMATION} { animation: none } }`}</style>
      )}
    </span>
  )
}

/** Batch + badge santé + save — inline confort ou rangée narrow. */
export function GraphToolbarStatusRow({
  isNarrowToolbar,
  chrome,
  segments = ['batch', 'health', 'save'],
  toolsGroup,
  selectedNodeIds,
  canEditGraph,
  onBatchDeleteClick,
  onBatchTagApply,
  onBatchValidateClick,
  onBatchGenerateClick,
  isBatchGenerating,
  nodes,
  edges,
  graphValidationErrors,
  intentionalCycles,
  showValidationPanel,
  setShowValidationPanel,
  activeDialogueFilename,
  lastSaveError,
  isGraphSaving,
  hasUnsavedChanges,
  lastSavedAt,
  syncStatus,
}: GraphToolbarStatusRowProps) {
  const batchMenu = (
    <BatchOperationsMenu
      selectedNodeIds={selectedNodeIds}
      canEditGraph={canEditGraph}
      onBatchDeleteClick={onBatchDeleteClick}
      onBatchTagApply={onBatchTagApply}
      onBatchValidateClick={onBatchValidateClick}
      onBatchGenerateClick={onBatchGenerateClick}
      isBatchGenerating={isBatchGenerating}
    />
  )

  const healthBadge = (
    <GraphHealthBadge
      isNarrowToolbar={isNarrowToolbar}
      nodes={nodes}
      edges={edges}
      graphValidationErrors={graphValidationErrors}
      intentionalCycles={intentionalCycles}
      showValidationPanel={showValidationPanel}
      setShowValidationPanel={setShowValidationPanel}
    />
  )

  const saveIndicator = (
    <GraphSaveStatusIndicator
      activeDialogueFilename={activeDialogueFilename}
      lastSaveError={lastSaveError}
      isGraphSaving={isGraphSaving}
      hasUnsavedChanges={hasUnsavedChanges}
      lastSavedAt={lastSavedAt}
      syncStatus={syncStatus}
    />
  )

  if (isNarrowToolbar) {
    return (
      <div
        data-testid="graph-toolbar-row-status"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: `${chrome.groupGapRem}rem`,
          flexWrap: 'wrap',
          minWidth: 0,
        }}
      >
        {batchMenu}
        <div style={{ display: 'flex', alignItems: 'center', gap: `${chrome.groupGapRem}rem` }}>
          {toolsGroup}
        </div>
        {healthBadge}
        {saveIndicator}
      </div>
    )
  }

  return (
    <>
      {segments.includes('batch') && batchMenu}
      {segments.includes('health') && healthBadge}
      {segments.includes('save') && saveIndicator}
    </>
  )
}

/** Bouton Retour standalone pour la rangée confort outils (legacy isStandalone). */
export function GraphToolbarStandaloneBackButton({ onBack }: { onBack: () => void }) {
  return (
    <button
      type="button"
      onClick={onBack}
      style={{
        padding: '0.45rem 0.8rem',
        border: `1px solid ${theme.border.primary}`,
        borderRadius: '6px',
        backgroundColor: theme.button.default.background,
        color: theme.button.default.color,
        cursor: 'pointer',
        fontSize: '0.85rem',
        whiteSpace: 'nowrap',
      }}
    >
      ← Retour
    </button>
  )
}
