/**
 * L'estimation d'un emplacement à écrire mesure la requête de la fiche de scène (story 20.4).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import type { Node } from 'reactflow'
import { useWriteSlotEstimate } from '../components/scene/slot/useWriteSlotEstimate'
import { useGraphStore } from '../store/graphStore'
import { useSceneProfileStore } from '../store/sceneProfileStore'

const captured = vi.hoisted(() => ({
  request: null as Record<string, unknown> | null,
}))

vi.mock('../hooks/useEstimation', () => ({
  useEstimation: (input: { request: Record<string, unknown> }) => {
    captured.request = input.request
    return {
      result: null,
      state: 'idle',
      error: null,
      runEstimate: vi.fn(),
      budgetExceeded: false,
      budgetWarning90: false,
    }
  },
}))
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

beforeEach(() => {
  captured.request = null
  useGraphStore.getState().resetGraph()
  useSceneProfileStore.setState({
    voices: [
      { id: 'sobre', name: 'Sobre', description: '', content: 'Sois sobre.', prebuilt: true },
    ],
    status: 'ready',
  })
  useGraphStore.setState({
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

describe('estimation : la fiche de scène', () => {
  it('emplacement à écrire', () => {
    renderHook(() =>
      useWriteSlotEstimate({ parentNodeId: 'START', choiceIndex: null, outcome: null, speaker: 'PNJ de la fiche' }, '', true),
    )

    expect(captured.request).toMatchObject(SHEET_REQUEST)
    expect(JSON.stringify(captured.request)).not.toContain('Personnage de la colonne')
  })
})
