import type { GraphState } from '../store/types/graphState'
import { truncateChoiceLabel } from './graphEdgeBuilders'

/** Textes d'une réplique écrits sur place dans la scène, sans effet sur les arêtes ni les barres. */
const IN_SITU_TEXT_FIELDS = ['line', 'speaker', 'title'] as const
type InSituTextField = (typeof IN_SITU_TEXT_FIELDS)[number]

/** Le seul champ modifié, s'il est un de ces textes ; sinon `null`. */
export function soleInSituTextField(changed: string[]): InSituTextField | null {
  if (changed.length !== 1) return null
  return IN_SITU_TEXT_FIELDS.find((field) => changed[0] === `data.${field}`) ?? null
}

/**
 * Cartes de la scène (20.2, 18.7) : une frappe ne touche que la réplique, le locuteur ou le titre.
 * On l'écrit dans le nœud et dans le document sans reprojeter le graphe ni comparer tout son contenu.
 */
export function patchTextFieldOnly(
  nodeId: string,
  field: InSituTextField,
  value: unknown,
  state: GraphState
): Partial<GraphState> {
  const doc = state.document as Record<string, unknown>
  return {
    document: {
      ...doc,
      nodes: (doc.nodes as Record<string, unknown>[]).map((n) =>
        n.id === nodeId ? { ...n, [field]: value } : n
      ),
    },
    nodes: state.nodes.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, [field]: value } } : n)),
  }
}

export function withChoiceText(choices: unknown, index: number, text: string): unknown {
  return Array.isArray(choices)
    ? choices.map((c, i) => (i === index ? { ...(c as Record<string, unknown>), text } : c))
    : choices
}

/**
 * Cartes de la scène (18.6) : une frappe ne touche que le texte d'une réponse. Le choix garde
 * son index et son identité ; changent seulement son `text`, la `line` de sa barre de test et
 * `choiceText`/`label` de ses arêtes — exactement ce qu'une reprojection du document produirait.
 */
export function patchChoiceTextOnly(
  nodeId: string,
  index: number,
  choiceKey: string,
  text: string,
  state: GraphState
): Partial<GraphState> {
  const doc = state.document as Record<string, unknown>
  const barId = `test-node-${nodeId}-choice-${index}`
  const label = truncateChoiceLabel(text, index)
  return {
    document: {
      ...doc,
      nodes: (doc.nodes as Record<string, unknown>[]).map((n) =>
        n.id === nodeId ? { ...n, choices: withChoiceText(n.choices, index, text) } : n
      ),
    },
    nodes: state.nodes.map((n) => {
      if (n.id === nodeId) {
        return { ...n, data: { ...n.data, choices: withChoiceText(n.data?.choices, index, text) } }
      }
      if (n.id === barId) return { ...n, data: { ...n.data, line: text } }
      return n
    }),
    edges: state.edges.map((e) => {
      const data = e.data as { edgeType?: string; choiceId?: string } | undefined
      if (e.source !== nodeId || data?.edgeType !== 'choice') return e
      // `buildChoiceEdge` ne pose pas `choiceId` sur une réponse sans id : sa poignée la désigne.
      if (data.choiceId !== choiceKey && e.sourceHandle !== `choice:${choiceKey}`) return e
      return { ...e, label, data: { ...e.data, choiceText: text } }
    }),
  }
}
