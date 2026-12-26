/**
 * Story 20.24 lot A : rejeu de la partie de la vue Jouer (matrice I/O de la spec).
 */
import { describe, expect, it } from 'vitest'
import type { Edge, Node } from 'reactflow'
import {
  playCountLabel,
  playPathTo,
  projectScriptSteps,
  replayPlaythrough,
  type PlayInitialState,
  type PlayStep,
} from './playthroughReplay'
import { resolveScriptPath } from './scriptPath'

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

  it('champ `skillCheck` sans test écrit : la partie suit `targetNode`, comme le Script', () => {
    const nodes = [
      dialogue('START', {
        choices: [
          {
            text: 'Tenter la serrure.',
            targetNode: 'n-defaut',
            skillCheck: { attributeId: 'Agilite', skillId: 'Crochetage', dc: 12, branches: { succès: 'n-ouverte' } },
          },
        ],
      }),
      dialogue('n-defaut', { choices: [{ text: 'x' }] }),
      dialogue('n-ouverte', { choices: [{ text: 'x' }] }),
    ]
    const replay = replayPlaythrough({ nodes, edges: [] }, [choose(0)], initial({ Agilite: 7 }, { Crochetage: 6 }))
    expect(replay.currentNodeId).toBe('n-defaut')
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

  it('scène sans START : même ouverture que le Script, la première réplique', () => {
    const nodes = [
      dialogue('B', { choices: [{ text: 'vers C', targetNode: 'C' }] }),
      dialogue('A', { choices: [{ text: 'vers B', targetNode: 'B' }] }),
      dialogue('C', { choices: [{ text: 'x' }] }),
    ]
    const edges: Edge[] = [{ id: 'e', source: 'A', target: 'B' }]
    const graph = { nodes, edges }
    const replay = replayPlaythrough(graph, [choose(0)], initial())
    const script = resolveScriptPath(nodes.map((node) => node.data), [{ choiceIndex: 0 }])
    expect(replay.startId).toBe('B')
    expect(replay.reachedNodeIds).toEqual(['B', 'C'])
    expect(script.blocks.map((block) => block.node.id)).toEqual(replay.reachedNodeIds)
    expect(playPathTo(graph, 'C')).toEqual([{ kind: 'choice', choiceIndex: 0 }])
  })

  it('scène vide : rien à jouer', () => {
    const replay = replayPlaythrough({ nodes: [], edges: [] }, [choose(0)], initial())
    expect(replay.tail).toEqual({ kind: 'empty' })
    expect(replay.validSteps).toEqual([])
    expect(replay.currentNodeId).toBeNull()
  })

  it('partie qui repasse par une réplique : le pas dit laquelle, et le Script suit jusqu’au bout', () => {
    const nodes = [
      dialogue('START', { choices: [{ text: 'Vers A', targetNode: 'A' }, { text: 'Vers B', targetNode: 'B' }] }),
      dialogue('A', { choices: [{ text: 'Revenir', targetNode: 'START' }] }),
      dialogue('B', { choices: [{ text: 'Rester' }] }),
    ]
    const replay = replayPlaythrough({ nodes, edges: [] }, [choose(0), choose(0), choose(1)], initial())
    expect(replay.validSteps).toEqual([choose(0), choose(0), choose(1, { revisits: 'START' })])
    expect(projectScriptSteps(replay.validSteps)).toEqual(replay.scriptSteps)
    const script = resolveScriptPath(nodes.map((node) => node.data), replay.scriptSteps)
    expect(script.blocks.map((block) => block.node.id)).toEqual(replay.reachedNodeIds)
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

/** Scène du lot B : flag d'ouverture, réponses à trait et à deltas, réplique gardée par une condition. */
function grish(): { nodes: Node[]; edges: Edge[] } {
  return {
    nodes: [
      dialogue('START', {
        consequences: { flag: 'MetGrish' },
        choices: [
          { text: 'Suturer.', traitRequirements: [{ trait: 'Empathique', minValue: 5 }], respectDelta: 1, targetNode: 'n-a' },
          { text: 'Partir.', respectDelta: -2, influenceDelta: 2, targetNode: 'n-garde' },
        ],
      }),
      dialogue('n-a', {
        title: 'Accord',
        choices: [
          { text: 'Encore.', respectDelta: -2, targetNode: 'n-b' },
          { text: 'Exiger.', traitRequirements: [{ trait: 'Empathique', minValue: 30 }], targetNode: 'n-b' },
        ],
      }),
      dialogue('n-b', { speaker: 'Korga', title: 'Korga', consequences: { flag: 'SawKorga' }, choices: [{ text: 'Salut.', respectDelta: 4 }] }),
      dialogue('n-garde', {
        title: 'Garde',
        visibilityConditions: { combinator: 'AND', items: [{ kind: 'flag_bool', flagId: 'Allie', equals: true }] },
        choices: [{ text: 'Ok.' }],
      }),
    ],
    edges: [],
  }
}

const withTraits = (traits: Record<string, number>): PlayInitialState => ({
  ...initial(),
  traits,
  playerName: 'Uresaïr',
})

describe('replayPlaythrough — moteur (story 20.24 lot B)', () => {
  it('trait suffisant : jouable ; insuffisant : verrouillé avec la raison', () => {
    const ok = replayPlaythrough(grish(), [], withTraits({ Empathique: 20 }))
    if (ok.tail.kind !== 'choices') throw new Error('choix attendus')
    expect(ok.tail.choices[0].status).toBe('playable')
    const locked = replayPlaythrough(grish(), [], withTraits({ Empathique: 3 }))
    if (locked.tail.kind !== 'choices') throw new Error('choix attendus')
    expect(locked.tail.choices[0]).toMatchObject({ status: 'locked', reason: 'EMPATHIQUE ≥ 5 — URESAÏR : 3' })
  })

  it('sans traits passés, aucune exigence n’est simulée', () => {
    const replay = replayPlaythrough(grish(), [], initial())
    if (replay.tail.kind !== 'choices') throw new Error('choix attendus')
    expect(replay.tail.choices[0].status).toBe('playable')
  })

  it('trait baissé après coup : partie intacte, seule la réplique courante relit le trait', () => {
    const replay = replayPlaythrough(grish(), [choose(0)], withTraits({ Empathique: 3 }))
    expect(replay.validSteps).toEqual([choose(0)])
    expect(replay.currentNodeId).toBe('n-a')
    if (replay.tail.kind !== 'choices') throw new Error('choix attendus')
    expect(replay.tail.choices.map((c) => c.status)).toEqual(['playable', 'locked'])
  })

  it('deltas cumulés par locuteur de la réplique jouée', () => {
    const replay = replayPlaythrough(grish(), [choose(0), choose(0)], initial())
    expect(replay.relations).toEqual({ Grish: { respect: -1, influence: 0 } })
    const korga = replayPlaythrough(grish(), [choose(0), choose(0), choose(0)], initial())
    expect(korga.relations).toEqual({ Grish: { respect: -1, influence: 0 }, Korga: { respect: 4, influence: 0 } })
    expect(replayPlaythrough(grish(), [choose(1)], initial()).relations).toEqual({ Grish: { respect: -2, influence: 2 } })
  })

  it('flag d’ouverture posé à l’entrée, présent à faux avant d’être atteint ailleurs', () => {
    const replay = replayPlaythrough(grish(), [], initial())
    expect(replay.evalState.flags).toMatchObject({ MetGrish: true, SawKorga: false })
    expect(replay.currentEntry).toEqual({ flag: 'MetGrish' })
    expect(replay.flagSources).toEqual({ MetGrish: 'START' })
    const later = replayPlaythrough(grish(), [choose(0), choose(0)], initial())
    expect(later.steps[0].entry).toEqual({ flag: 'MetGrish' })
    expect(later.currentEntry).toEqual({ flag: 'SawKorga' })
    expect(later.flagSources).toEqual({ MetGrish: 'START', SawKorga: 'n-b' })
  })

  it('case décochée à l’ouverture : flag faux, sans source, et les conditions le lisent faux', () => {
    const replay = replayPlaythrough(grish(), [], initial(), { 0: { MetGrish: false } })
    expect(replay.evalState.flags.MetGrish).toBe(false)
    expect(replay.flagSources).toEqual({})
    expect(replay.currentEntry).toEqual({})
  })

  it('condition d’entrée non remplie : la réplique se joue, signalée ; la case du rail la remplit', () => {
    const replay = replayPlaythrough(grish(), [choose(1)], initial())
    expect(replay.currentNodeId).toBe('n-garde')
    expect(replay.tail.kind).toBe('choices')
    expect(replay.currentEntry).toEqual({ warning: 'Allie = true' })
    const filled = replayPlaythrough(grish(), [choose(1)], initial(), { 1: { Allie: true } })
    expect(filled.currentEntry).toEqual({})
    const past = replayPlaythrough(grish(), [choose(1), choose(0)], initial())
    expect(past.steps[1].entry).toEqual({ warning: 'Allie = true' })
  })

  it('réplique « vue une fois » : sa propre conséquence ne la signale pas à la première visite', () => {
    const graph = {
      nodes: [
        dialogue('START', { choices: [{ text: 'Entrer.', targetNode: 'n-once' }] }),
        dialogue('n-once', {
          consequences: { flag: 'SeenOnce' },
          visibilityConditions: { combinator: 'AND', items: [{ kind: 'flag_bool', flagId: 'SeenOnce', equals: false }] },
          choices: [{ text: 'Ok.' }],
        }),
      ],
      edges: [],
    }
    const replay = replayPlaythrough(graph, [choose(0)], initial())
    expect(replay.currentNodeId).toBe('n-once')
    expect(replay.currentEntry).toEqual({ flag: 'SeenOnce' })
    expect(replay.evalState.flags.SeenOnce).toBe(true)
  })

  it('un effet de réponse qui remet le flag à faux retire sa source', () => {
    const graph = {
      nodes: [
        dialogue('START', {
          consequences: { flag: 'MetGrish' },
          choices: [
            {
              text: 'Oublier.',
              choiceEffects: [{ kind: 'set_bool', flagId: 'MetGrish', value: false }],
              targetNode: 'n-a',
            },
          ],
        }),
        dialogue('n-a', { choices: [{ text: 'Ok.' }] }),
      ],
      edges: [],
    }
    const replay = replayPlaythrough(graph, [choose(0)], initial())
    expect(replay.evalState.flags.MetGrish).toBe(false)
    expect(replay.flagSources).toEqual({})
  })
})

describe('rejeu — lot C : chemin vers une réplique, début imposé, réputation, effets', () => {
  it('playPathTo : plus court chemin, « Continuer » inséré, issue imposée sur un test', () => {
    const graph = forge()
    expect(playPathTo(graph, 'START')).toEqual([])
    expect(playPathTo(graph, 'n-caravane')).toEqual([{ kind: 'choice', choiceIndex: 1 }])
    expect(playPathTo(graph, 'n-suite')).toEqual([{ kind: 'choice', choiceIndex: 0, outcome: 2, forced: true }, { kind: 'choice', choiceIndex: 0 }])
    expect(playPathTo(graph, 'n-inconnue')).toBeNull()
  })

  it('playPathTo puis rejeu : la partie arrive sur la réplique visée', () => {
    const graph = forge()
    const steps = playPathTo(graph, 'n-suite') as PlayStep[]
    const replay = replayPlaythrough(graph, steps, initial())
    expect(replay.currentNodeId).toBe('n-suite')
    expect(replay.validSteps).toEqual(steps)
  })

  it('début imposé : la partie part de la réplique jamais atteinte, marquée', () => {
    const graph = forge()
    graph.nodes.push(dialogue('n-isole', { title: 'Isolé', choices: [{ text: 'Seul.', targetNode: 'END' }] }))
    const replay = replayPlaythrough(graph, [], initial(), {}, { startNodeId: 'n-isole' })
    expect(replay.startOverridden).toBe(true)
    expect(replay.currentNodeId).toBe('n-isole')
    expect(replayPlaythrough(graph, [], initial(), {}, { startNodeId: 'n-absente' }).startOverridden).toBe(false)
  })

  it('réputation imposée à une position : lue par les conditions à partir de là', () => {
    const graph = {
      nodes: [
        dialogue('START', {
          choices: [
            {
              text: 'Saluer.',
              targetNode: 'END',
              visibilityConditions: {
                combinator: 'AND',
                items: [{ kind: 'reputation', axisId: 'estime', factionId: 'forge', operator: '>=', threshold: 5 }],
              },
            },
          ],
        }),
      ],
      edges: [],
    }
    const locked = replayPlaythrough(graph, [], initial())
    const unlocked = replayPlaythrough(graph, [], initial(), {}, { reputation: { 0: { 'estime::forge': 6 } } })
    expect(unlocked.evalState.reputation['estime::forge']).toBe(6)
    expect(locked.tail.kind === 'choices' && locked.tail.choices[0].status).not.toBe(
      unlocked.tail.kind === 'choices' && unlocked.tail.choices[0].status,
    )
  })

  it('effets : une entrée par pas qui en produit, à sa position ; répliques atteintes listées', () => {
    const graph = {
      nodes: [
        dialogue('START', { choices: [{ text: 'A.', targetNode: 'n-b', choiceEffects: [{ kind: 'set_bool', flagId: 'Vu', value: true }] }] }),
        dialogue('n-b', { choices: [{ text: 'B.', targetNode: 'n-c' }] }),
        dialogue('n-c', { choices: [{ text: 'C.', targetNode: 'END', choiceEffects: [{ kind: 'set_bool', flagId: 'Parti', value: true }] }] }),
      ],
      edges: [],
    }
    const steps: PlayStep[] = [
      { kind: 'choice', choiceIndex: 0 },
      { kind: 'choice', choiceIndex: 0 },
      { kind: 'choice', choiceIndex: 0 },
    ]
    const replay = replayPlaythrough(graph, steps, initial())
    expect(replay.effects.map((entry) => entry.position)).toEqual([0, 2])
    expect(replay.effects.every((entry) => entry.lines.length > 0)).toBe(true)
    expect(replay.reachedNodeIds).toEqual(['START', 'n-b', 'n-c'])
  })

  it('une réponse testée dont la cible n’existe plus suit ses issues, comme dans le Script', () => {
    const graph = forge()
    const start = graph.nodes[0]
    const [tested, ...others] = (start.data as { choices: Record<string, unknown>[] }).choices
    graph.nodes[0] = { ...start, data: { ...start.data, choices: [{ ...tested, targetNode: 'n-retiree' }, ...others] } }

    const steps = playPathTo(graph, 'n-suite') as PlayStep[]
    expect(steps[0]).toMatchObject({ outcome: 2, forced: true })
    expect(replayPlaythrough(graph, steps, initial()).currentNodeId).toBe('n-suite')

    const played = replayPlaythrough(graph, [{ kind: 'choice', choiceIndex: 0 }], initial({ Raison: 10 }, { Artisanat: 10 }))
    expect(played.currentNodeId).toBe('n-rcrit')
  })
})
