import { beforeEach, describe, expect, it } from 'vitest'
import type { Node } from 'reactflow'
import { openingCardId, writeLastReply } from './lastReply'

const nodes = ['node-a', 'START', 'node-b'].map(
  (id) => ({ id, type: 'dialogueNode', position: { x: 0, y: 0 }, data: {} }) as Node,
)

describe('openingCardId', () => {
  beforeEach(() => localStorage.clear())

  it('rien de gardé : l’ouverture', () => {
    expect(openingCardId('forge', nodes)).toBe('START')
    expect(openingCardId('forge', [])).toBeNull()
  })

  it('la dernière réplique de cette scène, quelle que soit l’écriture de son nom', () => {
    writeLastReply('Forge.json', 'node-b')
    expect(openingCardId('forge', nodes)).toBe('node-b')
    expect(openingCardId('auberge', nodes)).toBe('START')
  })

  it('réplique supprimée depuis : l’ouverture', () => {
    writeLastReply('forge', 'node-disparu')
    expect(openingCardId('forge', nodes)).toBe('START')
  })
})
