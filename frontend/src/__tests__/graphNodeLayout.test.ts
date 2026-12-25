import { describe, expect, it } from 'vitest'
import type { Node } from 'reactflow'
import {
  dialogueNodeHeight,
  GRAPH_DIALOGUE_NODE_WIDTH,
  GRAPH_PARENT_TO_CHILD_CLEARANCE_Y,
  testBarPosition,
} from '../utils/graphNodeLayout'

describe('testBarPosition', () => {
  const reply = (height?: number): Node => ({
    id: 'n',
    type: 'dialogueNode',
    position: { x: 120, y: 50 },
    data: { id: 'n', line: 'Bonjour.' },
    ...(height ? { height } : {}),
  })
  const center = 120 + GRAPH_DIALOGUE_NODE_WIDTH / 2

  it('centre la barre d’une réponse testée unique sous sa réplique', () => {
    expect(testBarPosition(reply(), 0, 1).x + 100).toBe(center)
  })

  it('centre une rangée de cinq barres sans qu’elles se touchent', () => {
    const xs = [0, 1, 2, 3, 4].map((rank) => testBarPosition(reply(), rank, 5).x)
    expect((xs[0] + xs[4]) / 2 + 100).toBe(center)
    expect(xs[1] - xs[0]).toBeGreaterThan(200)
  })

  it('descend sous une réplique haute plutôt que de la recouvrir', () => {
    expect(testBarPosition(reply(600), 0, 1).y).toBe(50 + 600 + GRAPH_PARENT_TO_CHILD_CLEARANCE_Y)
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
