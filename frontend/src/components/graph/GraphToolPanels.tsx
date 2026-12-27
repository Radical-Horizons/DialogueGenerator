import { useShallow } from 'zustand/react/shallow'
import type { UseGraphToolbarReturn } from '../../hooks/useGraphToolbar'
import { useGraphStore } from '../../store/graphStore'
import { exportIssueWhere, revealExportIssue } from '../../store/utils/exportIssuePlace'
import type { SceneView } from '../../utils/sceneRoute'
import { DialogueCostModal } from './DialogueCostModal'
import { FlowSimulationPanel } from './FlowSimulationPanel'
import { GraphAiSlopPanel } from './GraphAiSlopPanel'
import { GraphContextDroppingPanel } from './GraphContextDroppingPanel'
import { GraphQualityLlmPanel } from './GraphQualityLlmPanel'
import { GraphValidationPanel } from './GraphValidationPanel'
import { SchemaValidationPanel } from './SchemaValidationPanel'
import { GameSystemsIntegrationPanel } from './systems/GameSystemsIntegrationPanel'

/** Panneaux d'analyse flottant sur le canvas, ouverts depuis la barre du graphe ou la fenêtre Santé. */
export function GraphToolPanels({
  toolbar,
  activeDialogueFilename,
  view,
}: {
  toolbar: UseGraphToolbarReturn
  activeDialogueFilename: string | null
  /** Vue où l'auteur se trouve : les panneaux flottent au-dessus de toutes. */
  view: SceneView | undefined
}) {
  const { validationErrors, loreExplicitSummary, documentId } = useGraphStore(
    useShallow((s) => ({
      validationErrors: s.validationErrors,
      loreExplicitSummary: s.loreExplicitValidationSummary,
      documentId: s.documentId,
    })),
  )
  // Une vérification du lore sans contradiction n'ajoute aucune erreur : son résumé suffit à montrer le panneau.
  const hasValidationResult = validationErrors.length > 0 || Boolean(loreExplicitSummary)

  return (
    <>
      {toolbar.showGameSystemsIntegrationPanel && (
        <GameSystemsIntegrationPanel onClose={() => toolbar.setShowGameSystemsIntegrationPanel(false)} />
      )}
      {toolbar.showValidationPanel && hasValidationResult && (
        <GraphValidationPanel
          validationErrors={validationErrors}
          loreExplicitSummary={loreExplicitSummary}
          loreDialogueScopeKey={activeDialogueFilename ?? documentId ?? 'untitled'}
          onClose={() => toolbar.setShowValidationPanel(false)}
        />
      )}
      {toolbar.showQualityLlmPanel && (
        <GraphQualityLlmPanel onClose={() => toolbar.setShowQualityLlmPanel(false)} />
      )}
      {toolbar.showAiSlopPanel && <GraphAiSlopPanel onClose={() => toolbar.setShowAiSlopPanel(false)} />}
      {toolbar.showContextDroppingPanel && (
        <GraphContextDroppingPanel onClose={() => toolbar.setShowContextDroppingPanel(false)} />
      )}
      {toolbar.showFlowSimulationPanel && (
        <FlowSimulationPanel onClose={() => toolbar.setShowFlowSimulationPanel(false)} />
      )}
      <SchemaValidationPanel
        {...toolbar.schemaValidation}
        onClose={toolbar.handleToggleSchemaValidation}
        onReveal={(issue) => revealExportIssue(issue, view)}
        whereOf={exportIssueWhere}
      />
      {toolbar.showCostBreakdown && activeDialogueFilename && (
        <DialogueCostModal
          filename={activeDialogueFilename}
          onClose={() => toolbar.setShowCostBreakdown(false)}
        />
      )}
    </>
  )
}
