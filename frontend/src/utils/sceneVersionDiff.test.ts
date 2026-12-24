/** Changements entre une version et la scène (story 10.5) : répliques, puis « aussi modifié ». */
import { describe, expect, it } from 'vitest'
import { diffSceneVersion, type ComparableScene } from './sceneVersionDiff'

const START = {
  id: 'START',
  title: 'Ouverture',
  speaker: 'Grish',
  line: 'Bonjour.',
  choices: [
    { choiceId: 'a', text: 'Réparez.', targetNode: 'N1' },
    { choiceId: 'b', text: 'Partez.', targetNode: 'END' },
  ],
}
const N1 = { id: 'N1', title: 'La forge', speaker: 'Grish', line: 'Voilà.', choices: [] }

const scene = (nodes: unknown[], extra: Partial<ComparableScene> & { document?: Record<string, unknown> } = {}): ComparableScene => ({
  scene: null,
  positions: {},
  intentionalCycles: [],
  ...extra,
  document: { title: 'La dette', nodes, ...extra.document },
})

describe('diffSceneVersion', () => {
  it('deux états égaux : rien n’a changé', () => {
    const diff = diffSceneVersion(scene([START, N1]), scene([START, N1]))
    expect(diff).toEqual({ added: [], removed: [], modified: [], also: [], identical: true })
  })

  it('répliques ajoutées et retirées depuis la version', () => {
    const diff = diffSceneVersion(scene([START, N1]), scene([START, { ...N1, id: 'N2', title: 'Neuve' }]))
    expect(diff.removed.map((node) => node.id)).toEqual(['N1'])
    expect(diff.added.map((node) => node.id)).toEqual(['N2'])
    expect(diff.modified).toEqual([])
  })

  it('une réplique modifiée dit quoi : texte, réponses, liens, mécaniques', () => {
    const after = {
      ...START,
      line: 'Bonjour, voyageur.',
      choices: [
        { choiceId: 'a', text: 'Réparez vite.', targetNode: 'END', traitRequirements: [{ trait: 'Loyale', minValue: 2 }] },
        { choiceId: 'c', text: 'Qui êtes-vous ?', targetNode: 'END' },
      ],
    }
    const [reply] = diffSceneVersion(scene([START, N1]), scene([after, N1])).modified
    expect(reply.parts).toEqual(['reply', 'choices', 'links', 'mechanics'])
    expect(reply.lineChange).toEqual({ before: 'Bonjour.', after: 'Bonjour, voyageur.' })
    expect(reply.details).toEqual([
      { label: 'Réponse 1', before: 'Réparez.', after: 'Réparez vite.' },
      { label: 'Lien · réponse 1', before: 'La forge', after: 'à écrire' },
      { label: 'Réponse 2 retirée', before: 'Partez.', after: '' },
      { label: 'Réponse 2 ajoutée', before: '', after: 'Qui êtes-vous ?' },
      { label: 'Mécaniques changées : trait requis', before: '', after: '' },
    ])
  })

  it('issue de test et suite directe : liens ; END et absent valent « à écrire »', () => {
    const tested = { ...START, choices: [{ choiceId: 'a', text: 'Forcez.', test: 'Force+Forge:10', testSuccessNode: 'N1' }] }
    const cut = { ...START, choices: [{ choiceId: 'a', text: 'Forcez.', test: 'Force+Forge:10', testSuccessNode: 'END' }] }
    const [reply] = diffSceneVersion(scene([tested, N1]), scene([cut, N1])).modified
    expect(reply.parts).toEqual(['links'])
    expect(reply.details).toEqual([{ label: 'Lien · réponse 1 · RÉUSSITE', before: 'La forge', after: 'à écrire' }])
    expect(diffSceneVersion(scene([N1]), scene([{ ...N1, nextNode: 'END' }])).modified).toEqual([])
  })

  it('aussi modifié : titre, fiche, contexte, flags, positions', () => {
    const before = scene([START, N1], {
      scene: { brief: 'Avant', npcs: [], contextBudget: 'auto' },
      positions: { START: { x: 0, y: 0 }, N1: { x: 10, y: 10 } },
    })
    const after = scene([START, N1], {
      document: { title: 'La grande dette', dialogueFlags: [{ flagId: 'f' }] },
      scene: { brief: 'Après', contextBudget: 80000 },
      positions: { START: { x: 0, y: 0.4 }, N1: { x: 60, y: 10 } },
    })
    const diff = diffSceneVersion(before, after)
    expect(diff.also).toEqual([
      'titre de la scène',
      'brief de la fiche de scène',
      'contexte de la scène',
      'flags du dialogue',
      'positions du graphe',
    ])
    expect(diff.identical).toBe(false)
  })

  it('une réplique sans position enregistrée d’un côté n’est pas une position bougée', () => {
    const diff = diffSceneVersion(scene([START]), scene([START], { positions: { START: { x: 5, y: 5 } } }))
    expect(diff.also).toEqual([])
  })
})
