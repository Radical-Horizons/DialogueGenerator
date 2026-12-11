import { describe, expect, it } from 'vitest'
import { cardFlowOrder, type FlowCard } from './cardFlowOrder'

const card = (id: string, x: number, y: number): FlowCard => ({ id, position: { x, y } })
const link = (source: string, target: string) => ({ source, target })

describe('cardFlowOrder (story 18.9, lot B)', () => {
  it('ouverture, puis le rang 1 de haut en bas, puis le rang 2', () => {
    const cards = [card('c', 500, 400), card('START', 0, 0), card('b', 500, 200), card('a', 500, -100), card('d', 1000, 0)]
    const edges = [link('START', 'a'), link('START', 'b'), link('START', 'c'), link('b', 'd')]
    expect(cardFlowOrder(cards, edges, 'LR')).toEqual(['START', 'a', 'b', 'c', 'd'])
  })

  it('le rang est la distance la plus courte depuis l’ouverture : un renvoi ne repousse pas sa cible', () => {
    const cards = [card('START', 0, 0), card('a', 500, 0), card('b', 1000, 0), card('c', 500, 300)]
    const edges = [link('START', 'a'), link('a', 'b'), link('b', 'c'), link('START', 'c')]
    expect(cardFlowOrder(cards, edges, 'LR')).toEqual(['START', 'a', 'c', 'b'])
  })

  it('disposition « De haut en bas » : à rang égal, de gauche à droite', () => {
    const cards = [card('START', 0, 0), card('a', 400, 300), card('b', -400, 300)]
    const edges = [link('START', 'a'), link('START', 'b')]
    expect(cardFlowOrder(cards, edges, 'TB')).toEqual(['START', 'b', 'a'])
    // De gauche à droite, même hauteur : par id.
    expect(cardFlowOrder(cards, edges, 'LR')).toEqual(['START', 'a', 'b'])
  })

  it('carte détachée : rang compté depuis sa propre racine, rangée parmi les cartes de même rang', () => {
    const cards = [card('START', 0, 0), card('a', 500, 100), card('lost', 0, 600), card('lost-child', 500, 50)]
    const edges = [link('START', 'a'), link('lost', 'lost-child')]
    expect(cardFlowOrder(cards, edges, 'LR')).toEqual(['START', 'lost', 'lost-child', 'a'])
  })

  it('racine détachée posée au-dessus (ou à gauche) de l’ouverture : l’ouverture reste la première', () => {
    const cards = [card('START', 0, 0), card('a', 500, 0), card('lost', 0, -600)]
    const edges = [link('START', 'a')]
    expect(cardFlowOrder(cards, edges, 'LR')).toEqual(['START', 'lost', 'a'])
    const tb = [card('START', 0, 0), card('a', 0, 500), card('lost', -600, 0)]
    expect(cardFlowOrder(tb, edges, 'TB')).toEqual(['START', 'lost', 'a'])
  })

  it('même rang et même position : par id ; liens vers une carte non dessinée ignorés', () => {
    const cards = [card('START', 0, 0), card('y', 500, 0), card('x', 500, 0)]
    const edges = [link('START', 'x'), link('START', 'y'), link('START', 'filtered'), link('filtered', 'x')]
    expect(cardFlowOrder(cards, edges, 'LR')).toEqual(['START', 'x', 'y'])
  })

  it('sans ouverture dessinée : la première carte sert d’ouverture', () => {
    const cards = [card('b', 500, 0), card('a', 0, 0)]
    expect(cardFlowOrder(cards, [link('b', 'a')], 'LR')).toEqual(['b', 'a'])
    expect(cardFlowOrder([], [], 'LR')).toEqual([])
  })
})
