import { createPortal } from 'react-dom'
import type { UseGraphToolbarReturn } from '../../hooks/useGraphToolbar'
import { ContextRulesEditor } from '../context/ContextRulesEditor'
import { SceneDrawerModal } from '../scene/shell/SceneDrawerModal'
import { GraphExportFormatDialog } from './GraphExportFormatDialog'
import { GraphFiltersPanel } from './GraphFiltersPanel'
import { JumpToNodeModal } from './JumpToNodeModal'

/** Fenêtres ponctuelles d'« Actions ▾ » : elles restent ouvertes pendant un chargement du graphe. */
export function GraphActionWindows({ toolbar }: { toolbar: UseGraphToolbarReturn }) {
  return (
    <>
      {/* Dans `body` : le volet du graphe est masqué hors de la vue Graphe d'une scène. */}
      {toolbar.showContextRulesModal &&
        createPortal(
          <SceneDrawerModal
            title="RÈGLES DE CONTEXTE"
            onClose={() => toolbar.setShowContextRulesModal(false)}
            testId="context-rules-modal"
          >
            <ContextRulesEditor />
          </SceneDrawerModal>,
          document.body,
        )}
      {toolbar.showExportFormatDialog && (
        <GraphExportFormatDialog
          onExportPNG={toolbar.handleExportPNG}
          onExportSVG={toolbar.handleExportSVG}
          onClose={() => toolbar.setShowExportFormatDialog(false)}
        />
      )}
      <JumpToNodeModal
        isOpen={toolbar.showJumpToNodeModal}
        onClose={() => toolbar.setShowJumpToNodeModal(false)}
      />
      <GraphFiltersPanel
        isOpen={toolbar.showFiltersPanel}
        onClose={() => {
          toolbar.setShowFiltersPanel(false)
          requestAnimationFrame(() => toolbar.actionsDropdownBtnRef.current?.focus())
        }}
      />
    </>
  )
}
