import type { Node } from 'reactflow'
import type { NodePromptResponse } from '../types/graph'
import { getParentChoiceForTestNode } from './testNodeSync'
import {
  buildAncestorPathSteps,
  buildEnrichedGenerationPrompt,
  formatGenerationPrompt,
  serializeDialogueNodesForApi,
} from './dialoguePathContext'

const DEFAULT_INSTRUCTIONS =
  'Écris le nœud : paroles du PNJ entre guillemets ; didascalies claires ' +
  'en *italique* narrateur (3e personne), hors guillemets.'

function textValue(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function reconstructed(raw_prompt: string, message: string): NodePromptResponse {
  return { raw_prompt, prompt_tokens: null, completion_tokens: null, timestamp: null, is_historical: false, message }
}

/**
 * Prompt d'une réplique refait depuis le graphe ouvert : le chemin qui y mène et la consigne. Ni
 * fiches, ni règles : ce n'est jamais le texte envoyé, l'appelant doit le dire. `null` sans la réplique.
 */
export function reconstructNodePromptFromGraph(
  nodeId: string,
  nodes: Node[],
  instructions: string = DEFAULT_INSTRUCTIONS,
): NodePromptResponse | null {
  const snapshots = serializeDialogueNodesForApi(nodes)
  const testParent = getParentChoiceForTestNode(nodeId, nodes)
  if (testParent) {
    const parent = testParent.dialogueNode
    return reconstructed(
      buildEnrichedGenerationPrompt({
        nodes: snapshots,
        parentNodeId: parent.id,
        parentSpeaker: textValue(parent.data?.speaker) || 'PNJ',
        parentLine: textValue(parent.data?.line),
        userInstructions: instructions,
        choiceText: testParent.choice.text || '',
      }),
      'Prompt reconstruit depuis le graphe courant (nœud de test)',
    )
  }

  const steps = buildAncestorPathSteps(snapshots, nodeId)
  if (steps.length === 0) return null
  // Dernière étape : la réplique elle-même, que le prompt demandait d'écrire.
  return reconstructed(formatGenerationPrompt(steps.slice(0, -1), instructions), 'Prompt reconstruit depuis le graphe courant')
}
