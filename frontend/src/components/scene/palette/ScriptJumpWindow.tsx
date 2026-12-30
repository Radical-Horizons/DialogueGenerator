/** « Aller à une réplique » (CTRL+J) en vue Script : la fenêtre du graphe, sans quitter le Script. */
import { JumpToNodeModal } from '../../graph/JumpToNodeModal'

interface ScriptJumpWindowProps {
  onClose: () => void
  onPick: (nodeId: string) => void
}

export function ScriptJumpWindow({ onClose, onPick }: ScriptJumpWindowProps) {
  return <JumpToNodeModal isOpen onClose={onClose} onSelectNodeId={onPick} />
}
