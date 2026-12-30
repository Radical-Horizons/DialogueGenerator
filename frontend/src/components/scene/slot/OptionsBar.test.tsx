/**
 * Consigne d'une régénération dans la barre des options (Script et carte) : fermée au repos, elle
 * ne change rien ; ouverte, elle est préremplie, chiffrée et envoyée. Store réel, actions espionnées :
 * aucun appel réseau ni LLM.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { OptionsActions } from './OptionsBar'
import { estimateCost } from '../../../api/graph'
import { useAuthStore } from '../../../store/authStore'
import { useGraphStore } from '../../../store/graphStore'
import { useReplyOptions, useWriteSlotStore } from '../../../store/writeSlotStore'
import { generatedKey, variantKey, type ReplyOption } from '../../../store/writeSlot/model'
import { expectInactive } from '../../../testFixtures/inactiveAction'
import { GRAPH_DEFAULT_REPLY_INSTRUCTION } from '../../../utils/sceneSheet'

vi.mock('../../../api/costs', () => ({
  getBudget: vi.fn().mockResolvedValue({ quota: 20, amount: 1, percentage: 5, remaining: 19 }),
}))

vi.mock('../../../api/graph', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/graph')>()),
  estimateCost: vi.fn().mockResolvedValue({
    prompt_tokens: 12000,
    completion_tokens: 500,
    estimated_cost_usd: 0.05,
    estimated_cost_eur: 0.05,
    provider: 'openai',
    model_id: 'gpt-6.1-terra',
  }),
}))

const SCENE = 'forge'
const NODE = 'gen-1'
const VK = variantKey(SCENE, NODE)

const option = (line: string, instructions: string): ReplyOption => ({
  title: '',
  line,
  choices: [],
  instructions,
  costUsd: 0.02,
  durationMs: 9000,
  callId: null,
  received: { line, choices: {} },
})

const streaming = {
  runId: 1,
  kind: 'variant',
  opening: false,
  choiceKey: 'c-a',
  nodeId: NODE,
  replaceIndex: null,
  status: 'streaming',
  dialogueId: SCENE,
  target: { parentNodeId: 'START', choiceIndex: null, outcome: null, speaker: 'Grish' },
  instructions: 'Plus sec.',
  draft: { title: '', line: '', choices: [] },
  trace: '',
  jobId: 'job-1',
} as never

function Bar({ variant }: { variant: 'script' | 'card' }) {
  const reply = useReplyOptions(NODE)
  return reply ? <OptionsActions nodeId={NODE} reply={reply} variant={variant} /> : null
}

const renderBar = (variant: 'script' | 'card' = 'script') =>
  render(
    <MemoryRouter>
      <Bar variant={variant} />
    </MemoryRouter>,
  )

const toggle = () => screen.getByRole('button', { name: 'Consigne' })
const field = () => screen.getByTestId('redo-instructions') as HTMLTextAreaElement
const lastEstimate = () => vi.mocked(estimateCost).mock.calls.at(-1)?.[0]

describe('OptionsActions — consigne de la régénération', () => {
  const real = useWriteSlotStore.getState()
  const variant = vi.fn().mockResolvedValue(true)
  const retryOption = vi.fn().mockResolvedValue(true)

  beforeEach(() => {
    vi.mocked(estimateCost).mockClear()
    variant.mockClear()
    retryOption.mockClear()
    useAuthStore.setState({ isAuthenticated: true, user: { id: 1, username: 'marc', role: 'admin' } as never })
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({
      documentId: SCENE,
      document: { nodes: [] } as never,
      nodes: [
        {
          id: 'START',
          type: 'dialogueNode',
          position: { x: 0, y: 0 },
          data: { id: 'START', speaker: 'Grish', line: 'Bonjour.', choices: [{ choiceId: 'c-a', text: 'Partez.', targetNode: NODE }] },
        },
        {
          id: NODE,
          type: 'dialogueNode',
          position: { x: 400, y: 0 },
          data: { id: NODE, speaker: 'Grish', line: 'Non.', choices: [], status: 'pending' },
        },
      ],
    })
    useWriteSlotStore.getState().reset()
    useWriteSlotStore.setState({
      variant,
      retryOption,
      replies: {
        [generatedKey(SCENE, NODE)]: {
          dialogueId: SCENE,
          nodeId: NODE,
          source: { kind: 'continuation', parentNodeId: 'START', choiceKey: 'c-a', outcome: null, speaker: 'Grish' },
          options: [option('Oui.', GRAPH_DEFAULT_REPLY_INSTRUCTION), option('Non.', 'Plus sec.')],
          shown: 1,
          folded: false,
        },
      },
    })
  })

  afterEach(() => {
    useWriteSlotStore.getState().reset()
    useWriteSlotStore.setState({ variant: real.variant, retryOption: real.retryOption })
    useAuthStore.setState({ isAuthenticated: false, user: null })
  })

  it('fermée au repos : aucun champ, Variante et Réessayer partent comme avant', () => {
    renderBar()
    expect(toggle()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByTestId('redo-instructions')).toBeNull()
    fireEvent.click(screen.getByTestId('reply-option-variant'))
    fireEvent.click(screen.getByTestId('reply-option-retry'))
    expect(variant).toHaveBeenCalledWith(NODE, { expectedTokens: null })
    expect(retryOption).toHaveBeenCalledWith(NODE, { expectedTokens: null })
    expect(useWriteSlotStore.getState().instructions).toEqual({})
  })

  it('ouverte : préremplie par la consigne de l’option, focalisée ; refermée, elle rend le focus', async () => {
    renderBar()
    fireEvent.click(toggle())
    expect(toggle()).toHaveAttribute('aria-expanded', 'true')
    expect(field().value).toBe('Plus sec.')
    expect(field()).toHaveFocus()
    fireEvent.click(toggle())
    expect(screen.queryByTestId('redo-instructions')).toBeNull()
  })

  it('consigne par défaut : le champ s’ouvre vide', () => {
    act(() => useWriteSlotStore.getState().showOption(NODE, 0))
    renderBar()
    fireEvent.click(toggle())
    expect(field().value).toBe('')
  })

  it('l’estimation suit la consigne tapée', async () => {
    renderBar()
    await waitFor(() => expect(lastEstimate()?.user_instructions).toContain('Plus sec.'), { timeout: 3000 })
    fireEvent.click(toggle())
    fireEvent.change(field(), { target: { value: 'Il ment, et cela se voit.' } })
    await waitFor(() => expect(lastEstimate()?.user_instructions).toContain('Il ment, et cela se voit.'), { timeout: 3000 })
    expect(lastEstimate()?.user_instructions).not.toContain('Plus sec.')
    await waitFor(() => expect(screen.getByTestId('reply-options-footer')).toHaveTextContent('0,05'))
  })

  it('CTRL+↵ dans le champ : une variante, une seule par appui', async () => {
    renderBar()
    fireEvent.click(toggle())
    fireEvent.keyDown(field(), { key: 'Enter', ctrlKey: true })
    fireEvent.keyDown(field(), { key: 'Enter', ctrlKey: true, repeat: true })
    expect(variant).toHaveBeenCalledTimes(1)
  })

  it('Script, ÉCHAP dans le champ : il se referme, les options ne se replient pas', () => {
    const outer = vi.fn()
    render(
      <MemoryRouter>
        <div onKeyDown={outer}>
          <Bar variant="script" />
        </div>
      </MemoryRouter>,
    )
    fireEvent.click(toggle())
    fireEvent.keyDown(field(), { key: 'Escape' })
    expect(screen.queryByTestId('redo-instructions')).toBeNull()
    expect(toggle()).toHaveFocus()
    expect(outer).not.toHaveBeenCalled()
  })

  it('variante en écriture : ni champ ni bouton actif, la saisie reste pour un nouvel essai', () => {
    renderBar()
    fireEvent.click(toggle())
    act(() => useWriteSlotStore.setState({ generations: { [VK]: streaming } }))
    expect(screen.queryByTestId('redo-instructions')).toBeNull()
    expect(toggle()).toBeDisabled()
    expect(useWriteSlotStore.getState().instructions[VK]).toBe('Plus sec.')
  })

  it('variante en écriture : Réessayer et Variante disent pourquoi elles attendent', () => {
    renderBar()
    act(() => useWriteSlotStore.setState({ generations: { [VK]: streaming } }))
    expectInactive(screen.getByTestId('reply-option-retry'), "Une variante s'écrit déjà.")
    expectInactive(screen.getByTestId('reply-option-variant'), "Une variante s'écrit déjà.")
    expect(retryOption).not.toHaveBeenCalled()
    expect(variant).not.toHaveBeenCalled()
  })

  it('budget atteint : Réessayer dit pourquoi ; la raison de Variante se lit déjà dessous', () => {
    act(() => useWriteSlotStore.setState({ reachedBudget: { quota: 20 } as never }))
    renderBar()
    expectInactive(screen.getByTestId('reply-option-retry'), 'Budget mensuel atteint.')
    expect(retryOption).not.toHaveBeenCalled()
    expect(screen.getByTestId('reply-option-variant')).toBeDisabled()
    expect(screen.getByTestId('reply-option-variant')).toHaveAccessibleDescription('PLAFOND ATTEINT')
  })

  it('Script, CTRL+↵ : le champ parti avec le job rend le focus au bloc, où ÉCHAP interrompt', async () => {
    variant.mockImplementationOnce(async () => {
      useWriteSlotStore.setState({ generations: { [VK]: streaming } })
      return true
    })
    render(
      <MemoryRouter>
        <article data-field-chain="" tabIndex={-1}>
          <Bar variant="script" />
        </article>
      </MemoryRouter>,
    )
    fireEvent.click(toggle())
    fireEvent.keyDown(field(), { key: 'Enter', ctrlKey: true })
    await waitFor(() => expect(screen.getByRole('article')).toHaveFocus())
    expect(screen.queryByTestId('redo-instructions')).toBeNull()
  })

  it('refus du serveur (429 sous le plafond) : la raison s’affiche sous les boutons', () => {
    renderBar()
    act(() => useWriteSlotStore.setState({ blocked: { [VK]: 'Le coût estimé dépasse le budget.' } }))
    expect(screen.getByTestId('redo-refusal')).toHaveTextContent('Le coût estimé dépasse le budget.')
  })

  it('carte : estimation seulement champ ouvert ; bouton hors de l’ordre de TAB, dans la chaîne', async () => {
    renderBar('card')
    expect(toggle()).toHaveAttribute('tabindex', '-1')
    expect(toggle()).toHaveAttribute('data-chain-stop')
    expect(estimateCost).not.toHaveBeenCalled()
    fireEvent.click(toggle())
    await waitFor(() => expect(screen.getByTestId('redo-estimate')).toHaveTextContent('0,05'), { timeout: 3000 })
    expect(field().closest('[data-chain-stop]')).not.toBeNull()
  })
})
