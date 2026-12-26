/** Contrôle du contexte après une génération, quand un template porte des règles : il prévient, sans rien bloquer. */
import * as graphAPI from '../../api/graph'
import type { ContextSelection } from '../../types/api'
import { rulesToDetectOptions } from '../../utils/contextDroppingOverlay'
import { toGraphEdgePayloads, toGraphNodePayloads } from '../../utils/graphPayload'
import { emptySelection } from '../../utils/sceneSheet'
import { useTemplateSessionStore } from '../templateSessionStore'
import type { GraphState } from '../types/graphState'

export function checkContextDropping(
  { nodes, edges }: Pick<GraphState, 'nodes' | 'edges'>,
  contextSelections: ContextSelection | null | undefined,
): void {
  const { contextDroppingRulesOverlay: rules } = useTemplateSessionStore.getState()
  if (!rules) return
  void graphAPI
    .detectContextDropping({
      nodes: toGraphNodePayloads(nodes),
      edges: toGraphEdgePayloads(edges),
      context_selections: contextSelections ?? emptySelection(),
      scene_instruction: '',
      options: rulesToDetectOptions(rules),
    })
    .then((report) => {
      const session = useTemplateSessionStore.getState()
      if (session.contextDroppingRulesOverlay !== rules || report.case_count === 0) return
      session.setContextDroppingWarning(
        report.summary || `${report.case_count} cas de context dropping détectés`,
      )
    })
    .catch((detectError: unknown) => {
      console.warn('Post-detect context dropping ignoré:', detectError)
    })
}
