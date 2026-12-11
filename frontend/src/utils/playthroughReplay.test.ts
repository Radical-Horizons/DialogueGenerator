/**
 * Story 20.24 lot A : rejeu de la partie de la vue Jouer (matrice I/O de la spec).
 */
import { describe, expect, it } from 'vitest'
import type { Edge, Node } from 'reactflow'
import {
  playCountLabel,
  projectScriptSteps,
  replayPlaythrough,
  type PlayInitialState,
  type PlayStep,
} from './playthroughReplay'

function dialogue(id: string, data: Record<string, unknown>): Node {
  return { id, type: 'dialogueNode', position: { x: 0, y: 0 }, data: { id, speaker: 'Grish', line: `Ligne ${id}`, ...data } }
}

function initial(attributes: Record<string, number> = {}, skills: Record<string, number> = {}, flags = {}): PlayInitialState {
  return {
    evalState: { flags, reputation: {} },
    gameSystemsState: {
      attributes,
      skills,
      effortPool: 10,
      reputationValues: {},
      factionTitles: {},
      simulationLimits: [],
    },
  }
}

/** Ouverture : réponse testée (4 issues), réponse simple, réponse masquée, réponse vide. */
function forge(): { nodes: Node[]; edges: Edge[] } {
  return {
    nodes: [
      dialogue('START', {
        choices: [
          {
            text: 'Suturer sans effacer.',
            test: 'Raison+Artisanat:12',
            testCriticalFailureNode: 'n-ecrit',
            testFailureNode: 'n-echec',
            testSuccessNode: 'n-reussite',
            testCriticalSuccessNode: 'n-rcrit',
          },
          { text: 'Répare la caravane.', targetNode: 'n-caravane' },
          {
            text: 'Je me souviens de toi.',
            targetNode: 'n-caravane',
            visibilityConditions: {
              combinator: 'AND',
              items: [{ kind: 'flag_bool', flagId: 'MetGrish', equals: true }],
            },
          },
          { text: '' },
        ],
      }),
      dialogue('n-ecrit', { title: 'Échec critique', choices: [{ text: 'Arrachez votre main.' }] }),
      dialogue('n-echec', { title: 'Échec', choices: [{ text: 'J’accepte.', targetNode: 'n-fin' }] }),
      dialogue('n-reussite', {
        title: 'Réussite',
        choices: [
          { text: 'Oui.', targetNode: 'n-suite' },
          { text: 'Expliquez.', test: 'Raison+Artisanat:10', testSuccessNode: 'n-suite' },
          { text: 'Non.', intendedEnd: true },
        ],
      }),
      dialogue('n-rcrit', { title: 'Réussite critique', choices: [{ text: 'Très bien.' }] }),
      dialogue('n-caravane', { title: 'Caravane', nextNode: 'n-suite' }),
      dialogue('n-suite', { title: 'Suite', choices: [{ text: 'Merci.', targetNode: 'END' }] }),
      dialogue('n-fin', { title: 'Fin' }),
    ],
    edges: [],
  }
}

const choose = (choiceIndex: number, extra: Partial<Extract<PlayStep, { kind: 'choice' }>> = {}): PlayStep => ({
  kind: 'choice',
  choiceIndex,
  ...extra,
})

describe('replayPlaythrough (story 20.24)', () => {
  it('démarre à l’ouverture : choix jouables, verrouillés et vides', () => {
    const replay = replayPlaythrough(forge(), [], initial())
    expect(replay.startId).toBe('START')
    expect(replay.steps).toEqual([])
    expect(replay.crumbs).toEqual(['START'])
    expect(replay.tail.kind).toBe('choices')
    if (replay.tail.kind !== 'choices') return
    expect(replay.tail.choices.map((c) => c.status)).toEqual(['playable', 'playable', 'locked', 'empty'])
    expect(replay.tail.choices[2].reason).toBe('MetGrish = true')
  })

  it('test joué : Raison 8 + Artisanat 6 contre DD 12, score 14, RÉUSSITE par testSuccessNode', () => {
    const replay = replayPlaythrough(forge(), [choose(0, { scores: { a: 8, b: 6 } })], initial())
    expect(replay.steps).toHaveLength(1)
    const resolution = replay.steps[0].resolution
    expect(resolution?.detail).toMatchObject({ attribute: 'Raison', skill: 'Artisanat', a: 8, b: 6, score: 14, dc: 12 })
    expect(resolution?.calculated).toBe(2)
    expect(resolution?.outcome).toBe(2)
    expect(resolution?.forced).toBe(false)
    expect(replay.currentNodeId).toBe('n-reussite')
    expect(replay.crumbs).toEqual(['START', '01', 'RÉUSSITE'])
    expect(replay.scriptSteps).toEqual([{ choiceIndex: 0, outcome: 2 }])
  })

  it('forcer : l’issue forcée est suivie, la calculée reste lisible', () => {
    const replay = replayPlaythrough(forge(), [choose(0, { scores: { a: 8, b: 6 }, outcome: 0, forced: true })], initial())
    expect(replay.steps[0].resolution).toMatchObject({ calculated: 2, outcome: 0, forced: true })
    expect(replay.currentNodeId).toBe('n-ecrit')
    expect(replay.validSteps).toEqual([{ kind: 'choice', choiceIndex: 0, outcome: 0, scores: { a: 8, b: 6 }, forced: true }])
  })

  it('DD changé après un choix non forcé : l’issue calculée est suivie, sans « forcée »', () => {
    // Choisi à DD 12 (RÉUSSITE recopiée), puis le DD passe à 16 : 14 contre 16 donne ÉCHEC.
    const graph = forge()
    const start = graph.nodes[0]
    const choices = (start.data.choices as Array<Record<string, unknown>>).slice()
    choices[0] = { ...choices[0], test: 'Raison+Artisanat:16' }
    graph.nodes[0] = { ...start, data: { ...start.data, choices } }
    const replay = replayPlaythrough(graph, [choose(0, { scores: { a: 8, b: 6 }, outcome: 2 })], initial())
    expect(replay.steps[0].resolution).toMatchObject({ calculated: 1, outcome: 1, forced: false })
    expect(replay.currentNodeId).toBe('n-echec')
    expect(replay.validSteps).toEqual([{ kind: 'choice', choiceIndex: 0, outcome: 1, scores: { a: 8, b: 6 } }])
  })

  it('test structuré (FR94) sans test texte : la branche de l’issue calculée, pas `targetNode`', () => {
    const nodes = [
      dialogue('START', {
        choices: [
          {
            text: 'Tenter la serrure.',
            targetNode: 'n-defaut',
            skillCheck: {
              attributeId: 'Agilite',
              skillId: 'Crochetage',
              dc: 12,
              branches: { succès: 'n-ouverte', échec: 'n-bloquee' },
            },
          },
        ],
      }),
      dialogue('n-defaut', { choices: [{ text: 'x' }] }),
      dialogue('n-ouverte', { choices: [{ text: 'x' }] }),
      dialogue('n-bloquee', { choices: [{ text: 'x' }] }),
    ]
    const success = replayPlaythrough({ nodes, edges: [] }, [choose(0)], initial({ Agilite: 7 }, { Crochetage: 6 }))
    expect(success.currentNodeId).toBe('n-ouverte')
    const failure = replayPlaythrough({ nodes, edges: [] }, [choose(0)], initial({ Agilite: 5 }, { Crochetage: 4 }))
    expect(failure.currentNodeId).toBe('n-bloquee')
  })

  it('score modifié après coup : les pas passés gardent leur score figé, le prochain test lit le nouveau', () => {
    const steps = [choose(0, { scores: { a: 8, b: 6 } })]
    const replay = replayPlaythrough(forge(), steps, initial({ Raison: 8 }, { Artisanat: 9 }))
    expect(replay.steps[0].resolution?.detail?.score).toBe(14)
    // Le test suivant (DD 10) se calcule sur 8 + 9.
    const next = replayPlaythrough(forge(), [...steps, choose(1, { scores: { a: 8, b: 9 } })], initial({ Raison: 8 }, { Artisanat: 9 }))
    expect(next.steps[1].resolution?.detail?.score).toBe(17)
    expect(next.steps[1].resolution?.calculated).toBe(3)
  })

  it('sans scores figés, le test lit l’état courant', () => {
    const replay = replayPlaythrough(forge(), [choose(0)], initial({ Raison: 2 }, { Artisanat: 1 }))
    expect(replay.steps[0].resolution?.detail?.score).toBe(3)
    expect(replay.steps[0].resolution?.calculated).toBe(0)
  })

  it('réponse supprimée ailleurs : partie tronquée au pas valide, sans erreur', () => {
    const steps = [choose(0, { scores: { a: 8, b: 6 } }), choose(7)]
    const replay = replayPlaythrough(forge(), steps, initial())
    expect(replay.validSteps).toHaveLength(1)
    expect(replay.currentNodeId).toBe('n-reussite')
    expect(replay.tail.kind).toBe('choices')
  })

  it('un choix masqué ne se joue pas : le pas est retiré', () => {
    const replay = replayPlaythrough(forge(), [choose(2)], initial())
    expect(replay.validSteps).toEqual([])
    expect(replay.currentNodeId).toBe('START')
  })

  it('flag imposé à la position courante : le choix masqué s’ouvre', () => {
    const replay = replayPlaythrough(forge(), [choose(2)], initial(), { 0: { MetGrish: true } })
    expect(replay.validSteps).toEqual([{ kind: 'choice', choiceIndex: 2 }])
    expect(replay.evalState.flags.MetGrish).toBe(true)
  })

  it('suite manquante : issue sans réplique écrite', () => {
    const replay = replayPlaythrough(forge(), [choose(0, { scores: { a: 8, b: 6 }, outcome: 0, forced: true }), choose(0)], initial())
    expect(replay.tail).toEqual({ kind: 'missing', parentNodeId: 'n-ecrit', choiceIndex: 0, outcome: null })
    expect(replay.scriptSteps).toEqual([{ choiceIndex: 0, outcome: 0 }, { choiceIndex: 0 }])
  })

  it('END par défaut est une suite à écrire, la fin voulue finit la scène', () => {
    const toSuite = replayPlaythrough(forge(), [choose(1), { kind: 'continue' }, choose(0)], initial())
    expect(toSuite.tail.kind).toBe('missing')
    const intended = replayPlaythrough(forge(), [choose(0, { scores: { a: 8, b: 6 } }), choose(2)], initial())
    expect(intended.tail).toEqual({ kind: 'end', nodeId: 'n-reussite' })
  })

  it('réplique sans réponse : « Continuer » vers sa suite, puis fin sans suite', () => {
    const atCaravane = replayPlaythrough(forge(), [choose(1)], initial())
    expect(atCaravane.tail).toMatchObject({ kind: 'continue', targetId: 'n-suite' })
    const continued = replayPlaythrough(forge(), [choose(1), { kind: 'continue' }], initial())
    expect(continued.currentNodeId).toBe('n-suite')
    // « Continuer » n'entre pas dans le chemin du Script.
    expect(continued.scriptSteps).toEqual([{ choiceIndex: 1 }])
    const end = replayPlaythrough(forge(), [choose(0, { scores: { a: 2, b: 2 } }), choose(0)], initial())
    expect(end.steps[0].resolution?.calculated).toBe(0)
    expect(end.currentNodeId).toBe('n-ecrit')
    const fin = replayPlaythrough(forge(), [choose(0, { scores: { a: 8, b: 6 }, outcome: 1, forced: true }), choose(0)], initial())
    expect(fin.tail).toEqual({ kind: 'end', nodeId: 'n-fin' })
  })

  it('« Continuer » sur une réplique à réponses est invalide', () => {
    const replay = replayPlaythrough(forge(), [{ kind: 'continue' }], initial())
    expect(replay.validSteps).toEqual([])
  })

  it('une issue posée sur une réponse devenue simple est retirée du chemin', () => {
    const replay = replayPlaythrough(forge(), [choose(1, { outcome: 2 })], initial())
    expect(replay.validSteps).toEqual([{ kind: 'choice', choiceIndex: 1 }])
  })

  it('scène sans START : départ à la racine unique', () => {
    const nodes = [
      dialogue('B', { choices: [{ text: 'x' }] }),
      dialogue('A', { choices: [{ text: 'vers B', targetNode: 'B' }] }),
    ]
    const edges: Edge[] = [{ id: 'e', source: 'A', target: 'B' }]
    const replay = replayPlaythrough({ nodes, edges }, [], initial())
    expect(replay.startId).toBe('A')
    expect(replay.crumbs).toEqual(['A'])
  })

  it('scène vide : rien à jouer', () => {
    const replay = replayPlaythrough({ nodes: [], edges: [] }, [choose(0)], initial())
    expect(replay.tail).toEqual({ kind: 'empty' })
    expect(replay.validSteps).toEqual([])
    expect(replay.currentNodeId).toBeNull()
  })

  it('projection et compteur', () => {
    expect(projectScriptSteps([choose(0, { outcome: 3 }), { kind: 'continue' }, choose(1)])).toEqual([
      { choiceIndex: 0, outcome: 3 },
      { choiceIndex: 1 },
    ])
    expect(playCountLabel(0)).toBe('AUCUN CHOIX')
    expect(playCountLabel(1)).toBe('1 CHOIX')
    expect(playCountLabel(3)).toBe('3 CHOIX')
  })
})
