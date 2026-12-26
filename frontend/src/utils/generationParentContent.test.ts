import type { Node } from 'reactflow'
import { describe, expect, it } from 'vitest'
import { generateNodeParentContent, reopenTarget } from './generationParentContent'

const node = (id: string, data: Record<string, unknown> = {}): Node => ({
  id,
  type: 'dialogueNode',
  position: { x: 0, y: 0 },
  data: { id, ...data },
})

describe('generateNodeParentContent', () => {
  it('retire un test vide et les suites vers des cartes absentes', () => {
    const parent = node('p', {
      choices: [
        { text: 'Un', test: ' ' },
        { text: 'Deux', test: 'Force:12', testSuccessNode: 'a', testFailureNode: 'partie' },
      ],
    })
    expect(generateNodeParentContent({ nodes: [parent, node('a')] }, parent).choices).toEqual([
      { text: 'Un' },
      { text: 'Deux', test: 'Force:12', testSuccessNode: 'a' },
    ])
  })

  it('laisse une réplique sans réponse telle quelle', () => {
    const parent = node('p', { line: 'Bonjour' })
    expect(generateNodeParentContent({ nodes: [parent] }, parent)).toEqual({ id: 'p', line: 'Bonjour' })
  })
})

describe('reopenTarget', () => {
  it('rouvre chaque lien vers la réplique, sans toucher aux autres ni au contenu d’origine', () => {
    const content = {
      nextNode: 'v',
      choices: [
        { text: 'Un', targetNode: 'v' },
        { text: 'Deux', targetNode: 'autre' },
        { text: 'Trois', test: 'Force:12', testSuccessNode: 'v', testFailureNode: 'autre' },
      ],
    }
    const before = structuredClone(content)
    expect(reopenTarget(content, 'v')).toEqual({
      choices: [
        { text: 'Un', targetNode: 'END' },
        { text: 'Deux', targetNode: 'autre' },
        { text: 'Trois', test: 'Force:12', testFailureNode: 'autre' },
      ],
    })
    expect(content).toEqual(before)
  })
})
