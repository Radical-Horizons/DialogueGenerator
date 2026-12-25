import { describe, expect, it } from 'vitest'
import { choiceEdgeOffset } from '../utils/choiceEdgeGeometry'

describe('choiceEdgeOffset', () => {
  it('laisse la distance de React Flow sans index de réponse', () => {
    expect(choiceEdgeOffset(undefined)).toBeUndefined()
    expect(choiceEdgeOffset(-1)).toBeUndefined()
  })

  it('écarte le coude à mesure des réponses', () => {
    expect([0, 1, 2, 3, 4].map(choiceEdgeOffset)).toEqual([22, 25, 25, 28, 28])
  })
})
