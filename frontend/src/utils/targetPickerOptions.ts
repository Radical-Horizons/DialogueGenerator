/**
 * Options pour sélecteurs de cibles de connexion (nœuds + END).
 */
import type { Node } from 'reactflow'
import type { ComboboxOption } from '../components/shared/Combobox'
import { formatTargetOptionLabel } from './nodeTargetLabel'
import { textCardLabel } from './textCardLayout'

const END_VALUE = 'END'
const END_LABEL = 'Fin (END)'

export interface ListTargetPickerOptionsParams {
  /** Nœuds dont l’id ne doit pas apparaître (ex. nœud source pour nextNode). */
  excludeIds?: Iterable<string>
  /** Inclut l’entrée symbolique END (même si aucun endNode n’est dans le graphe). */
  includeEnd?: boolean
  /** « Relier à… » de la scène : nom de la carte seul, locuteur, début du texte et id en détail. */
  withDetails?: boolean
}

const DETAIL_LINE_CHARS = 80

/** « LOCUTEUR · début du texte · id », sans répéter ce que dit déjà le libellé. */
function targetDetail(node: Node, label: string): string {
  const { speaker, line } = (node.data ?? {}) as { speaker?: unknown; line?: unknown }
  const text = typeof line === 'string' ? line.replace(/\*/g, '').replace(/\s+/g, ' ').trim() : ''
  const start = text.length > DETAIL_LINE_CHARS ? `${text.slice(0, DETAIL_LINE_CHARS)}…` : text
  return [typeof speaker === 'string' ? speaker.trim() : '', start, node.id]
    .filter((part) => part !== '' && part !== label)
    .join(' · ')
}

/**
 * Liste d’options pour brancher une cible (dialogue, fin, etc.) — exclut les TestNodes.
 */
export function listTargetPickerOptions(
  nodes: Node[],
  params: ListTargetPickerOptionsParams = {}
): ComboboxOption[] {
  const exclude = new Set(params.excludeIds ?? [])
  const includeEnd = params.includeEnd !== false
  const out: ComboboxOption[] = []

  if (includeEnd && !exclude.has(END_VALUE)) {
    out.push({ value: END_VALUE, label: END_LABEL })
  }

  const candidates = nodes.filter((node) => {
    if (node.type === 'testNode') return false
    if (exclude.has(node.id)) return false
    // Sans l'entrée « Fin », sa carte non plus : dans une scène, `END` veut dire « suite à écrire ».
    if (!includeEnd && (node.type === 'endNode' || node.id === END_VALUE)) return false
    return true
  })

  for (const node of candidates) {
    if (node.id === END_VALUE && includeEnd) {
      continue
    }
    const label = params.withDetails ? textCardLabel(node) : formatTargetOptionLabel(node, { showId: 'whenDistinct' })
    out.push({
      value: node.id,
      label,
      ...(params.withDetails && { detail: targetDetail(node, label) }),
    })
  }

  out.sort((a, b) => {
    if (a.value === END_VALUE) return -1
    if (b.value === END_VALUE) return 1
    return a.label.localeCompare(b.label, undefined, { sensitivity: 'base' })
  })

  return out
}
