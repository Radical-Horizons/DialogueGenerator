/**
 * Fil du Graphe dans la barre de vue (board `Graphe`), le même que celui du Script : chemin lu, arrêté
 * à la réplique sélectionnée ; hors de ce chemin, le plus court qui y mène. Jamais atteinte : aucun fil.
 */
import { useMemo } from 'react'
import { useGraphStore } from '../../store/graphStore'
import { useScriptPath } from '../../store/scriptPathStore'
import { redesignText } from '../../theme/redesignTokens'
import { monoText } from '../scene/script/scriptModel'
import { graphPathCrumb } from '../../utils/graphPathCrumb'
import { derivedSelector } from '../../utils/reuseUnchanged'
import { parseTestNodeId } from '../../utils/testNodeSync'

export function GraphPathCrumb() {
  const path = useScriptPath(useGraphStore((s) => s.documentId))
  // Une barre de test se lit à sa réplique.
  const nodeId = useGraphStore((s) => s.selectedNodeId && (parseTestNodeId(s.selectedNodeId, s.nodes)?.dialogueNodeId ?? s.selectedNodeId))
  const selectCrumb = useMemo(
    () =>
      derivedSelector(
        (s: { document: Record<string, unknown> | null }) => s.document?.nodes,
        (nodes) => graphPathCrumb(nodes, path, nodeId),
      ),
    [path, nodeId],
  )
  const crumb = useGraphStore(selectCrumb)
  if (!crumb) return null
  return (
    // Trop étroit pour « START › 0… », le fil passe à la ligne, hors du cadre, au lieu d'un « S… ».
    <span style={{ display: 'flex', flexWrap: 'wrap', height: '1lh', overflow: 'hidden', ...monoText(10, '0.05em') }}>
      <span aria-hidden="true" style={{ height: '100%' }} />
      <span
        data-testid="graph-path-crumb"
        style={{
          minWidth: 64,
          maxWidth: '100%',
          color: redesignText.label,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {crumb}
      </span>
    </span>
  )
}
