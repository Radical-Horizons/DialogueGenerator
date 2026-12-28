/**
 * Tiroir Discussion (story 20.21, board `Discussion`) : les 8 états du board, CTRL+↵, verrou du
 * champ pendant le tour, ÉCHAP.
 */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Node } from 'reactflow'
import * as api from '../../../api/aiConversations'
import type { AIConversation } from '../../../api/aiConversations'
import { useDiscussionStore } from '../../../store/discussionStore'
import { useDrawerStore } from '../../../store/drawerStore'
import { useGraphStore } from '../../../store/graphStore'
import { SAMPLE_SCENE_ID } from '../../../utils/sampleScene'
import { DiscussionDrawer } from './DiscussionDrawer'

vi.mock('../../../api/aiConversations', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/aiConversations')>()),
  previewAIConversation: vi.fn(),
  createAIConversation: vi.fn(),
  postAIConversationMessage: vi.fn(),
  estimateAIConversationTurn: vi.fn(),
}))

const generation = {
  output_text: '{}',
  output_line: '*Il pose l’outil.* Je répare la caravane.',
  reasoning_summary: null as string | null,
  model_name: 'gpt-6.2-sol',
  generated_at: new Date().toISOString(),
  request_id: 'r',
  call_id: 'c1',
  option_rank: 1 as number | null,
  option_count: 4 as number | null,
}

const estimate = { model_name: 'gpt-6.2-sol', prompt_tokens: 12000, completion_tokens: 1000, estimated_cost_usd: 0.03, estimated_cost_eur: 0.0276 }

const msg = (position: number, role: 'user' | 'assistant', content: string) => ({
  id: `m${position}`,
  position,
  role,
  content,
  reasoning_summary: null,
  llm_call_id: null,
  model_name: role === 'assistant' ? 'gpt-6.2-sol' : null,
  cost_usd: role === 'assistant' ? 0.004 : null,
  created_at: '2026-12-17T11:31:00Z',
})

const conversation = (messages = [msg(0, 'user', 'Pourquoi ?'), msg(1, 'assistant', 'Je relis le contexte.')]): AIConversation => ({
  id: 'conv',
  subject: { kind: 'dialogue_node', dialogue_id: 'forgeron', node_id: 'START' },
  title: 'Garde',
  model_name: 'gpt-6.2-sol',
  generation: { ...generation, reasoning_summary: 'Keep the craft vocabulary.' },
  messages,
  created_at: '2026-12-17T11:30:00Z',
  updated_at: '2026-12-17T11:31:00Z',
  max_messages: 40,
})

function setup(state: Partial<ReturnType<typeof useDiscussionStore.getState>>) {
  const node: Node = {
    id: 'START',
    type: 'dialogueNode',
    position: { x: 0, y: 0 },
    data: { id: 'START', speaker: 'Grish', title: 'Réussite', line: '*Il pose l’outil.* Je répare toute la caravane.', choices: [] },
  }
  useGraphStore.setState({ documentId: 'forgeron.json', nodes: [node], document: { nodes: [] } as never })
  useDiscussionStore.getState().reset('forgeron')
  useDrawerStore.getState().setAllowed('discussion', true)
  useDrawerStore.getState().openDrawer({ kind: 'discussion', nodeId: 'START' })
  useDiscussionStore.setState(state)
  const onClose = vi.fn()
  render(
    <MemoryRouter>
      <DiscussionDrawer onClose={onClose} />
    </MemoryRouter>,
  )
  return { onClose }
}

const premier = () => ({ preview: { generation, maxMessages: 40 }, previewState: 'ready' as const, estimate })

describe('DiscussionDrawer (story 20.21)', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    vi.clearAllMocks()
    vi.mocked(api.estimateAIConversationTurn).mockResolvedValue(estimate)
    vi.mocked(api.previewAIConversation).mockResolvedValue({ generation, estimate, max_messages: 40 })
  })

  it('premier : diff déplié, option, pas de résumé, suggestions, 0 / 40, estimation en €', () => {
    setup(premier())
    expect(screen.getByRole('heading', { name: 'Pourquoi cette réplique ?' })).toBeInTheDocument()
    expect(screen.getByTestId('discussion-subline')).toHaveTextContent(/GRISH · RÉUSSITE · GÉNÉRÉE À \d\d:\d\d/)
    expect(screen.getByTestId('discussion-trace')).toHaveTextContent('OPTION 1 SUR 4 · COMPARÉE À L’ACTUELLE')
    expect(screen.getByTestId('discussion-diff-counts')).toHaveTextContent('−0 · +1 MOTS DEPUIS')
    expect(screen.getByTestId('line-diff')).toBeInTheDocument()
    expect(screen.getByText('PAS DE RÉSUMÉ DE RÉFLEXION')).toBeInTheDocument()
    expect(screen.getByText(/ses explications sont une reconstruction/)).toBeInTheDocument()
    expect(screen.getByTestId('discussion-empty')).toHaveTextContent('Qu’est-ce qui vient des fiches ?')
    expect(screen.getByTestId('discussion-count')).toHaveTextContent('0 / 40 MESSAGES')
    expect(screen.getByTestId('discussion-cost')).toHaveTextContent('≈ 13 000 TOKENS · ≈ 0,03 €')
  })

  it('conversation : résumé déplié (en anglais), messages avec heure et coût en $', () => {
    setup({ conversation: conversation(), conversationState: 'ready', estimate })
    expect(screen.getByText('Keep the craft vocabulary.')).toHaveAttribute('lang', 'en')
    expect(screen.getByText('OPENAI · EN ANGLAIS')).toBeInTheDocument()
    expect(screen.getByTestId('discussion-question')).toHaveTextContent('VOUS')
    expect(screen.getByTestId('discussion-answer')).toHaveTextContent('0,004 $')
    expect(screen.getByTestId('discussion-count')).toHaveTextContent('2 / 40 MESSAGES')
    expect(screen.getByTestId('discussion-new')).toBeInTheDocument()
    expect(screen.queryByTestId('discussion-empty')).toBeNull()
  })

  it('lecture : verrou « SCÈNE PARTAGÉE », sans lien', () => {
    setup({ lock: 'reader' })
    expect(screen.getByTestId('discussion-lock')).toHaveTextContent('LECTURE SEULE · SCÈNE PARTAGÉE')
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.queryByTestId('discussion-field')).toBeNull()
  })

  it('exemple : aucun droit à demander à quelqu’un, la copie est la solution', () => {
    setup({ lock: 'reader' })
    act(() => useGraphStore.setState({ documentId: SAMPLE_SCENE_ID }))
    const lock = screen.getByTestId('discussion-lock')
    expect(lock).toHaveTextContent("LECTURE SEULE · SCÈNE D'EXEMPLE")
    expect(lock).toHaveTextContent('Copier la scène pour la modifier et générer des répliques.')
    expect(lock).not.toHaveTextContent('partagé')
  })

  it('budget : bandeau, champ verrouillé, bloqué avant l’appel', () => {
    setup({ conversation: conversation(), budgetBlocked: true, budgetQuota: 20, draft: 'Et ensuite ?' })
    expect(screen.getByTestId('budget-reached')).toHaveTextContent('BUDGET MENSUEL ATTEINT')
    const field = screen.getByTestId('discussion-field')
    expect(field).toHaveAttribute('readonly')
    expect(field).toHaveValue('Et ensuite ?')
    expect(screen.getByTestId('discussion-cost')).toHaveTextContent('BLOQUÉ AVANT L’APPEL')
    fireEvent.click(screen.getByTestId('discussion-send'))
    expect(api.postAIConversationMessage).not.toHaveBeenCalled()
  })

  it('plein : limite atteinte et « Nouvelle discussion »', () => {
    const messages = Array.from({ length: 40 }, (_, i) => msg(i, i % 2 ? 'assistant' : 'user', `m${i}`))
    setup({ conversation: conversation(messages), full: true })
    expect(screen.getByTestId('discussion-full')).toHaveTextContent('LIMITE ATTEINTE · 40 / 40 MESSAGES')
    expect(screen.getByTestId('discussion-field')).toHaveAttribute('placeholder', 'Limite atteinte : envoi impossible')
    expect(screen.getByTestId('discussion-cost')).toHaveTextContent('AUCUN NOUVEAU TOUR ICI')
    const buttons = screen.getAllByRole('button', { name: 'Nouvelle discussion' })
    expect(buttons).toHaveLength(2)
    fireEvent.click(buttons[1])
    expect(api.previewAIConversation).toHaveBeenCalled()
  })

  it('erreur : sa cause, question remise, « Réessayer »', () => {
    setup({ conversation: conversation(), turnError: 'Le modèle a refusé la demande.', draft: 'Pourquoi finir ainsi ?' })
    expect(screen.getByTestId('discussion-error')).toHaveTextContent(/PAS DE RÉPONSE.*Le modèle a refusé la demande\..*remise dans le champ/)
    expect(screen.getByTestId('discussion-field')).toHaveValue('Pourquoi finir ainsi ?')
    expect(screen.getByTestId('discussion-send')).toHaveTextContent('Réessayer')
  })

  it('sans génération : message du serveur, rien à envoyer', () => {
    setup({ previewState: 'error', previewError: 'Aucune génération rejouable pour cette réplique.' })
    expect(screen.getByTestId('discussion-preview-error')).toHaveTextContent('Aucune génération rejouable')
    expect(screen.queryByTestId('discussion-field')).toBeNull()
  })

  it('trace partie à la création (404 après l’aperçu) : message du serveur, champ verrouillé', () => {
    setup({
      ...premier(),
      previewState: 'error',
      previewError: 'La génération de cette réplique n’est plus rejouable.',
      draft: 'Pourquoi ?',
    })
    expect(screen.getByTestId('discussion-preview-error')).toHaveTextContent('n’est plus rejouable')
    expect(screen.getByTestId('discussion-field')).toHaveAttribute('readonly')
    fireEvent.click(screen.getByTestId('discussion-send'))
    expect(api.createAIConversation).not.toHaveBeenCalled()
  })

  it('CTRL+↵ envoie ; pendant le tour, champ et bouton verrouillés', () => {
    setup(premier())
    vi.mocked(api.createAIConversation).mockReturnValue(new Promise(() => {}))
    const field = screen.getByTestId('discussion-field')
    fireEvent.change(field, { target: { value: 'Pourquoi « caravane » ?' } })
    fireEvent.keyDown(field, { key: 'Enter', ctrlKey: true })
    expect(api.createAIConversation).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('discussion-field')).toHaveAttribute('readonly')
    expect(screen.getByTestId('discussion-send')).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByTestId('discussion-pending')).toHaveTextContent('RÉPOND…')
    expect(screen.getByTestId('discussion-cost')).toHaveTextContent('CHAMP VERROUILLÉ JUSQU’À LA RÉPONSE')
    fireEvent.keyDown(screen.getByTestId('discussion-field'), { key: 'Enter', ctrlKey: true })
    expect(api.createAIConversation).toHaveBeenCalledTimes(1)
  })

  it('ÉCHAP ferme le tiroir', () => {
    const { onClose } = setup(premier())
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })

  describe('intention déclarée (story 20.23)', () => {
    const INTENTION = 'Accepter la condition du joueur et la relier à la fiche de Grish.'

    it('aperçu : bloc en tête, avant « Ce qui a été généré »', () => {
      setup({ ...premier(), preview: { generation: { ...generation, intention: INTENTION }, maxMessages: 40 } })
      const block = screen.getByTestId('discussion-intention')
      expect(block).toHaveTextContent('INTENTION DÉCLARÉE À LA GÉNÉRATION')
      expect(block).toHaveTextContent(INTENTION)
      expect(block.compareDocumentPosition(screen.getByTestId('discussion-trace')) & globalThis.Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it('conversation : le bloc vient de la génération de la conversation', () => {
      const withIntention = conversation()
      withIntention.generation = { ...withIntention.generation, intention: INTENTION }
      setup({ conversation: withIntention, conversationState: 'ready', estimate })
      expect(screen.getByTestId('discussion-intention')).toHaveTextContent(INTENTION)
    })

    it('sans intention (nulle, vide ou absente) : rien n’apparaît', () => {
      setup({ ...premier(), preview: { generation: { ...generation, intention: '   ' }, maxMessages: 40 } })
      expect(screen.queryByTestId('discussion-intention')).toBeNull()
      expect(screen.queryByText('INTENTION DÉCLARÉE À LA GÉNÉRATION')).toBeNull()
      expect(screen.getByTestId('discussion-trace')).toBeInTheDocument()
    })
  })
})
