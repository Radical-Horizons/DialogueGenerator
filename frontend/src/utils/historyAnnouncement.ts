/**
 * Annonce d'un undo / redo du graphe pour les lecteurs d'écran (story 18.4, UX-DR9).
 * Pure : compare les textes des nœuds avant et après l'opération.
 */
import type { Node } from 'reactflow'

export type HistoryChangeKind = 'undo' | 'redo'

export const MAX_ANNOUNCED_TEXT_LENGTH = 120

interface TextChange {
  label: string
  value: string
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function choiceTexts(data: Record<string, unknown>): string[] {
  const choices = data.choices
  if (!Array.isArray(choices)) return []
  return choices.map((choice) =>
    choice && typeof choice === 'object' ? asText((choice as Record<string, unknown>).text) : '',
  )
}

function nodeTextChanges(before: Node, after: Node): TextChange[] {
  const b = (before.data ?? {}) as Record<string, unknown>
  const a = (after.data ?? {}) as Record<string, unknown>
  const changes: TextChange[] = []
  const fields: Array<[string, string]> = [
    ['line', 'réplique'],
    ['speaker', 'locuteur'],
    ['title', 'titre'],
  ]
  const speaker = asText(a.speaker).trim()
  for (const [field, label] of fields) {
    if (asText(b[field]) === asText(a[field])) continue
    const named = field === 'line' && speaker !== '' ? `${label} de ${speaker}` : label
    changes.push({ label: named, value: asText(a[field]) })
  }
  const beforeChoices = choiceTexts(b)
  const afterChoices = choiceTexts(a)
  const count = Math.max(beforeChoices.length, afterChoices.length)
  for (let i = 0; i < count; i += 1) {
    if ((beforeChoices[i] ?? '') !== (afterChoices[i] ?? '') && i < afterChoices.length) {
      changes.push({ label: `réponse ${i + 1}`, value: afterChoices[i] })
    }
  }
  return changes
}

function quote(value: string): string {
  if (value === '') return 'vidé'
  // Par points de code : une coupe en unités UTF-16 peut séparer une paire de substitution.
  const codePoints = Array.from(value)
  const text =
    codePoints.length > MAX_ANNOUNCED_TEXT_LENGTH
      ? `${codePoints.slice(0, MAX_ANNOUNCED_TEXT_LENGTH).join('').trimEnd()}…`
      : value
  return `« ${text} »`
}

/**
 * « Annulé : réplique de Grish — « … » » quand un seul texte change, « Annulé : 3 textes » quand
 * plusieurs changent, « Annulé » seul pour un geste structurel. Le nœud de test reprend le
 * texte de son choix : il n'est pas compté deux fois. `sceneSheet` : l'étape portait sur la fiche.
 */
export function describeHistoryChange(
  kind: HistoryChangeKind,
  before: readonly Node[],
  after: readonly Node[],
  sceneSheet = false,
): string {
  const verb = kind === 'undo' ? 'Annulé' : 'Rétabli'
  if (sceneSheet) return `${verb} : fiche de scène`
  const beforeById = new Map(before.map((n) => [n.id, n]))
  const changes: TextChange[] = []
  for (const node of after) {
    if (node.type === 'testNode') continue
    const previous = beforeById.get(node.id)
    if (!previous) continue
    changes.push(...nodeTextChanges(previous, node))
  }
  if (changes.length === 1) return `${verb} : ${changes[0].label} — ${quote(changes[0].value)}`
  if (changes.length > 1) return `${verb} : ${changes.length} textes`
  return verb
}
