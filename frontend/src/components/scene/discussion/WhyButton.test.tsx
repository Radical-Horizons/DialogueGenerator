/**
 * « Pourquoi ? » (story 20.21) : actif avec génération rattachée, grisé sinon avec sa raison,
 * « ◆ n », ouverture du tiroir sans appel au modèle, absent au téléphone.
 */
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../../api/aiConversations'
import { useAuthStore } from '../../../store/authStore'
import { useDiscussionStore } from '../../../store/discussionStore'
import { useDrawerStore } from '../../../store/drawerStore'
import { useGraphStore } from '../../../store/graphStore'
import { expectInactive } from '../../../testFixtures/inactiveAction'
import { WhyButton } from './WhyButton'

vi.mock('../../../api/aiConversations', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/aiConversations')>()),
  previewAIConversation: vi.fn(),
  createAIConversation: vi.fn(),
  postAIConversationMessage: vi.fn(),
}))

function asWriter() {
  useAuthStore.setState({ isAuthenticated: true, user: { id: 'u', username: 'marc', role: 'writer' } } as never)
}

describe('WhyButton (story 20.21)', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({ documentId: 'forgeron.json', canEditDocument: true })
    useDiscussionStore.getState().reset('forgeron')
    useDrawerStore.getState().setAllowed('discussion', true)
    asWriter()
    vi.mocked(api.previewAIConversation).mockReturnValue(new Promise(() => {}))
  })

  it('absent quand le tiroir n’est pas possible (téléphone)', () => {
    useDrawerStore.getState().setAllowed('discussion', false)
    useDiscussionStore.setState({ generated: new Set(['START']) })
    render(<WhyButton nodeId="START" />)
    expect(screen.queryByTestId('why-button')).toBeNull()
  })

  it('grisé sans génération rattachée, raison montrée au survol et au clic', async () => {
    useDiscussionStore.setState({ generated: new Set() })
    render(<WhyButton nodeId="START" />)
    const button = screen.getByTestId('why-button')
    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(button).toHaveAccessibleDescription(/AUCUNE GÉNÉRATION RATTACHÉE/)
    fireEvent.pointerEnter(button, { pointerType: 'mouse' })
    expect(screen.getByRole('note')).toHaveTextContent('AUCUNE GÉNÉRATION RATTACHÉE')
    fireEvent.pointerLeave(button, { pointerType: 'mouse' })
    expectInactive(button, '19 novembre')
    expect(useDrawerStore.getState().open).toBeNull()
  })

  it('grisé après une trace introuvable dans la session', () => {
    useDiscussionStore.setState({ generated: new Set(['START']), lost: new Set(['START']) })
    render(<WhyButton nodeId="START" />)
    expectInactive(screen.getByTestId('why-button'), 'INTROUVABLE')
  })

  it('actif : ouvre le tiroir sans créer de discussion ni appeler le modèle, « ◆ n »', async () => {
    useDiscussionStore.setState({
      generated: new Set(['START']),
      discussions: {
        START: [
          { id: 'c', subject: { kind: 'dialogue_node', dialogue_id: 'forgeron', node_id: 'START' }, title: '', model_name: '', message_count: 2, created_at: '', updated_at: '' },
        ],
      },
    })
    vi.mocked(api.previewAIConversation).mockClear()
    render(<WhyButton nodeId="START" />)
    expect(screen.getByTestId('why-count')).toHaveTextContent('◆ 1')
    await userEvent.click(screen.getByTestId('why-button'))
    expect(useDrawerStore.getState().open).toEqual({ kind: 'discussion', nodeId: 'START' })
    expect(screen.getByTestId('why-button')).toHaveAttribute('aria-expanded', 'true')
    expect(api.createAIConversation).not.toHaveBeenCalled()
    expect(api.postAIConversationMessage).not.toHaveBeenCalled()
  })

  it('lecteur : actif, ouvre le verrou sans aucun appel', async () => {
    useGraphStore.setState({ canEditDocument: false })
    vi.mocked(api.previewAIConversation).mockClear()
    render(<WhyButton nodeId="START" />)
    await userEvent.click(screen.getByTestId('why-button'))
    expect(useDiscussionStore.getState().lock).toBe('reader')
    expect(api.previewAIConversation).not.toHaveBeenCalled()
  })
})
