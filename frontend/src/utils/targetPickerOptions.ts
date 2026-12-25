/**
 * « Relier à… » : les répliques du graphe, chacune sous le nom de sa carte, avec son locuteur, le
 * début de son texte et son id en détail.
 */
import type { Node } from 'reactflow'
import type { ComboboxOption } from '../components/shared/Combobox'
import { textCardLabel } from './textCardLayout'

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

/** Ni barre de test ni carte de fin : dans une scène, `END` veut dire « suite à écrire ». */
export function listTargetPickerOptions(nodes: Node[]): ComboboxOption[] {
  return nodes
    .filter((node) => node.type !== 'testNode' && node.type !== 'endNode' && node.id !== 'END')
    .map((node) => {
      const label = textCardLabel(node)
      return { value: node.id, label, detail: targetDetail(node, label) }
    })
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }))
}
