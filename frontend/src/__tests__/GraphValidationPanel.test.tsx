/**
 * Panneau validation : libellés FR36, focus au clic, bouton data.id.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { GraphValidationPanel } from '../components/graph/GraphValidationPanel'
import { useAuthStore } from '../store/authStore'
import { useGraphStore } from '../store/graphStore'
import { theme } from '../theme'

const hoisted = vi.hoisted(() => {
  const focusNodeMock = vi.fn()
  const requestFitViewOnNodeIdsMock = vi.fn()
  const setSelectedNodeMock = vi.fn()
  const syncNodeDocumentIdMock = vi.fn()
  const syncMissingDisplayNamesMock = vi.fn(() => ['n1', 'n2'])
  const batchDeleteNodesMock = vi.fn()
  const validateGraphMock = vi.fn(() => Promise.resolve())
  return {
    focusNodeMock,
    requestFitViewOnNodeIdsMock,
    setSelectedNodeMock,
    syncNodeDocumentIdMock,
    syncMissingDisplayNamesMock,
    batchDeleteNodesMock,
    validateGraphMock,
  }
})

const {
  focusNodeMock,
  requestFitViewOnNodeIdsMock,
  setSelectedNodeMock,
  syncNodeDocumentIdMock,
  syncMissingDisplayNamesMock,
  batchDeleteNodesMock,
  validateGraphMock,
} = hoisted

// Story 20.18 lot C : la suppression passe par le toast d'annulation, qui appelle `batchDeleteNodes`.
vi.mock('../hooks/useNodeRemovalToast', () => ({
  removeNodesWithUndoToast: (ids: string[]) => hoisted.batchDeleteNodesMock(ids),
}))

vi.mock('../store/graphViewStore', () => ({
  useGraphViewStore: Object.assign(vi.fn(), {
    getState: () => ({
      focusNode: focusNodeMock,
      requestFitViewOnNodeIds: requestFitViewOnNodeIdsMock,
    }),
  }),
}))

describe('GraphValidationPanel (FR36)', () => {
  const noopClose = () => {}

  beforeEach(() => {
    vi.clearAllMocks()
    useGraphStore.setState({
      nodes: [{ id: 'O1', position: { x: 0, y: 0 }, data: {} }],
      edges: [],
      selectedNodeIds: [],
      intentionalCycles: [],
      setSelectedNode: setSelectedNodeMock,
      syncNodeDocumentId: syncNodeDocumentIdMock,
      syncMissingDisplayNames: syncMissingDisplayNamesMock,
      pruneMissingDisplayNameErrors: vi.fn(),
      markCycleAsIntentional: vi.fn(),
      unmarkCycleAsIntentional: vi.fn(),
      validateGraph: validateGraphMock,
    })
  })

  it('affiche une seule ligne pour missing_display_name avec le décompte', () => {
    const errors = [
      {
        type: 'missing_display_name',
        node_id: 'n1',
        message: 'Réplique sans titre.',
        severity: 'warning',
      },
      {
        type: 'missing_display_name',
        node_id: 'n2',
        message: 'Réplique sans titre.',
        severity: 'warning',
      },
    ]
    render(
      <GraphValidationPanel
        validationErrors={errors}
        onClose={noopClose}
      />
    )
    expect(screen.getByText(/Répliques sans titre \(2\)/)).toBeTruthy()
    expect(screen.queryByText('Réplique sans titre.')).toBeNull()
    expect(screen.getByRole('button', { name: /Titrer toutes les répliques/ })).toBeTruthy()
  })

  it('invité : les erreurs se lisent, aucune réparation n’est proposée', () => {
    const before = useAuthStore.getState().user
    useAuthStore.setState({ user: { id: 'guest', username: 'invité', role: 'guest', is_active: true } as never })
    try {
      render(
        <GraphValidationPanel
          validationErrors={[
            { type: 'missing_display_name', node_id: 'n1', message: 'Réplique sans titre.', severity: 'warning' },
            { type: 'missing_stable_id', node_id: 'n2', message: '« La rive » : identifiant à réparer.', severity: 'error', target: 'data.id' },
          ]}
          onClose={noopClose}
        />
      )
      expect(screen.getByText(/Répliques sans titre \(1\)/)).toBeTruthy()
      expect(screen.queryByRole('button', { name: /Titrer toutes/ })).toBeNull()
      expect(screen.queryByRole('button', { name: /Réparer l'identifiant/ })).toBeNull()
      expect(screen.getByRole('button', { name: /Éditer la réplique/i })).toBeTruthy()
    } finally {
      useAuthStore.setState({ user: before })
    }
  })

  it('réplique vide : titre du groupe, phrase sans identifiant, bouton Éditer la réplique', () => {
    const errors = [
      {
        type: 'missing_dialogue_text',
        node_id: 'n1',
        message: '« La rive » : ni texte ni réponse.',
        severity: 'error',
      },
    ]
    render(
      <GraphValidationPanel
        validationErrors={errors}
        onClose={noopClose}
      />
    )
    expect(screen.getByText(/Répliques vides \(1\)/)).toBeTruthy()
    expect(screen.getByText('« La rive » : ni texte ni réponse.')).toBeTruthy()
    expect(screen.queryByText(/n1/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Éditer la réplique/i }))
    expect(setSelectedNodeMock).toHaveBeenCalledWith('n1')
    expect(focusNodeMock).toHaveBeenCalledWith('n1')
  })

  it('« Réparer l’identifiant » se décide sur le type, quel que soit le texte', () => {
    const errors = [
      {
        type: 'missing_stable_id',
        node_id: 'n1',
        message: 'Phrase quelconque.',
        severity: 'error',
      },
    ]
    render(
      <GraphValidationPanel
        validationErrors={errors}
        onClose={noopClose}
      />
    )
    const btn = screen.getByRole('button', { name: /^Réparer l'identifiant/ })
    expect(btn).toBeTruthy()
    fireEvent.click(btn)
    expect(syncNodeDocumentIdMock).toHaveBeenCalledWith('n1')
  })

  it('corrige tous les displayName manquants et relance la validation', async () => {
    const errors = [
      {
        type: 'missing_display_name',
        node_id: 'n1',
        message: 'Réplique sans titre.',
        severity: 'warning',
      },
      {
        type: 'missing_display_name',
        node_id: 'n2',
        message: 'Réplique sans titre.',
        severity: 'warning',
      },
    ]
    render(
      <GraphValidationPanel
        validationErrors={errors}
        onClose={noopClose}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Titrer toutes les répliques/ }))
    expect(syncMissingDisplayNamesMock).toHaveBeenCalledWith(['n1', 'n2'])
    await Promise.resolve()
    expect(validateGraphMock).toHaveBeenCalled()
  })

  it('affiche le résumé lore explicite (FR38) et le badge Lore sur l’erreur', () => {
    const errors = [
      {
        type: 'lore_contradiction_explicit',
        node_id: 'N1',
        message: 'Contradiction lore : exemple',
        severity: 'error',
        target: 'AliasX',
        gdd_reference: 'Test › AliasX',
      },
    ]
    render(
      <GraphValidationPanel
        validationErrors={errors}
        loreExplicitSummary="1 contradiction dans 1 nœud"
        onClose={noopClose}
      />
    )
    expect(screen.getByTestId('lore-explicit-summary')).toHaveTextContent(
      '1 contradiction dans 1 nœud'
    )
    expect(screen.getByText('Lore')).toBeTruthy()
    fireEvent.click(screen.getByText(/Contradiction lore : exemple/))
    expect(setSelectedNodeMock).toHaveBeenCalledWith('N1')
    expect(focusNodeMock).toHaveBeenCalledWith('N1')
  })

  it('0 erreur et 0 avertissement : point d’état vert, aucun total qui contredirait la barre d’état', () => {
    render(
      <GraphValidationPanel
        validationErrors={[]}
        loreExplicitSummary="Aucune contradiction lore explicite (1 nœud dialogue analysé)"
        onClose={noopClose}
      />
    )
    const dot = screen.getByTestId('graph-validation-header-dot')
    expect(dot).toHaveAttribute('data-tone', 'success')
    expect(dot).toHaveStyle({ backgroundColor: theme.state.success.color })
    expect(dot.parentElement).toHaveTextContent(/^Vérification du graphe$/)
  })

  it('FR39: Ignorer masque l’avertissement lore révisable et remet le compteur affiché à 0', () => {
    const errors = [
      {
        type: 'lore_potential_ambiguity',
        node_id: 'N1',
        message: 'Ambigu test message',
        severity: 'warning',
        lore_warning_key: 'k-fr39-panel',
      },
    ]
    render(
      <GraphValidationPanel
        validationErrors={errors}
        loreExplicitSummary="Résumé API"
        loreDialogueScopeKey="test-fr39-panel"
        onClose={noopClose}
      />
    )
    expect(screen.getByTestId('lore-potential-display-count').textContent).toMatch(/1 incohérence/)
    fireEvent.click(screen.getByRole('button', { name: /Ignorer/i }))
    expect(screen.getByTestId('lore-potential-display-count').textContent).toMatch(/0 incohérence/)
  })

  it('FR41 : résumé cycles + clic déclenche requestFitViewOnNodeIds', () => {
    useGraphStore.setState({ nodes: [{ id: 'A', position: { x: 0, y: 0 }, data: {} }], edges: [] })
    const warnings = [
      {
        type: 'cycle_detected',
        severity: 'warning',
        message: 'm',
        cycle_id: 'c1',
        cycle_nodes: ['A'],
        cycle_path: 'A → A',
      },
    ]
    render(<GraphValidationPanel validationErrors={warnings} onClose={noopClose} />)
    expect(screen.getByTestId('structural-cycles-summary')).toHaveTextContent(/1 cycle détecté/)
    fireEvent.click(screen.getByTitle('Voir les répliques du cycle'))
    expect(setSelectedNodeMock).toHaveBeenCalledWith('A')
    expect(requestFitViewOnNodeIdsMock).toHaveBeenCalledWith(['A'])
  })

  it('FR40 : résumé topologie visible même si des erreurs structurelles coexistent', () => {
    const mixed = [
      {
        type: 'missing_display_name',
        node_id: 'n1',
        message: 'Réplique sans titre.',
        severity: 'warning',
      },
      {
        type: 'orphan_node',
        node_id: 'O1',
        message: 'Orphelin test',
        severity: 'warning',
      },
    ]
    render(
      <GraphValidationPanel
        validationErrors={mixed}
        onClose={noopClose}
      />
    )
    expect(screen.getByTestId('structural-topology-summary').textContent).toMatch(/1 réplique sans lien entrant/)
  })

  it('FR40 : résumé sans lien entrant + jamais atteinte, et focus sur l’avertissement', () => {
    const errors = [
      {
        type: 'orphan_node',
        node_id: 'O1',
        message: 'Orphelin test',
        severity: 'warning',
      },
      {
        type: 'unreachable_node',
        node_id: 'U1',
        message: 'Inaccessible test',
        severity: 'warning',
      },
    ]
    render(
      <GraphValidationPanel
        validationErrors={errors}
        onClose={noopClose}
      />
    )
    const summary = screen.getByTestId('structural-topology-summary')
    expect(summary.textContent).toMatch(/1 réplique sans lien entrant/)
    expect(summary.textContent).toMatch(/1 réplique jamais atteinte depuis l’ouverture/)
    fireEvent.click(screen.getByText(/Orphelin test/))
    expect(setSelectedNodeMock).toHaveBeenCalledWith('O1')
    expect(focusNodeMock).toHaveBeenCalledWith('O1')
  })

  it('FR40 : bouton supprimer orphelins sélectionnés les retire (toast d’annulation) puis revalide', () => {
    useGraphStore.setState({ selectedNodeIds: ['O1'] })

    render(
      <GraphValidationPanel
        validationErrors={[
          {
            type: 'orphan_node',
            node_id: 'O1',
            message: 'x',
            severity: 'warning',
          },
        ]}
        onClose={noopClose}
      />
    )
    const btn = screen.getByTestId('validation-delete-selected-orphans')
    expect(btn).not.toBeDisabled()
    fireEvent.click(btn)
    expect(batchDeleteNodesMock).toHaveBeenCalledWith(['O1'])
    expect(validateGraphMock).toHaveBeenCalled()
  })

  it('appelle onClose au clic sur la croix', () => {
    const onClose = vi.fn()
    render(
      <GraphValidationPanel
        validationErrors={[]}
        loreExplicitSummary="Résumé"
        onClose={onClose}
      />
    )
    fireEvent.click(screen.getByTestId('validation-panel-close'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
