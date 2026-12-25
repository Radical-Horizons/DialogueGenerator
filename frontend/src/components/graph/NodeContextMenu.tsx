/**
 * Menu contextuel pour un nœud dans le graphe.
 */
import { useCallback } from 'react'
import { useReactFlow } from 'reactflow'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { removeNodesWithUndoToast } from '../../hooks/useNodeRemovalToast'
import { NO_PROMPT_REASON, useNodePromptAvailability } from '../../hooks/useNodePrompt'
import { getParentChoiceForTestNode } from '../../utils/testNodeSync'
import { theme } from '../../theme'
import { redesignShadow } from '../../theme/redesignTokens'
import { VERSIONS_LABELS } from '../scene/versions/versionsLabels'
import { COMPARISON_LABELS } from '../scene/compare/comparisonLabels'

interface NodeContextMenuProps {
  id: string
  top: number
  left: number
  right?: number
  bottom?: number
  onClose: () => void
  /** Génération depuis un TestNode : on envoie l’id du TestNode, le backend renvoie les connexions avec ce même id (source de vérité unique). */
  onGenerateFromTestNode?: (testNodeId: string) => void
  /**
   * Scène (cartes de texte), droit d'écriture : « Régénérer » d'une réplique, dont le texte courant
   * devient l'option 1 et une variante s'écrit (story 20.11 lot C).
   */
  onRegenerate?: (nodeId: string) => void
  /** Scène : « Versions » ouvre le tiroir Versions de la réplique (story 20.17). */
  onOpenVersions?: (nodeId: string) => void
  /** Scène : « Comparer avec… » demande la seconde réplique (story 12.2) ; invité et lecteur compris. */
  onCompareWith?: (nodeId: string) => void
}

export function NodeContextMenu({
  id,
  top,
  left,
  right,
  bottom,
  onClose,
  onGenerateFromTestNode,
  onRegenerate,
  onOpenVersions,
  onCompareWith,
}: NodeContextMenuProps) {
  const { duplicateNode, setSelectedNode, nodes } = useGraphStore()
  const { getNode } = useReactFlow()

  const handleDuplicate = useCallback(() => {
    duplicateNode(id)
    onClose()
  }, [id, duplicateNode, onClose])

  const handleEdit = useCallback(() => {
    useGraphViewStore.getState().requestNodeEdit(id)
    setSelectedNode(id)
    onClose()
  }, [id, setSelectedNode, onClose])

  // Sans question : un toast propose d'annuler (story 20.18 lot C).
  const handleDelete = useCallback(() => {
    removeNodesWithUndoToast([id])
    onClose()
  }, [id, onClose])

  const node = getNode(id)
  const isDialogueNode = node?.type === 'dialogueNode'
  const isTestNode = node?.type === 'testNode'
  const showGenerate = isDialogueNode || isTestNode
  const promptAvailability = useNodePromptAvailability(id)
  // Une barre de test (section Graphe) n'a pas de génération à elle : son prompt est toujours reconstruit.
  const promptAvailable = isTestNode || promptAvailability === 'available'

  const handleGenerate = useCallback(() => {
    if (node?.type === 'testNode') {
      if (onGenerateFromTestNode) {
        onGenerateFromTestNode(id)
      } else {
        // Barre de test : « 4 ISSUES » de la réponse testée.
        const parentInfo = getParentChoiceForTestNode(id, nodes)
        if (parentInfo) {
          setSelectedNode(parentInfo.dialogueNodeId)
          useGraphViewStore.getState().requestWriteSlot(parentInfo.dialogueNodeId, parentInfo.choiceIndex)
        }
      }
    } else {
      // Emplacement à écrire sur la première cible ouverte de la réplique (story 20.11 lot D).
      setSelectedNode(id)
      useGraphViewStore.getState().requestWriteSlot(id)
    }
    onClose()
  }, [id, node?.type, nodes, setSelectedNode, onClose, onGenerateFromTestNode])

  return (
    <div
      role="menu"
      aria-label="Actions sur le nœud"
      style={{
        position: 'fixed',
        top,
        left,
        ...(right !== undefined && { right }),
        ...(bottom !== undefined && { bottom }),
        zIndex: 10001,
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

      <button
        type="button"
        role="menuitem"
        onClick={(e) => {
          e.stopPropagation()
          handleEdit()
        }}
        style={{
          width: '100%',
          padding: '8px 12px',
          textAlign: 'left',
          backgroundColor: 'transparent',
          border: 'none',
          color: theme.text.primary,
          fontSize: '0.9rem',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.backgroundColor = theme.state.hover.background
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.backgroundColor = 'transparent'
        }}
      >
        <span>Éditer</span>
      </button>

      {showGenerate && (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={(e) => {
              e.stopPropagation()
              handleGenerate()
            }}
            style={{
              width: '100%',
              padding: '8px 12px',
              textAlign: 'left',
              backgroundColor: 'transparent',
              border: 'none',
              color: theme.text.primary,
              fontSize: '0.9rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = theme.state.hover.background
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent'
            }}
          >
            <span>Générer</span>
          </button>
          {onRegenerate && isDialogueNode && (
            <button
              type="button"
              role="menuitem"
              data-testid="node-context-regenerate"
              onClick={(e) => {
                e.stopPropagation()
                onRegenerate(id)
                onClose()
              }}
              style={{
                width: '100%',
                padding: '8px 12px',
                textAlign: 'left',
                backgroundColor: 'transparent',
                border: 'none',
                color: theme.text.primary,
                fontSize: '0.9rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = theme.state.hover.background
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent'
              }}
            >
              <span>Régénérer</span>
            </button>
          )}
          {onOpenVersions && isDialogueNode && (
            <button
              type="button"
              role="menuitem"
              data-testid="node-context-versions"
              onClick={(e) => {
                e.stopPropagation()
                onOpenVersions(id)
                onClose()
              }}
              style={{
                width: '100%',
                padding: '8px 12px',
                textAlign: 'left',
                backgroundColor: 'transparent',
                border: 'none',
                color: theme.text.primary,
                fontSize: '0.9rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = theme.state.hover.background
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent'
              }}
            >
              <span>{VERSIONS_LABELS.contextMenu}</span>
            </button>
          )}
          {onCompareWith && isDialogueNode && (
            <button
              type="button"
              role="menuitem"
              data-testid="node-context-compare"
              onClick={(e) => {
                e.stopPropagation()
                onCompareWith(id)
                onClose()
              }}
              style={{
                width: '100%',
                padding: '8px 12px',
                textAlign: 'left',
                backgroundColor: 'transparent',
                border: 'none',
                color: theme.text.primary,
                fontSize: '0.9rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = theme.state.hover.background
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent'
              }}
            >
              <span>{COMPARISON_LABELS.compareWith}</span>
            </button>
          )}
          {promptAvailability !== 'absent' && (
            <button
              type="button"
              role="menuitem"
              disabled={!promptAvailable}
              title={promptAvailable ? undefined : NO_PROMPT_REASON}
              onClick={(e) => {
                e.stopPropagation()
                useGraphViewStore.getState().openPromptViewer(id)
                onClose()
              }}
              style={{
                width: '100%',
                padding: '8px 12px',
                textAlign: 'left',
                backgroundColor: 'transparent',
                border: 'none',
                color: promptAvailable ? theme.text.primary : theme.text.tertiary,
                fontSize: '0.9rem',
                cursor: promptAvailable ? 'pointer' : 'not-allowed',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
              onMouseEnter={(e) => {
                if (promptAvailable) e.currentTarget.style.backgroundColor = theme.state.hover.background
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent'
              }}
            >
              <span>Voir le prompt</span>
            </button>
          )}
        </>
      )}

      <button
        type="button"
        role="menuitem"
        onClick={(e) => {
          e.stopPropagation()
          handleDuplicate()
        }}
        disabled={!isDialogueNode}
        title={!isDialogueNode ? 'Disponible uniquement pour les nœuds de dialogue' : undefined}
        style={{
          width: '100%',
          padding: '8px 12px',
          textAlign: 'left',
          backgroundColor: 'transparent',
          border: 'none',
          color: isDialogueNode ? theme.text.primary : theme.text.tertiary,
          fontSize: '0.9rem',
          cursor: isDialogueNode ? 'pointer' : 'not-allowed',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
        }}
        onMouseEnter={(e) => {
          if (isDialogueNode) e.currentTarget.style.backgroundColor = theme.state.hover.background
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.backgroundColor = 'transparent'
        }}
      >
        <span>Dupliquer</span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={(e) => {
          e.stopPropagation()
          handleDelete()
        }}
        style={{
          width: '100%',
          padding: '8px 12px',
          textAlign: 'left',
          backgroundColor: 'transparent',
          border: 'none',
          color: theme.state.error.color,
          fontSize: '0.9rem',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.backgroundColor = theme.state.hover.background
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.backgroundColor = 'transparent'
        }}
      >
        <span>Supprimer</span>
      </button>
    </div>
  )
}
