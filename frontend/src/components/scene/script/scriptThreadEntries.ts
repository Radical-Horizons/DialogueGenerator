/** Lignes du fil : les répliques lues dans l'ordre du chemin, puis la suite à écrire. */
import { pad2, type ScriptReading } from '../../../utils/scriptPath'
import type { ThreadEntry } from './ScriptThread'
import type { ScriptScroll } from './useScriptScroll'

type Passage = ScriptReading['blocks'][number]

/** Une réplique relue a sa propre ligne : son id ne suffit plus à la distinguer. */
export const passageKey = (block: Passage, index: number) =>
  block.revisited ? `${block.node.id}·${index}` : block.node.id

function answersLabel({ node, step }: Passage): string {
  const count = Array.isArray(node.choices) ? node.choices.length : 0
  if (step) return `RÉPONSE ${pad2(step.choiceIndex + 1)} SUR ${count}`
  return count > 0 ? `${count} RÉPONSES` : 'AUCUNE RÉPONSE'
}

export function threadEntries(
  { blocks, ending }: ScriptReading,
  { showBlock, showSlot }: Pick<ScriptScroll, 'showBlock' | 'showSlot'>,
): ThreadEntry[] {
  const entries: ThreadEntry[] = blocks.map((block, index) => ({
    key: passageKey(block, index),
    name: block.title,
    sub: answersLabel(block),
    open: false,
    onSelect: () => showBlock(block.node.id),
  }))
  if (ending.kind === 'slot') {
    entries.push({
      key: 'slot',
      name: 'À écrire',
      sub: `SUITE DE LA ${ending.link}`,
      open: true,
      onSelect: () => showSlot(),
    })
  }
  return entries
}
