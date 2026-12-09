/**
 * Stories 20.2 et 20.7 : carte de 360 px par palier (board `Carte`), un port par réponse,
 * clic qui sélectionne sans écrire, carte à valider, entrée sous condition.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ComponentProps, ReactNode } from 'react'
import { ReactFlowProvider } from 'reactflow'
import { TextCardNode } from '../components/graph/nodes/TextCardNode'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { useUiLayoutStore } from '../store/uiLayoutStore'
import { useAuthStore } from '../store/authStore'
import { TEXT_CARD_DRAG_HANDLE_CLASS } from '../utils/textCardLayout'

// `Handle` exige le contexte d'un nœud React Flow : un témoin suffit pour lire ses ids.
vi.mock('reactflow', async (importOriginal) => {
  const mod = await importOriginal<typeof import('reactflow')>()
  return {
    ...mod,
    Handle: ({
      id,
      type,
      children,
      ...rest
    }: {
      id?: string
      type: string
      children?: ReactNode
      'aria-label'?: string
      role?: string
    }) => (
      <i
        data-testid="handle"
        data-handle-type={type}
        data-handle-id={id ?? ''}
        role={rest.role}
        aria-label={rest['aria-label']}
      >
        {children}
      </i>
    ),
  }
})

const longLine = 'Une très longue réplique. '.repeat(93)
const baseData = {
  id: 'START',
  speaker: 'Grish',
  title: 'Ouverture',
  line: longLine,
  choices: [
    { choiceId: 'c0', text: 'Réponse testée entière', test: 'Raison+Artisanat:12', testSuccessNode: 'n1' },
    { text: 'Réponse simple entière', targetNode: 'n2' },
  ],
}

function renderCard(
  selected = false,
  data: Record<string, unknown> = baseData,
  wrapper: { onClick?: () => void; onDoubleClick?: () => void } = {}
) {
  const props = { id: 'START', data, selected } as unknown as ComponentProps<typeof TextCardNode>
  // Le `div` tient la place du nœud React Flow, qui sélectionne au clic et focalise au double-clic.
  return render(
    <ReactFlowProvider>
      <div {...wrapper}>
        <TextCardNode {...props} />
      </div>
    </ReactFlowProvider>
  )
}

const card = () => screen.getByTestId('graph-node-content')
const handleIds = () =>
  screen
    .queryAllByTestId('handle')
    .filter((h) => h.dataset.handleType === 'source')
    .map((h) => h.dataset.handleId)
/** Une réponse testée garde un port unique, vers sa barre de test (20.8 dessinera les issues). */
const EXPECTED_HANDLES = ['choice:c0', 'choice:__idx_1']

describe('TextCardNode (stories 20.2, 20.7)', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({
      nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: baseData }],
      canEditDocument: true,
    })
    useGraphViewStore.setState({ zoomTier: 'write' })
    useUiLayoutStore.setState({ inspectorTab: 'node' })
    useAuthStore.setState({ user: { id: '1', username: 'admin', role: 'admin' } as never })
  })

  it('palier écrire : 360 px, réplique bornée à 12 lignes avec « LIRE TOUT », réponses entières', () => {
    renderCard()
    expect(card().style.width).toBe('360px')
    const line = screen.getByTestId('text-card-line')
    expect(line.style.maxHeight).toBe('273px')
    expect(line.style.overflowY).toBe('hidden')
    expect(line.textContent?.length).toBeGreaterThan(2300)
    expect(screen.getByTestId('text-card-read-all')).toHaveTextContent('▾ LIRE TOUT · CLIC')
    expect(screen.getByTestId('text-card-read-all').style.height).toBe('46px')
    expect(screen.getByText('Réponse testée entière')).toBeInTheDocument()
    expect(screen.getByText('Réponse simple entière')).toBeInTheDocument()
    expect(handleIds()).toEqual(EXPECTED_HANDLES)
  })

  it('réplique courte : ni fondu ni « LIRE TOUT »', () => {
    renderCard(false, { ...baseData, line: 'Bonjour.' })
    expect(screen.queryByTestId('text-card-read-all')).not.toBeInTheDocument()
  })

  it('carte sélectionnée : défilement interne sans fondu, poignée « ⋮⋮ »', () => {
    renderCard(true)
    const line = screen.getByTestId('text-card-line')
    expect(line.style.overflowY).toBe('auto')
    expect(line.className).toContain('nowheel')
    expect(screen.queryByTestId('text-card-read-all')).not.toBeInTheDocument()
    expect(screen.getByTestId('text-card-grip')).toHaveTextContent('⋮⋮')
  })

  it('seul l’en-tête porte la poignée de glisser', () => {
    renderCard()
    expect(screen.getByTestId('text-card-header').className).toContain(TEXT_CARD_DRAG_HANDLE_CLASS)
    expect(card().querySelectorAll(`.${TEXT_CARD_DRAG_HANDLE_CLASS}`)).toHaveLength(1)
    expect(screen.queryByTestId('text-card-grip')).not.toBeInTheDocument()
  })

  it.each(['read', 'situate'] as const)('palier %s : mêmes ids de ports', (tier) => {
    useGraphViewStore.setState({ zoomTier: tier })
    renderCard()
    expect(card().dataset.tier).toBe(tier)
    expect(screen.queryByTestId('text-card-line')).not.toBeInTheDocument()
    expect(handleIds()).toEqual(EXPECTED_HANDLES)
  })

  it('un clic dans le texte n’ouvre aucun champ d’écriture', () => {
    renderCard()
    fireEvent.click(screen.getByTestId('text-card-line'))
    expect(card().querySelector('textarea')).toBeNull()
    expect(useUiLayoutStore.getState().inspectorTab).toBe('node')
    expect(useGraphStore.getState().nodes[0].data.line).toBe(longLine)
  })

  it('réplique vide et réponse vide sont signalées', () => {
    renderCard(false, { ...baseData, line: '', choices: [{ text: '' }] })
    expect(screen.getByTestId('text-card-empty-line')).toHaveTextContent('▲ RÉPLIQUE VIDE')
    expect(screen.getByText('Réponse vide')).toBeInTheDocument()
    expect(screen.getByText('▲ RÉPONSE VIDE')).toBeInTheDocument()
  })

  it.each(['   ', '**'])('réponse « %s » : vide à l’affichage, signalée comme telle à chaque palier', (text) => {
    const data = { ...baseData, choices: [{ text }] }
    const { unmount } = renderCard(false, data)
    expect(screen.getByText('Réponse vide')).toBeInTheDocument()
    expect(screen.getByText('▲ RÉPONSE VIDE')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Réponse 1' })).toBeInTheDocument()
    unmount()

    useGraphViewStore.setState({ zoomTier: 'read' })
    renderCard(false, data)
    expect(screen.getByText('Réponse vide')).toBeInTheDocument()
    expect(screen.getByText('▲')).toBeInTheDocument()
  })

  it('chaque port de réponse porte un nom accessible exposé', () => {
    renderCard()
    expect(screen.getByRole('img', { name: 'Réponse simple entière' })).toBeInTheDocument()
  })

  describe('carte à valider', () => {
    const pending = { ...baseData, status: 'pending', lastGenerationInstructions: 'Plus sec.' }

    it('pied Garder / Régénérer / Rejeter branché sur le store', async () => {
      const acceptNode = vi.fn().mockResolvedValue(undefined)
      const rejectNode = vi.fn().mockResolvedValue(undefined)
      useGraphStore.setState({ acceptNode, rejectNode })
      renderCard(false, pending)

      const footer = screen.getByTestId('text-card-pending-actions')
      const buttons = Array.from(footer.querySelectorAll('button')).map((b) => b.textContent)
      expect(buttons).toEqual(['Garder', 'Régénérer', 'Rejeter'])
      expect((footer.querySelector('button') as HTMLButtonElement).style.height).toBe('26px')

      fireEvent.click(screen.getByRole('button', { name: 'Garder' }))
      await waitFor(() => expect(acceptNode).toHaveBeenCalledWith('START'))
      fireEvent.click(screen.getByRole('button', { name: 'Rejeter' }))
      await waitFor(() => expect(rejectNode).toHaveBeenCalledWith('START'))
    })

    it('Régénérer ouvre la modale de régénération pré-remplie', async () => {
      const regenerateNode = vi.fn().mockResolvedValue(undefined)
      useGraphStore.setState({ regenerateNode })
      renderCard(false, pending)

      fireEvent.click(screen.getByRole('button', { name: 'Régénérer' }))
      const dialog = await screen.findByRole('dialog')
      expect(dialog.querySelector('textarea')?.value).toBe('Plus sec.')
    })

    it('un clic ou un double-clic dans la modale ne remonte pas jusqu’au nœud', async () => {
      useGraphStore.setState({ regenerateNode: vi.fn().mockResolvedValue(undefined) })
      const onClick = vi.fn()
      const onDoubleClick = vi.fn()
      renderCard(false, pending, { onClick, onDoubleClick })
      fireEvent.click(screen.getByRole('button', { name: 'Régénérer' }))
      onClick.mockClear()

      const dialog = await screen.findByRole('dialog')
      const field = dialog.querySelector('textarea') as HTMLTextAreaElement
      fireEvent.click(field)
      fireEvent.doubleClick(field)
      fireEvent.keyDown(field, { key: 'Delete' })
      expect(onClick).not.toHaveBeenCalled()
      expect(onDoubleClick).not.toHaveBeenCalled()
    })

    it('absent sans utilisateur et pour un document en lecture seule', () => {
      useAuthStore.setState({ user: null })
      const { unmount } = renderCard(false, pending)
      expect(screen.queryByTestId('text-card-pending-actions')).not.toBeInTheDocument()
      unmount()

      useAuthStore.setState({ user: { id: '1', username: 'admin', role: 'admin' } as never })
      useGraphStore.setState({ canEditDocument: false })
      renderCard(false, pending)
      expect(screen.queryByTestId('text-card-pending-actions')).not.toBeInTheDocument()
    })

    it('absent pour un invité et pour une carte gardée', () => {
      useAuthStore.setState({ user: { id: 'g', username: 'invité', role: 'guest' } as never })
      const { unmount } = renderCard(false, pending)
      expect(screen.queryByTestId('text-card-pending-actions')).not.toBeInTheDocument()
      unmount()

      useAuthStore.setState({ user: { id: '1', username: 'admin', role: 'admin' } as never })
      renderCard(false, { ...baseData, status: 'accepted' })
      expect(screen.queryByTestId('text-card-pending-actions')).not.toBeInTheDocument()
    })
  })

  it('entrée sous condition : port « ? » et nom accessible en clair', () => {
    renderCard(false, {
      ...baseData,
      visibilityConditions: {
        combinator: 'AND',
        items: [{ kind: 'flag_bool', flagId: 'porte_ouverte', equals: true }],
      },
    })
    const entry = screen.getByRole('img', { name: /^Entrée sous condition : .*porte_ouverte/ })
    expect(entry).toHaveTextContent('?')
    expect(entry.dataset.handleType).toBe('target')
  })

  it('entrée sans condition : port neutre, sans « ? »', () => {
    renderCard()
    const entry = screen
      .getAllByTestId('handle')
      .find((h) => h.dataset.handleType === 'target') as HTMLElement
    expect(entry).not.toHaveTextContent('?')
    expect(entry.getAttribute('aria-label')).toBeNull()
  })
})
