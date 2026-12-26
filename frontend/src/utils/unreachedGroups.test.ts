/**
 * Story 20.7, lot B — répliques jamais atteintes (board `Paliers`) : paquets reliés et cadres.
 */
import { describe, expect, it } from 'vitest'
import type { Node } from 'reactflow'
import type { ScriptNode } from './scriptPath'
import { textCardNodeSize } from './textCardLayout'
import {
  findUnreachedGroups,
  isUnreachedFrameId,
  unreachedFrameLabel,
  unreachedFrameNodes,
  UNREACHED_FRAME_NODE_TYPE,
} from './unreachedGroups'

const reply = (id: string, targets: string[] = [], extra: Partial<ScriptNode> = {}): ScriptNode => ({
  id,
  line: id,
  choices: targets.map((targetNode) => ({ text: `vers ${targetNode}`, targetNode })),
  ...extra,
})

describe('findUnreachedGroups', () => {
  it('tout atteint : aucun paquet', () => {
    expect(findUnreachedGroups([reply('START', ['A']), reply('A')])).toEqual([])
  })

  it('8 répliques non atteintes reliées : un paquet de 8', () => {
    const lost = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8']
    const nodes = [
      reply('START', ['A']),
      reply('A'),
      reply('L1', ['L2', 'L3']),
      reply('L2', ['L4']),
      reply('L3', ['L5', 'A']),
      reply('L4', [], { nextNode: 'L6' }),
      reply('L5'),
      reply('L6'),
      // L7 et L8 ne sont reliés au paquet que dans l'autre sens.
      reply('L7', ['L1']),
      {
        id: 'L8',
        line: 'test',
        choices: [{ text: 't', test: 'Raison:12', testSuccessNode: 'L7' }],
      },
    ]
    const groups = findUnreachedGroups(nodes)
    expect(groups).toHaveLength(1)
    expect([...groups[0]].sort()).toEqual(lost)
  })

  it('deux paquets disjoints (3 et 5) : deux paquets, dans l’ordre du document', () => {
    const nodes = [
      reply('START'),
      reply('a1', ['a2']),
      reply('a2', ['a3']),
      reply('a3'),
      reply('b1', ['b2', 'b3']),
      reply('b2', ['b4']),
      reply('b3'),
      reply('b4', ['b5']),
      reply('b5', ['END']),
    ]
    expect(findUnreachedGroups(nodes).map((group) => group.length)).toEqual([3, 5])
  })

  it('une issue de test atteint sa cible ; une réponse vers END ne relie rien', () => {
    const nodes: ScriptNode[] = [
      { id: 'START', line: 's', choices: [{ text: 't', test: 'Raison:12', testFailureNode: 'F' }] },
      reply('F', ['END']),
    ]
    expect(findUnreachedGroups(nodes)).toEqual([])
  })
})

describe('unreachedFrameNodes', () => {
  const card = (id: string, x: number, y: number, data: Record<string, unknown> = {}): Node => ({
    id,
    type: 'dialogueNode',
    position: { x, y },
    data: { id, line: id, choices: [], ...data },
  })

  it('un cadre par paquet, englobant ses cartes, ni sélection ni glisser', () => {
    const canvas: Node[] = [
      card('START', 0, 0),
      card('a1', 1000, 100),
      card('a2', 1500, 400),
      card('b1', -800, 2000),
    ]
    const frames = unreachedFrameNodes([['a1', 'a2'], ['b1']], canvas)
    expect(frames).toHaveLength(2)
    const [a, b] = frames
    expect(a.type).toBe(UNREACHED_FRAME_NODE_TYPE)
    expect(isUnreachedFrameId(a.id)).toBe(true)
    expect(a.data.count).toBe(2)
    expect(a.position).toEqual({ x: 1000, y: 100 })
    const a2Height = textCardNodeSize(canvas[2]).height
    expect(a.style).toMatchObject({ width: 1500 + 360 - 1000, height: 400 + a2Height - 100 })
    expect(a).toMatchObject({ selectable: false, draggable: false, connectable: false, deletable: false })
    expect(a.style?.pointerEvents).toBe('none')
    expect(b.data.count).toBe(1)
    expect(b.position).toEqual({ x: -800, y: 2000 })
  })

  it('dit la place libre jusqu’aux cartes voisines du dessus et du dessous', () => {
    const height = textCardNodeSize(card('x', 0, 0)).height
    const roomOf = (canvas: Node[]) => {
      const [frame] = unreachedFrameNodes([['a1', 'a2']], [card('a1', 0, 1000), card('a2', 520, 1000), ...canvas])
      return [frame.data.roomAbove, frame.data.roomBelow]
    }
    expect(roomOf([])).toEqual([Infinity, Infinity])
    expect(roomOf([card('START', 0, 1000 - height - 48), card('b', 520, 1000 + height + 30)])).toEqual([48, 30])
    // La plus proche compte ; une carte qui mord déjà sur la boîte ne laisse rien.
    expect(roomOf([card('START', 0, 0), card('b', 520, 1000 - height - 12)])[0]).toBe(12)
    expect(roomOf([card('START', 0, 1000 - height + 5)])[0]).toBe(0)
    // Une carte d'une autre colonne ne borne rien.
    expect(roomOf([card('START', -600, 1000 - height - 10)])).toEqual([Infinity, Infinity])
  })

  it('déplacer une carte n’estime à nouveau la hauteur d’aucune : le glisser refait les cadres à chaque image', () => {
    let reads = 0
    const data = {
      choices: [],
      get line() {
        reads += 1
        return 'Personne ne vient ici.'
      },
    }
    const at = (y: number): Node => ({ id: 'a1', type: 'dialogueNode', position: { x: 0, y }, data })
    const [before] = unreachedFrameNodes([['a1']], [at(0)])
    expect(reads).toBeGreaterThan(0)
    reads = 0
    const [after] = unreachedFrameNodes([['a1']], [at(120)])
    expect(reads).toBe(0)
    expect(after.position).toEqual({ x: 0, y: 120 })
    expect(after.style).toEqual(before.style)
  })

  it('paquet sans carte sur le canvas (filtré) : pas de cadre', () => {
    expect(unreachedFrameNodes([['ghost']], [card('START', 0, 0)])).toEqual([])
    expect(unreachedFrameNodes([], [card('START', 0, 0)])).toEqual([])
  })

  it('libellé mono du board', () => {
    expect(unreachedFrameLabel(8)).toBe('▲ JAMAIS ATTEINTES — 8')
    expect(isUnreachedFrameId('START')).toBe(false)
  })
})
