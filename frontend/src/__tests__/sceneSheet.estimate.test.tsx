/**
 * L'estimation d'un emplacement à écrire mesure la requête de la fiche de scène (story 20.4).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { Node } from 'reactflow'
import { estimateCost } from '../api/graph'
import { useRedoEstimate } from '../components/scene/slot/useRedoInstructions'
import { useWriteSlotEstimate } from '../components/scene/slot/useWriteSlotEstimate'
import { useGraphStore } from '../store/graphStore'
import { openScene } from '../testFixtures/openScene'
import { useSceneProfileStore } from '../store/sceneProfileStore'

vi.mock('../api/graph', () => ({ estimateCost: vi.fn(() => new Promise(() => {})) }))
vi.mock('../api/authorProfiles', () => ({
  listAuthorProfilesApi: vi.fn().mockResolvedValue([]),
  listPrebuiltAuthorProfilesApi: vi.fn().mockResolvedValue([
    { id: 'sobre', name: 'Sobre', description: '', content: 'Sois sobre.' },
  ]),
}))

const node: Node = {
  id: 'START',
  type: 'dialogueNode',
  position: { x: 0, y: 0 },
  data: { id: 'START', speaker: 'Autre voix', line: 'Bonjour', choices: [] },
}

const SHEET_REQUEST = {
  narrative_tags: ['tension'],
  author_profile: 'Sois sobre.',
  npc_speaker_id: 'PNJ de la fiche',
  player_character_id: 'Vethraak',
  user_instructions:
    'Brief de la scène : Un marché.\n\nEcris la réponse du PNJ à ce que dit le PJ',
  context_selections: expect.objectContaining({
    characters_full: ['PNJ de la fiche'],
    characters_excerpt: ['Vethraak'],
    scene_location: { lieu: 'Sous un pont' },
    scene_protagonists: { personnage_a: 'Vethraak', personnage_b: 'PNJ de la fiche' },
  }),
}

const TARGET = { parentNodeId: 'START', choiceIndex: null, outcome: null, speaker: 'PNJ de la fiche' }
const requests = () => vi.mocked(estimateCost).mock.calls.map(([request]) => request)
const afterPause = () => act(() => vi.advanceTimersByTimeAsync(400))
const type = (line: string) =>
  act(() => useGraphStore.getState().updateNode('START', { data: { ...useGraphStore.getState().nodes[0].data, line } }))

beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(estimateCost).mockClear()
  useGraphStore.getState().resetGraph()
  useSceneProfileStore.setState({
    voices: [
      { id: 'sobre', name: 'Sobre', description: '', content: 'Sois sobre.', prebuilt: true },
    ],
    status: 'ready',
  })
  openScene({
    nodes: [node],
    selectedNodeId: 'START',
    scene: {
      npcs: [{ name: 'PNJ de la fiche', entryId: null }],
      pc: { name: 'Vethraak', entryId: null },
      place: { name: 'Sous un pont', entryId: null },
      brief: 'Un marché.',
      linkedEntries: [],
      tones: ['tension'],
      authorProfileId: 'sobre',
    },
  })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('estimation : la fiche de scène', () => {
  it('emplacement à écrire', async () => {
    renderHook(() => useWriteSlotEstimate(TARGET, '', true))
    await afterPause()

    expect(requests()).toHaveLength(1)
    expect(requests()[0]).toMatchObject(SHEET_REQUEST)
    expect(JSON.stringify(requests()[0])).not.toContain('Personnage de la colonne')
  })

  it('une frappe ailleurs dans le dialogue : estimé sur le texte du jour, sans redessiner', async () => {
    let renders = 0
    renderHook(() => {
      renders += 1
      return useWriteSlotEstimate(TARGET, '', true)
    })
    await afterPause()
    const before = renders

    type('Bonjour à')
    await act(() => vi.advanceTimersByTimeAsync(300))
    type('Bonjour à tous')
    await act(() => vi.advanceTimersByTimeAsync(300))
    expect(requests()).toHaveLength(1)

    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(requests()).toHaveLength(2)
    expect(requests()[1].dialogue_nodes).toEqual([expect.objectContaining({ line: 'Bonjour à tous' })])
    expect(renders).toBe(before)
  })

  it('régénération : la réponse visée suit sa clé quand son rang change', async () => {
    const setChoices = (...ids: string[]) =>
      openScene({
        nodes: [
          { ...node, data: { ...node.data, choices: ids.map((choiceId) => ({ choiceId, text: choiceId, targetNode: 'END' })) } },
          { ...node, id: 'suite', data: { ...node.data, id: 'suite' } },
        ],
      })
    setChoices('c1')
    const source = { kind: 'continuation', parentNodeId: 'START', choiceKey: 'c1', outcome: null, speaker: 'PNJ de la fiche' } as const
    renderHook(() => useRedoEstimate('suite', source, '', true))
    await afterPause()
    expect(requests().at(-1)?.target_choice_index).toBe(0)

    act(() => setChoices('c0', 'c1'))
    await afterPause()
    expect(requests().at(-1)?.target_choice_index).toBe(1)
  })

  it('une carte déplacée ne relance rien', async () => {
    renderHook(() => useWriteSlotEstimate(TARGET, '', true))
    await afterPause()

    act(() => useGraphStore.getState().updateNodePosition('START', { x: 40, y: 10 }))
    await afterPause()

    expect(requests()).toHaveLength(1)
  })

  it('une génération annulée remet l’emplacement au repos : la même requête repart', async () => {
    const { rerender } = renderHook(({ rest }) => useWriteSlotEstimate(TARGET, '', rest), { initialProps: { rest: true } })
    await afterPause()
    rerender({ rest: false })
    rerender({ rest: true })
    await afterPause()

    expect(requests()).toHaveLength(2)
  })
})
