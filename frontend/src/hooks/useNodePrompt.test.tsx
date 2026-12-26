/**
 * « Voir le prompt » : prompt envoyé lu au serveur sous l'appel de l'option affichée, sinon
 * reconstruit et dit comme tel ; entrée offerte selon le compte et la génération connue.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useNodePrompt, useNodePromptAvailability } from './useNodePrompt'
import { getNodePrompt } from '../api/graph'
import { useAuthStore } from '../store/authStore'
import { useDiscussionStore } from '../store/discussionStore'
import { useEditJournalStore } from '../store/editJournalStore'
import { useGraphStore } from '../store/graphStore'
import { useWriteSlotStore } from '../store/writeSlotStore'
import { generatedKey, type ReplyOption } from '../store/writeSlot/model'

vi.mock('../api/graph', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/graph')>()),
  getNodePrompt: vi.fn(),
}))

const SCENE = 'forge.json'

const option = (line: string, extra: Partial<ReplyOption> = {}): ReplyOption => ({
  title: '',
  line,
  choices: [],
  instructions: '',
  costUsd: 0.02,
  durationMs: 9000,
  callId: 'call-1',
  received: { line, choices: {} },
  ...extra,
})

function showOptions(options: ReplyOption[], shown: number) {
  useWriteSlotStore.setState({
    replies: {
      [generatedKey(SCENE, 'gen-1')]: {
        dialogueId: SCENE,
        nodeId: 'gen-1',
        source: { kind: 'continuation', parentNodeId: 'START', choiceKey: 'c-a', outcome: null, speaker: 'Grish' },
        options,
        shown,
        folded: false,
      },
    },
  })
}

const sent = (raw_prompt: string) => ({
  raw_prompt,
  prompt_tokens: 12000,
  completion_tokens: 300,
  timestamp: '2026-12-24T10:00:00Z',
  is_historical: true,
  message: 'Prompt historique - contexte GDD depuis modifié',
})

const settled = async (nodeId = 'gen-1') => {
  const { result } = renderHook(() => useNodePrompt(nodeId))
  expect(result.current.isLoading).toBe(true)
  await waitFor(() => expect(result.current.isLoading).toBe(false))
  return result.current
}

beforeEach(() => {
  vi.mocked(getNodePrompt).mockReset()
  useGraphStore.getState().resetGraph()
  useGraphStore.setState({
    documentId: SCENE,
    canEditDocument: true,
    nodes: [
      {
        id: 'START',
        type: 'dialogueNode',
        position: { x: 0, y: 0 },
        data: { id: 'START', speaker: 'Grish', line: 'Bonjour.', choices: [{ choiceId: 'c-a', text: 'Partez.', targetNode: 'gen-1' }] },
      },
      { id: 'gen-1', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { id: 'gen-1', speaker: 'Grish', line: 'Non.', choices: [] } },
    ],
  })
  useWriteSlotStore.getState().reset()
  useEditJournalStore.getState().reset()
  useDiscussionStore.getState().reset('forge')
  useAuthStore.setState({ isAuthenticated: true, user: { id: 1, username: 'marc', role: 'admin' } as never })
})

afterEach(() => {
  useWriteSlotStore.getState().reset()
  useEditJournalStore.getState().reset()
  useAuthStore.setState({ isAuthenticated: false, user: null })
})

describe('useNodePrompt', () => {
  it('prompt enregistré : celui du serveur, sans avertissement', async () => {
    vi.mocked(getNodePrompt).mockResolvedValue(sent('Prompt entier'))
    const state = await settled()
    expect(getNodePrompt).toHaveBeenCalledWith('forge', 'gen-1', undefined)
    expect(state.data).toMatchObject({ raw_prompt: 'Prompt entier', is_historical: true, message: null })
  })

  it('options : l’appel de celle affichée, jamais le plus récent de la réplique', async () => {
    vi.mocked(getNodePrompt).mockResolvedValue(sent('Prompt de l’option'))
    const options = [option('Oui.'), option('Non.', { callId: 'call-2' })]
    showOptions(options, 1)
    await settled()
    expect(getNodePrompt).toHaveBeenLastCalledWith('forge', 'gen-1', 'call-2')
    showOptions(options, 0)
    await settled()
    expect(getNodePrompt).toHaveBeenLastCalledWith('forge', 'gen-1', 'call-1')
  })

  it('texte d’avant une régénération : l’appel rangé sous la réplique', async () => {
    vi.mocked(getNodePrompt).mockResolvedValue(sent('Prompt d’avant'))
    showOptions([option('Oui.', { callId: null, seed: true }), option('Non.', { callId: 'call-2' })], 0)
    await settled()
    expect(getNodePrompt).toHaveBeenCalledWith('forge', 'gen-1', undefined)
  })

  it('option sans appel enregistré : aucun autre prompt n’est pris pour le sien, il est reconstruit avec sa consigne', async () => {
    showOptions([option('Oui.'), option('Non.', { callId: null, instructions: 'Plus sec.' })], 1)
    const state = await settled()
    expect(getNodePrompt).not.toHaveBeenCalled()
    expect(state.data?.is_historical).toBe(false)
    expect(state.data?.raw_prompt).toContain('PJ: Partez.')
    expect(state.data?.raw_prompt).toContain('Plus sec.')
    expect(state.data?.message).toMatch(/pas le texte envoyé/)
  })

  it('rien au serveur : la reconstruction locale, dite comme telle', async () => {
    vi.mocked(getNodePrompt).mockResolvedValue({ raw_prompt: 'serveur', is_historical: false, message: 'Prompt reconstruit' })
    const state = await settled()
    expect(state.data?.raw_prompt).toContain('PJ: Partez.')
    expect(state.data?.is_historical).toBe(false)
    expect(state.data?.message).toMatch(/Aucun prompt enregistré/)
  })

  it('serveur injoignable : reconstruction, et la raison', async () => {
    vi.mocked(getNodePrompt).mockRejectedValue(new Error('réseau'))
    const state = await settled()
    expect(state.data?.is_historical).toBe(false)
    expect(state.data?.message).toMatch(/n’a pas pu être lu/)
  })

  it('réplique partie : une erreur, pas une fenêtre vide', async () => {
    vi.mocked(getNodePrompt).mockRejectedValue({ response: { status: 404 } })
    const state = await settled('inconnue')
    expect(state.data).toBeNull()
    expect(state.error).toBeTruthy()
  })
})

describe('useNodePromptAvailability', () => {
  const availability = () => renderHook(() => useNodePromptAvailability('gen-1')).result.current

  it('invité : absente', () => {
    useAuthStore.setState({ user: { id: 2, username: 'invite', role: 'guest' } as never })
    showOptions([option('Non.')], 0)
    expect(availability()).toBe('absent')
  })

  it('historique lu, aucune génération : « none »', () => {
    useDiscussionStore.getState().setGenerated('forge', new Set(['START']))
    expect(availability()).toBe('none')
  })

  it('historique non lu (lecteur) ou d’un autre dialogue : offerte, la fenêtre dira ce qu’il en est', () => {
    expect(availability()).toBe('available')
    useDiscussionStore.getState().reset('autre')
    useDiscussionStore.getState().setGenerated('autre', new Set())
    expect(availability()).toBe('available')
  })

  it('génération connue de l’historique, des options ou des versions : offerte', () => {
    useDiscussionStore.getState().setGenerated('forge', new Set(['gen-1']))
    expect(availability()).toBe('available')
    useDiscussionStore.getState().setGenerated('forge', new Set())
    expect(availability()).toBe('none')
    showOptions([option('Non.')], 0)
    expect(availability()).toBe('available')
    useWriteSlotStore.getState().reset()
    useEditJournalStore.setState({
      dialogueId: SCENE,
      status: 'ready',
      entries: { 'gen-1': { versions: [{ id: 'v', at: '2026-12-24T10:00:00Z', by: 'llm', kind: 'generee', text: 'Non.' }] } },
    })
    expect(availability()).toBe('available')
  })
})
