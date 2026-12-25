import { describe, expect, it } from 'vitest'
import type { Node } from 'reactflow'
import {
  childNodeTopLeftX,
  dialogueNodeHeight,
  GRAPH_DIALOGUE_NODE_WIDTH,
  GRAPH_SIBLING_COLUMN_STEP,
  GRAPH_TEST_NODE_COLUMN_STEP,
  GRAPH_TEST_NODE_WIDTH,
} from '../utils/graphNodeLayout'

describe('graphNodeLayout', () => {
  it('centre un enfant unique sous le parent (même largeur)', () => {
    const x = childNodeTopLeftX({
      parentX: 100,
      parentWidth: GRAPH_DIALOGUE_NODE_WIDTH,
      childWidth: GRAPH_DIALOGUE_NODE_WIDTH,
      siblingIndex: 0,
      siblingCount: 1,
    })
    expect(x).toBe(100)
  })

  it('répartit deux frères avec un pas >= largeur dialogue + marge', () => {
    const x0 = childNodeTopLeftX({
      parentX: 0,
      parentWidth: GRAPH_DIALOGUE_NODE_WIDTH,
      childWidth: GRAPH_DIALOGUE_NODE_WIDTH,
      siblingIndex: 0,
      siblingCount: 2,
    })
    const x1 = childNodeTopLeftX({
      parentX: 0,
      parentWidth: GRAPH_DIALOGUE_NODE_WIDTH,
      childWidth: GRAPH_DIALOGUE_NODE_WIDTH,
      siblingIndex: 1,
      siblingCount: 2,
    })
    expect(x1 - x0).toBe(GRAPH_SIBLING_COLUMN_STEP)
  })

  it('centre un TestNode (200px) sous un dialogue (280px)', () => {
    const x = childNodeTopLeftX({
      parentX: 0,
      parentWidth: GRAPH_DIALOGUE_NODE_WIDTH,
      childWidth: GRAPH_TEST_NODE_WIDTH,
      siblingIndex: 0,
      siblingCount: 1,
    })
    const parentCenter = GRAPH_DIALOGUE_NODE_WIDTH / 2
    expect(x + GRAPH_TEST_NODE_WIDTH / 2).toBeCloseTo(parentCenter, 5)
  })

  it('centre une rangée de barres de test avec le pas compact', () => {
    const parentX = 120
    const parentCenter = parentX + GRAPH_DIALOGUE_NODE_WIDTH / 2
    const xs = [0, 1, 2, 3, 4].map((siblingIndex) =>
      childNodeTopLeftX({
        parentX,
        parentWidth: GRAPH_DIALOGUE_NODE_WIDTH,
        childWidth: GRAPH_TEST_NODE_WIDTH,
        siblingIndex,
        siblingCount: 5,
        columnStep: GRAPH_TEST_NODE_COLUMN_STEP,
      }),
    )
    const centers = xs.map((x) => x + GRAPH_TEST_NODE_WIDTH / 2)
    expect((centers[0] + centers[4]) / 2).toBeCloseTo(parentCenter, 5)
    expect(xs[1] - xs[0]).toBe(GRAPH_TEST_NODE_COLUMN_STEP)
  })
})

describe('dialogueNodeHeight — hauteur estimée avant mesure', () => {
  const card = (id: string, line: string): Node => ({
    id,
    type: 'dialogueNode',
    position: { x: 0, y: 0 },
    data: { id, line, choices: [{}, {}] },
  })

  it("estime la carte sur l'aperçu affiché, pas sur la réplique entière", () => {
    const longLine = 'Le Dédale respire et ses murs se souviennent. '.repeat(20)
    expect(dialogueNodeHeight(card('long', longLine))).toBe(
      dialogueNodeHeight(card('preview', longLine.slice(0, 100)))
    )
    expect(dialogueNodeHeight(card('long', longLine))).toBeLessThanOrEqual(200)
  })
})

describe('dialogueNodeHeight — sauts de ligne de la réplique', () => {
  // À valider : son pied fait dépasser la hauteur minimale dès la première ligne.
  const node = (line: string): Node => ({
    id: 'n',
    type: 'dialogueNode',
    position: { x: 0, y: 0 },
    data: { id: 'n', line, status: 'pending' },
  })

  it('une didascalie suivie de la réplique compte ses lignes séparément', () => {
    const reply = '« Les cartes… ce sont les cartes ! Elles échappent à la perception. »'
    // La carte met toujours la parole à la ligne après la narration (`DialogueLineText`),
    // que l'auteur ait écrit le saut de ligne ou non.
    const withBreak = dialogueNodeHeight(node(`*Il se lève.*\n\n${reply}`))
    expect(dialogueNodeHeight(node(`*Il se lève.* ${reply}`))).toBe(withBreak)
    expect(withBreak).toBeGreaterThan(dialogueNodeHeight(node(reply)))
    // L'espace entre deux didascalies est un bloc sans texte : il n'ouvre pas de ligne.
    expect(dialogueNodeHeight(node('*Il se lève.* *Il sort.*'))).toBe(
      dialogueNodeHeight(node('*Il se lève.* « Il sort. »'))
    )
  })

  it("un `*` non fermé n'ouvre pas de passage : la réplique tient sur la même ligne", () => {
    const oneLine = dialogueNodeHeight(node('« Oui. »'))
    expect(dialogueNodeHeight(node('« Oui. » *Il pose'))).toBe(oneLine)
    expect(dialogueNodeHeight(node('« Oui. » *Il pose*'))).toBeGreaterThan(oneLine)
  })
})
