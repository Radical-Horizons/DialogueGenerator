import { describe, expect, it } from 'vitest'
import { graphPathCrumb } from './graphPathCrumb'

const nodes = [
  {
    id: 'START',
    choices: [
      { choiceId: 'a', text: 'Oui', targetNode: 'b' },
      { choiceId: 'b', text: 'Non', test: 'Raison+Diplomatie:10', testFailureNode: 'c', testSuccessNode: 'd' },
    ],
  },
  { id: 'b', nextNode: 'e', choices: [] },
  { id: 'c', choices: [] },
  { id: 'd', choices: [] },
  { id: 'e', choices: [{ choiceId: 'c', text: 'Fin', targetNode: 'END' }] },
  { id: 'perdue', choices: [] },
]

describe('graphPathCrumb', () => {
  it('sans sélection : le chemin lu entier, comme en Script', () => {
    expect(graphPathCrumb(nodes, [], null)).toBe('START › 01 › 01')
  })

  it('s’arrête à la réplique sélectionnée du chemin lu, suites sans réponse comprises', () => {
    expect(graphPathCrumb(nodes, [], 'START')).toBe('START')
    expect(graphPathCrumb(nodes, [], 'b')).toBe('START › 01')
    expect(graphPathCrumb(nodes, [], 'e')).toBe('START › 01')
  })

  it('hors du chemin lu : le plus court qui y mène', () => {
    expect(graphPathCrumb(nodes, [], 'c')).toBe('START › 02 › ÉCHEC')
  })

  it('jamais atteinte, ou scène vide : rien', () => {
    expect(graphPathCrumb(nodes, [], 'perdue')).toBeNull()
    expect(graphPathCrumb([], [], null)).toBeNull()
  })
})
