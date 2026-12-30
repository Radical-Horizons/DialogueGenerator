/** « Aller à une réplique » (CTRL+J) en vue Script : la fenêtre du graphe, sans quitter le Script. */
import { JumpToNodeModal } from '../../graph/JumpToNodeModal'
import { focusReply } from '../compare/focusReply'

interface ScriptJumpWindowProps {
  onClose: () => void
  onPick: (nodeId: string) => void
}

export function ScriptJumpWindow({ onClose, onPick }: ScriptJumpWindowProps) {
  return (
    <JumpToNodeModal
      isOpen
      onClose={onClose}
      onSelectNodeId={(nodeId) => {
        onPick(nodeId)
        // Fenêtre fermée, focus rendu à l'ouvreur : il suit la réplique choisie.
        requestAnimationFrame(() => focusReply(nodeId))
      }}
    />
  )
}
