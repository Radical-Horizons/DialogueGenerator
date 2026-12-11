/**
 * Tests moteur playthrough scénario (VN mode).
 */
import { describe, it, expect } from 'vitest'
import type { Node, Edge } from 'reactflow'
import {
  findPlaythroughStartNode,
  playthroughChoiceKey,
  applyPlaythroughChoice,
  computePlaythroughCoverage,
  listAccessibleChoices,
  listUntestedChoices,
  resolvePlaythroughStep,
  getChoicePresentation,
  playthroughTestDetail,
  traitBlockReason,
} from './scenarioPlaythroughEngine'

function dialogueNode(
  id: string,
  line: string,
  choices?: Array<{ text: string; targetNode?: string; choiceEffects?: unknown[] }>,
  nextNode?: string,
): Node {
  return {
    id,
    type: 'dialogueNode',
    position: { x: 0, y: 0 },
    data: { id, line, speaker: 'NPC', choices, nextNode },
  }
}

describe('scenarioPlaythroughEngine', () => {
  it('findPlaythroughStartNode préfère START', () => {
    const nodes = [dialogueNode('OTHER', 'x'), dialogueNode('START', 'hello')]
    expect(findPlaythroughStartNode(nodes, [])).toBe('START')
  })

  it('navigue via targetNode et marque choix', () => {
    const nodes = [
      dialogueNode('START', 'Hi', [
        { text: 'Go', targetNode: 'B' },
        { text: 'Stay', targetNode: 'C' },
      ]),
      dialogueNode('B', 'Branch B'),
    ]
    const edges: Edge[] = []
    const result = applyPlaythroughChoice(
      'START',
      0,
      { nodes, edges },
      { flags: {}, reputation: {} },
      {
        attributes: {},
        skills: {},
        effortPool: 10,
        reputationValues: {},
        factionTitles: {},
        simulationLimits: [],
      },
      undefined,
      null,
    )
    expect('error' in result).toBe(false)
    if ('error' in result) return
    expect(result.nextNodeId).toBe('B')
    expect(result.choiceKey).toBe(playthroughChoiceKey('START', 0))
  })

  it('continueTarget pour nœud linéaire sans choix', () => {
    const nodes = [dialogueNode('A', 'Line', undefined, 'B'), dialogueNode('B', 'Next')]
    const step = resolvePlaythroughStep(
      'A',
      { nodes, edges: [] },
      {
        evalState: { flags: {}, reputation: {} },
        gameSystemsState: {
          attributes: {},
          skills: {},
          effortPool: 10,
          reputationValues: {},
          factionTitles: {},
          simulationLimits: [],
        },
        visitedChoiceKeys: {},
        forcedSkillCheckIssue: null,
      },
    )
    expect(step?.continueTarget).toBe('B')
    expect(step?.choices).toHaveLength(0)
  })

  it('computePlaythroughCoverage compte choix non testés', () => {
    const nodes = [
      dialogueNode('START', 'Hi', [
        { text: 'A', targetNode: 'X' },
        { text: 'B', targetNode: 'Y' },
      ]),
    ]
    const coverage = computePlaythroughCoverage(
      { nodes, edges: [] },
      { flags: {}, reputation: {} },
      { START: true },
      { [playthroughChoiceKey('START', 0)]: true },
    )
    expect(coverage.untestedChoiceCount).toBe(1)
    expect(coverage.totalAccessibleChoiceCount).toBe(2)
  })

  describe('vue Jouer (story 20.24)', () => {
    const gameSystems = {
      attributes: {},
      skills: {},
      effortPool: 10,
      reputationValues: {},
      factionTitles: {},
      simulationLimits: [],
    }

    it('un choix masqué donne la raison de l’atome qui échoue, pas du premier', () => {
      const presentation = getChoicePresentation(
        'START',
        0,
        {
          text: 'Entrer',
          visibilityConditions: {
            combinator: 'AND',
            items: [
              { kind: 'flag_bool', flagId: 'MetGrish', equals: true },
              { kind: 'flag_counter', flagId: 'Visites', operator: '>=', value: 2 },
            ],
          },
        },
        {
          evalState: { flags: { MetGrish: true, Visites: 1 }, reputation: {} },
          gameSystemsState: gameSystems,
          visitedChoiceKeys: {},
          forcedSkillCheckIssue: null,
        },
      )
      expect(presentation.selectable).toBe(false)
      expect(presentation.status).toBe('masked')
      expect(presentation.disabledReason).toBe('Visites >= 2')
    })

    it('expose le détail chiffré d’un test, sans dé', () => {
      expect(
        playthroughTestDetail('Raison+Artisanat:12', { attributes: { Raison: 8 }, skills: { Artisanat: 6 } }),
      ).toEqual({ attribute: 'Raison', skill: 'Artisanat', a: 8, b: 6, score: 14, dc: 12, issue: 'succès' })
      expect(playthroughTestDetail('Force+Commandement:11', { attributes: {}, skills: {} })?.issue).toBe(
        'échec_critique',
      )
      expect(playthroughTestDetail('Raison+Artisanat', { attributes: {}, skills: {} })).toBeNull()
      expect(playthroughTestDetail(undefined, { attributes: {}, skills: {} })).toBeNull()
    })

    describe('exigences de trait (lot B)', () => {
      const ctx = (traits?: Record<string, number>, flags: Record<string, boolean> = {}) => ({
        evalState: { flags, reputation: {} },
        gameSystemsState: gameSystems,
        visitedChoiceKeys: {},
        forcedSkillCheckIssue: null,
        ...(traits ? { traits, playerName: 'Uresaïr' } : {}),
      })
      const choice = { text: 'Suturer', traitRequirements: [{ trait: 'Loyal', minValue: 2 }, { trait: 'Empathique', minValue: 5 }] }

      it('raison du premier trait en défaut, nom du PJ, signe moins typographique', () => {
        expect(traitBlockReason(choice.traitRequirements, { Loyal: 3, Empathique: 3 }, 'Uresaïr')).toBe(
          'EMPATHIQUE ≥ 5 — URESAÏR : 3',
        )
        expect(traitBlockReason(choice.traitRequirements, { Loyal: -20 })).toBe('LOYAL ≥ 2 — PJ : −20')
        expect(traitBlockReason(choice.traitRequirements, { Loyal: 2, Empathique: 20 })).toBeUndefined()
        expect(traitBlockReason([{ trait: ' ', minValue: 5 }], {})).toBeUndefined()
      })

      it('verrou trait_blocked seulement quand les traits sont fournis (la surimpression ne change pas)', () => {
        const locked = getChoicePresentation('START', 0, choice, ctx({ Loyal: 3, Empathique: 3 }))
        expect(locked).toMatchObject({ status: 'trait_blocked', selectable: false, disabledReason: 'EMPATHIQUE ≥ 5 — URESAÏR : 3' })
        expect(getChoicePresentation('START', 0, choice, ctx()).selectable).toBe(true)
        expect(getChoicePresentation('START', 0, choice, ctx({ Loyal: 3, Empathique: 20 })).selectable).toBe(true)
      })

      it('visibilité et effort gardent la priorité sur la raison du trait', () => {
        const masked = getChoicePresentation(
          'START',
          0,
          {
            ...choice,
            visibilityConditions: { combinator: 'AND', items: [{ kind: 'flag_bool', flagId: 'MetGrish', equals: true }] },
          },
          ctx({}, { MetGrish: false }),
        )
        expect(masked.status).toBe('masked')
        const effort = getChoicePresentation('START', 0, { ...choice, effortCost: 99 }, ctx({}))
        expect(effort.status).toBe('effort_blocked')
      })

      it('applyPlaythroughChoice ne revérifie les traits que si on les lui passe', () => {
        const nodes = [
          { id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { choices: [{ ...choice, targetNode: 'B' }] } },
          dialogueNode('B', 'b'),
        ] as Node[]
        const graph = { nodes, edges: [] as Edge[] }
        const state = { flags: {}, reputation: {} }
        expect('error' in applyPlaythroughChoice('START', 0, graph, state, gameSystems, undefined, null)).toBe(false)
        const refused = applyPlaythroughChoice('START', 0, graph, state, gameSystems, undefined, null, { traits: {} })
        expect(refused).toEqual({ error: 'LOYAL ≥ 2 — PJ : 0' })
      })
    })
  })
})

describe('couverture de la vue Jouer (story 20.24, lot C)', () => {
  it('listUntestedChoices : réponses accessibles non jouées, sans les vides ni les masquées', () => {
    const nodes = [
      dialogueNode('START', 'Hi', [
        { text: 'A', targetNode: 'X' },
        { text: '', targetNode: 'Y' },
        { text: 'B', targetNode: 'Y' },
      ]),
    ]
    ;(nodes[0].data as { choices: Array<Record<string, unknown>> }).choices[2].visibilityConditions = {
      combinator: 'AND',
      items: [{ kind: 'flag_bool', flagId: 'F', equals: true }],
    }
    const evalState = { flags: { F: false }, reputation: {} }
    expect(listAccessibleChoices({ nodes, edges: [] }, evalState).map((ref) => ref.key)).toEqual(['START::0'])
    expect(listUntestedChoices({ nodes, edges: [] }, evalState, { 'START::0': true })).toEqual([])
    expect(listUntestedChoices({ nodes, edges: [] }, { flags: { F: true }, reputation: {} }, {}).map((ref) => ref.choiceIndex)).toEqual([0, 2])
  })

  it('les répliques vues ne comptent que les répliques de dialogue', () => {
    const nodes = [dialogueNode('START', 'Hi', [{ text: 'A', targetNode: 'X' }])]
    const coverage = computePlaythroughCoverage({ nodes, edges: [] }, { flags: {}, reputation: {} }, { START: true, END: true }, {})
    expect(coverage.visitedNodeCount).toBe(1)
    expect(coverage.totalDialogueNodes).toBe(1)
  })


  it('une réponse qui coûte de l’effort compte dans la couverture', () => {
    const nodes = [dialogueNode('START', 'Hi', [{ text: 'Cher', targetNode: 'X' }])]
    ;(nodes[0].data as { choices: Array<Record<string, unknown>> }).choices[0].effortCost = 3
    expect(listAccessibleChoices({ nodes, edges: [] }, { flags: {}, reputation: {} })).toHaveLength(1)
  })
})
