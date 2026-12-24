/** Prompt reconstruit d'une réplique : tout ce qui la précède, jamais la réplique elle-même. */
import { describe, expect, it } from 'vitest'
import type { Node } from 'reactflow'
import { reconstructNodePromptFromGraph } from './graphPromptPreview'

const node = (id: string, line: string, data: Record<string, unknown> = {}): Node => ({
  id,
  type: 'dialogueNode',
  position: { x: 0, y: 0 },
  data: { id, speaker: 'Grish', line, choices: [], ...data },
})

const NODES: Node[] = [
  node('START', 'Que veux-tu ?', { nextNode: 'suite' }),
  node('suite', 'Alors ?', {
    choices: [
      { text: 'Je m’en vais.', targetNode: 'depart' },
      { text: 'Je force la porte.', test: 'Force+Athlétisme:8', testFailureNode: 'rate' },
    ],
  }),
  node('depart', 'Bonne route.'),
  node('rate', 'La porte tient bon.'),
]

const promptOf = (id: string, instructions?: string) => reconstructNodePromptFromGraph(id, NODES, instructions)?.raw_prompt ?? ''

describe('reconstructNodePromptFromGraph', () => {
  it('suite directe : la réplique d’avant, pas la réplique elle-même', () => {
    expect(promptOf('suite')).toContain('Grish: Que veux-tu ?')
    expect(promptOf('suite')).not.toContain('Alors ?')
  })

  it('réponse : le chemin depuis START et la réponse choisie', () => {
    const prompt = promptOf('depart')
    expect(prompt).toContain('Grish: Que veux-tu ?')
    expect(prompt).toContain('PJ: Je m’en vais.')
    expect(prompt).not.toContain('Bonne route.')
  })

  it('issue d’un test : la réponse testée et l’issue', () => {
    const prompt = promptOf('rate')
    expect(prompt).toContain('PJ: Je force la porte.')
    expect(prompt).toContain('[Échec du test Force+Athlétisme:8]')
    expect(prompt).not.toContain('La porte tient bon.')
  })

  it('ouverture : aucun contexte antérieur, sa propre réplique n’y est pas', () => {
    expect(promptOf('START')).toContain('(aucun contexte antérieur)')
    expect(promptOf('START')).not.toContain('Que veux-tu ?')
  })

  it('consigne donnée : c’est elle qui termine le prompt', () => {
    expect(promptOf('depart', 'Plus sec.')).toMatch(/Instructions pour la suite:\nPlus sec\.\s*$/)
  })

  it('réplique absente : rien', () => {
    expect(reconstructNodePromptFromGraph('inconnu', NODES)).toBeNull()
  })
})
