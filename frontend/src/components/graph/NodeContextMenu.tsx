/**
 * Menu contextuel pour un nœud dans le graphe.
 */
import { useCallback } from 'react'
import { useReactFlow } from 'reactflow'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { removeNodesWithUndoToast } from '../../hooks/useNodeRemovalToast'
import { NO_PROMPT_REASON, useNodePromptAvailability } from '../../hooks/useNodePrompt'
import { theme } from '../../theme'
import { redesignShadow } from '../../theme/redesignTokens'
import { layer } from '../../theme/layers'
import { VERSIONS_LABELS } from '../scene/versions/versionsLabels'
import { COMPARISON_LABELS } from '../scene/compare/comparisonLabels'
import { InactiveAction } from '../shared/InactiveAction'
import { useReadOnlyReason } from '../../hooks/useSceneReadOnly'

const MENU_ITEM_SIZE = { padding: '8px 12px', fontSize: '0.9rem' } as const

interface NodeContextMenuProps {
  id: string
  top: number
  left: number
  onClose: () => void
  /**
   * Droit d'écriture : « Régénérer » d'une réplique, dont le texte courant devient l'option 1 et
   * une variante s'écrit (story 20.11 lot C).
   */
  onRegenerate?: (nodeId: string) => void
  /** « Versions » ouvre le tiroir Versions de la réplique (story 20.17). */
  onOpenVersions?: (nodeId: string) => void
  /** Scène : « Comparer avec… » demande la seconde réplique (story 12.2) ; lecteur compris. */
  onCompareWith?: (nodeId: string) => void
}

export function NodeContextMenu({
  id,
  top,
  left,
  onClose,
  onRegenerate,
  onOpenVersions,
  onCompareWith,
}: NodeContextMenuProps) {
  const { getNode } = useReactFlow()
  const readOnlyReason = useReadOnlyReason()

  const handleDuplicate = useCallback(() => {
    useGraphStore.getState().duplicateNode(id)
    onClose()
  }, [id, onClose])

  const handleEdit = useCallback(() => {
    useGraphViewStore.getState().requestNodeEdit(id)
    useGraphStore.getState().setSelectedNode(id)
    onClose()
  }, [id, onClose])

  // Sans question : un toast propose d'annuler (story 20.18 lot C).
  const handleDelete = useCallback(() => {
    removeNodesWithUndoToast([id])
    onClose()
  }, [id, onClose])

  const node = getNode(id)
  const isDialogueNode = node?.type === 'dialogueNode'
  const promptAvailable = useNodePromptAvailability(id) === 'available'

  const handleGenerate = useCallback(() => {
    // Emplacement à écrire sur la première cible ouverte de la réplique (story 20.11 lot D).
    useGraphStore.getState().setSelectedNode(id)
    useGraphViewStore.getState().requestWriteSlot(id)
    onClose()
  }, [id, onClose])

  return (
    <div
      role="menu"
      aria-label="Actions sur le nœud"
      style={{
        position: 'fixed',
        top,
        left,
        zIndex: layer.dialog,
        backgroundColor: theme.background.panel,
        border: `1px solid ${theme.border.primary}`,
        borderRadius: '4px',
        boxShadow: `0 4px 12px ${redesignShadow.a50}`,
        padding: '4px 0',
        minWidth: '160px',
      }}
      onClick={onClose}
    >
      <div
        style={{
          padding: '8px 12px',
          fontSize: '0.75rem',
          color: theme.text.tertiary,
          borderBottom: `1px solid ${theme.border.primary}`,
          marginBottom: '4px',
          fontWeight: 'bold',
        }}
      >
        Nœud: {id.substring(0, 15)}{id.length > 15 ? '...' : ''}
      </div>

      <InactiveAction reason={readOnlyReason}>
        <button
          type="button"
          role="menuitem"
          onClick={(e) => {
            e.stopPropagation()
            handleEdit()
          }}
          className="dg-menu-item"
          style={MENU_ITEM_SIZE}
        >
          <span>Éditer</span>
        </button>
      </InactiveAction>

      {isDialogueNode && (
        <>
          <InactiveAction reason={readOnlyReason}>
            <button
              type="button"
              role="menuitem"
              onClick={(e) => {
                e.stopPropagation()
                handleGenerate()
              }}
              className="dg-menu-item"
              style={MENU_ITEM_SIZE}
            >
              <span>Générer</span>
            </button>
          </InactiveAction>
          {onRegenerate && (
            <button
              type="button"
              role="menuitem"
              data-testid="node-context-regenerate"
              onClick={(e) => {
                e.stopPropagation()
                onRegenerate(id)
                onClose()
              }}
              className="dg-menu-item"
              style={MENU_ITEM_SIZE}
            >
              <span>Régénérer</span>
            </button>
          )}
          {onOpenVersions && (
            <button
              type="button"
              role="menuitem"
              data-testid="node-context-versions"
              onClick={(e) => {
                e.stopPropagation()
                onOpenVersions(id)
                onClose()
              }}
              className="dg-menu-item"
              style={MENU_ITEM_SIZE}
            >
              <span>{VERSIONS_LABELS.contextMenu}</span>
            </button>
          )}
          {onCompareWith && (
            <button
              type="button"
              role="menuitem"
              data-testid="node-context-compare"
              onClick={(e) => {
                e.stopPropagation()
                onCompareWith(id)
                onClose()
              }}
              className="dg-menu-item"
              style={MENU_ITEM_SIZE}
            >
              <span>{COMPARISON_LABELS.compareWith}</span>
            </button>
          )}
          <InactiveAction reason={promptAvailable ? null : NO_PROMPT_REASON}>
            <button
              type="button"
              role="menuitem"
              onClick={(e) => {
                e.stopPropagation()
                useGraphViewStore.getState().openPromptViewer(id)
                onClose()
              }}
              className="dg-menu-item"
              style={MENU_ITEM_SIZE}
            >
              <span>Voir le prompt</span>
            </button>
          </InactiveAction>
        </>
      )}

      <InactiveAction reason={readOnlyReason ?? (isDialogueNode ? null : 'Disponible uniquement pour les nœuds de dialogue')}>
        <button
          type="button"
          role="menuitem"
          onClick={(e) => {
            e.stopPropagation()
            handleDuplicate()
          }}
          className="dg-menu-item"
          style={MENU_ITEM_SIZE}
        >
          <span>Dupliquer</span>
        </button>
      </InactiveAction>

      <InactiveAction reason={readOnlyReason}>
        <button
          type="button"
          role="menuitem"
          onClick={(e) => {
            e.stopPropagation()
            handleDelete()
          }}
          className="dg-menu-item"
          data-tone="danger"
          style={MENU_ITEM_SIZE}
        >
          <span>Supprimer</span>
        </button>
      </InactiveAction>
    </div>
  )
}
