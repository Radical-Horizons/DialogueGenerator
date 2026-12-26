/**
 * Story 20.19 lot B : renommer une mécanique dans la scène ouverte. Le store est renommé en une
 * étape d'undo (déclarations de flags comprises) ; CTRL+Z rend tout, CTRL+Y refait tout ; une étape
 * ordinaire ne revient pas sur le panneau des flags.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useGraphStore } from '../store/graphStore'
import { documentToGraph } from '../utils/documentToGraph'
import { normalizeTestBars } from '../utils/graphNormalizers'
import { toTextCardsWorkingLayout } from '../utils/syncDocLayout'
import { buildSavePayload } from '../utils/graphSavePayload'
import { useWriteSlotStore } from '../store/writeSlotStore'
import { generatedKey } from '../store/writeSlot/model'
import { renameMechanicInStore } from '../store/utils/renameMechanic'
import { parseBindingsFromDocument } from '../utils/dialogueFlagBindings'

vi.mock('../api/graph', () => ({}))

const DOCUMENT = {
  schemaVersion: '1.1.0',
  title: 'La dette',
  dialogueFlags: [
    { flagId: 'DETTE_REGLEE', type: 'bool', initialValue: false },
    { flagId: 'AUTRE', type: 'bool', initialValue: false },
  ],
  nodes: [
    {
      id: 'START',
      speaker: 'Grish',
      line: 'La dette ?',
      visibilityConditions: { combinator: 'AND', items: [{ kind: 'flag_bool', flagId: 'DETTE_REGLEE', equals: false }] },
      consequences: { flag: 'DETTE_REGLEE', description: 'posée' },
      choices: [
        {
          choiceId: 'c0',
          text: 'Je paie.',
          traitRequirements: [{ trait: 'Empatique', minValue: 3 }],
          test: 'Raison+Rhetorik:8',
          choiceEffects: [{ kind: 'set_bool', flagId: 'DETTE_REGLEE', value: true }],
        },
        {
          choiceId: 'c1',
          text: 'Plus tard.',
          traitRequirements: [{ trait: 'empatique', minValue: 1 }],
          targetNode: 'node-2',
        },
      ],
    },
    { id: 'node-2', speaker: 'Grish', line: 'Soit.' },
  ],
}

function load(edit?: (document: typeof DOCUMENT) => void) {
  const copy = JSON.parse(JSON.stringify(DOCUMENT)) as typeof DOCUMENT
  edit?.(copy)
  const document = copy as unknown as Record<string, unknown>
  const layout = toTextCardsWorkingLayout({ nodes: {}, nodesLR: {} })
  const projected = documentToGraph(document, layout as never)
  const { nodes, edges } = normalizeTestBars(projected.nodes, projected.edges, layout as never)
  useGraphStore.getState().resetGraph()
  useGraphStore.setState({
    nodes,
    edges,
    document,
    layout,
    dialogueFlagBindings: parseBindingsFromDocument(document),
    flagsDirty: false,
    undoStack: [],
    redoStack: [],
    hasUnsavedChanges: false,
  } as never)
}

const state = () => useGraphStore.getState()
const saved = () => buildSavePayload(state()).document as typeof DOCUMENT

describe('graphStore — renommer une mécanique (story 20.19 lot B)', () => {
  beforeEach(() => load())

  it('trait : toutes les réponses renommées, une seule étape d’undo, CTRL+Z rend l’état d’avant', () => {
    const before = JSON.stringify(saved())
    expect(renameMechanicInStore(state, 'trait', 'Empatique', 'Empathique')).toBe(2)
    const [c0, c1] = saved().nodes[0].choices!
    expect(c0.traitRequirements![0].trait).toBe('Empathique')
    expect(c1.traitRequirements![0].trait).toBe('Empathique')
    expect(c0.test).toBe('Raison+Rhetorik:8')
    expect(state().undoStack).toHaveLength(1)
    expect(state().hasUnsavedChanges).toBe(true)

    state().undo()
    expect(JSON.stringify(saved())).toBe(before)
    state().redo()
    expect(saved().nodes[0].choices![1].traitRequirements![0].trait).toBe('Empathique')
  })

  it('compétence : seule la compétence du test change, caractéristique et DD restent', () => {
    renameMechanicInStore(state, 'skill', 'rhetorik', 'Rhetorique')
    expect(saved().nodes[0].choices![0].test).toBe('Raison+Rhetorique:8')
    expect(state().undoStack).toHaveLength(1)
  })

  it('flag : la condition d’ancien format suit, « NOT » gardé ; une expression reste telle quelle', () => {
    load((document) => {
      Object.assign(document.nodes[0].choices![0], { condition: 'NOT dette_reglee' })
      Object.assign(document.nodes[0].choices![1], { condition: 'startState == 1' })
    })
    expect(renameMechanicInStore(state, 'flag', 'DETTE_REGLEE', 'CADRAN_EMPORTE')).toBe(5)
    const choices = saved().nodes[0].choices as unknown as Array<{ condition?: string }>
    expect(choices.map((choice) => choice.condition)).toEqual(['NOT CADRAN_EMPORTE', 'startState == 1'])
    expect(state().undoStack).toHaveLength(1)
  })

  it('flag : condition, effet, POSE et déclaration en une étape ; CTRL+Z rend aussi la déclaration', () => {
    const before = JSON.stringify(saved())
    expect(renameMechanicInStore(state, 'flag', 'DETTE_REGLEE', 'CADRAN_EMPORTE')).toBe(4)

    const document = saved()
    expect(document.nodes[0].visibilityConditions!.items[0].flagId).toBe('CADRAN_EMPORTE')
    expect(document.nodes[0].consequences).toEqual({ flag: 'CADRAN_EMPORTE', description: 'posée' })
    expect(document.nodes[0].choices![0].choiceEffects![0].flagId).toBe('CADRAN_EMPORTE')
    expect(document.dialogueFlags.map((flag) => flag.flagId)).toEqual(['CADRAN_EMPORTE', 'AUTRE'])
    expect(state().undoStack).toHaveLength(1)
    expect(state().flagsDirty).toBe(true)

    state().undo()
    expect(JSON.stringify(saved())).toBe(before)
    expect(state().dialogueFlagBindings.map((flag) => flag.flagId)).toEqual(['DETTE_REGLEE', 'AUTRE'])
    state().redo()
    expect(saved().dialogueFlags.map((flag) => flag.flagId)).toEqual(['CADRAN_EMPORTE', 'AUTRE'])
  })

  it('une frappe qui suit le renommage ouvre sa propre étape', () => {
    renameMechanicInStore(state, 'flag', 'DETTE_REGLEE', 'CADRAN_EMPORTE')
    state().updateNodeMechanics('START', 'consequences', 'CADRAN_EMPORTE_2')
    expect(state().undoStack).toHaveLength(2)
    state().undo()
    expect(saved().nodes[0].consequences!.flag).toBe('CADRAN_EMPORTE')
  })

  it('une étape ordinaire ne revient pas sur une déclaration changée depuis', () => {
    state().updateNodeMechanics('START', 'consequences', 'AUTRE')
    state().upsertDialogueFlagBinding({ flagId: 'NOUVEAU', type: 'bool', initialValue: false })
    state().undo()
    expect(state().dialogueFlagBindings.map((flag) => flag.flagId)).toContain('NOUVEAU')
  })

  it('réponse sans choiceId : retrouvée par son index dans le store, renommée', () => {
    load((document) => {
      for (const choice of document.nodes[0].choices!) delete (choice as { choiceId?: string }).choiceId
    })
    expect(renameMechanicInStore(state, 'trait', 'Empatique', 'Empathique')).toBe(2)
    const [c0, c1] = saved().nodes[0].choices!
    expect(c0.traitRequirements![0].trait).toBe('Empathique')
    expect(c1.traitRequirements![0].trait).toBe('Empathique')
    expect(state().undoStack).toHaveLength(1)
  })

  it('test d’une réplique : la compétence change dans la même étape que celle des réponses', () => {
    load((document) => {
      Object.assign(document.nodes[1], { test: 'Force+Rhetorik:5' })
    })
    const before = JSON.stringify(saved())
    expect(renameMechanicInStore(state, 'skill', 'Rhetorik', 'Rhetorique')).toBe(2)
    expect((saved().nodes[1] as { test?: string }).test).toBe('Force+Rhetorique:5')
    expect(saved().nodes[0].choices![0].test).toBe('Raison+Rhetorique:8')
    expect(state().undoStack).toHaveLength(1)
    state().undo()
    expect(JSON.stringify(saved())).toBe(before)
  })

  it('rien à renommer : aucune étape', () => {
    expect(renameMechanicInStore(state, 'trait', 'Absent', 'Empathique')).toBe(0)
    expect(state().undoStack).toHaveLength(0)
  })

  describe('options masquées d’une réplique générée', () => {
    const choices = (trait: string) => [
      { choiceId: 'c0', text: 'Oui.', traitRequirements: [{ trait, minValue: 1 }], targetNode: 'END' },
    ]
    const option = (line: string, trait: string) => ({
      title: '',
      line,
      choices: choices(trait),
      instructions: '',
      costUsd: 0,
      durationMs: 0,
      callId: null,
      received: null,
    })
    const reply = (dialogueId: string) => ({
      dialogueId,
      nodeId: 'START',
      source: { kind: 'opening' as const, speaker: 'Grish' },
      options: [option(DOCUMENT.nodes[0].line, 'Empatique'), option('Autre version.', 'empatique')],
      shown: 0,
      folded: false,
    })
    const hiddenTrait = (key: string) =>
      (useWriteSlotStore.getState().replies[key].options[1].choices[0] as ReturnType<typeof choices>[0])
        .traitRequirements[0].trait

    beforeEach(() => {
      useGraphStore.setState({ documentId: 'd' } as never)
      useWriteSlotStore.setState({
        replies: { [generatedKey('d', 'START')]: reply('d'), [generatedKey('autre', 'START')]: reply('autre') },
      })
    })

    it('elles suivent le renommage : revenir à une option ne remet pas l’ancien nom', () => {
      renameMechanicInStore(state, 'trait', 'Empatique', 'Empathique')
      expect(hiddenTrait(generatedKey('d', 'START'))).toBe('Empathique')
      expect(hiddenTrait(generatedKey('autre', 'START'))).toBe('empatique')

      useWriteSlotStore.getState().showOption('START', 1)
      expect(saved().nodes[0].choices![0].traitRequirements![0].trait).toBe('Empathique')
    })

    it('CTRL+Z puis CTRL+Y : elles suivent la scène', () => {
      const key = generatedKey('d', 'START')
      renameMechanicInStore(state, 'trait', 'Empatique', 'Empathique')
      state().undo()
      expect(hiddenTrait(key)).toBe('empatique')
      state().redo()
      expect(hiddenTrait(key)).toBe('Empathique')
    })

    it('renommées même si la scène ne porte plus l’ancien nom', () => {
      load((document) => {
        document.nodes[0].choices = []
      })
      useGraphStore.setState({ documentId: 'd' } as never)
      expect(renameMechanicInStore(state, 'trait', 'Empatique', 'Empathique')).toBe(0)
      expect(hiddenTrait(generatedKey('d', 'START'))).toBe('Empathique')
    })
  })
})
