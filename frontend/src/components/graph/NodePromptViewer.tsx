/**
 * La fenêtre « Voir le prompt » de la scène, montée une fois par `GraphEditor` et ouverte par
 * `graphViewStore.openPromptViewer` : menu d'une carte, tiroir Versions.
 */
import { useEffect } from 'react'
import { useNodePrompt } from '../../hooks/useNodePrompt'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { openDialogueId } from '../../store/utils/dialogueOrigin'
import { PromptViewerModal } from './PromptViewerModal'

const close = () => useGraphViewStore.getState().closePromptViewer()

function OpenPromptViewer({ nodeId }: { nodeId: string }) {
  const prompt = useNodePrompt(nodeId)
  return <PromptViewerModal {...prompt} onClose={close} />
}

export function NodePromptViewer() {
  const nodeId = useGraphViewStore((state) => state.promptViewerNodeId)
  const dialogueId = useGraphStore(openDialogueId)
  // Une demande ne survit ni au dialogue ni au graphe : elle s'ouvrirait sur une autre scène.
  useEffect(() => close, [dialogueId])
  return nodeId ? <OpenPromptViewer key={nodeId} nodeId={nodeId} /> : null
}
