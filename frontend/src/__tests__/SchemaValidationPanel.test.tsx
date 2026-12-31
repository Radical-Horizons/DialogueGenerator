/**
 * Tests SchemaValidationPanel (FR48 / Story 4.13, FR51).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SchemaValidationPanel } from '../components/graph/SchemaValidationPanel'
import * as unityDialoguesApi from '../api/unityDialogues'

vi.mock('../api/unityDialogues', () => ({
  getUnitySchemaReference: vi.fn(),
}))

const DEFAULT_PROPS = {
  isOpen: true,
  isLoading: false,
  isValid: true,
  issues: [],
  warnings: [],
  failure: null,
  onClose: vi.fn(),
}

describe('SchemaValidationPanel (FR48 / FR51)', () => {
  beforeEach(() => {
    vi.mocked(unityDialoguesApi.getUnitySchemaReference).mockResolvedValue({
      version: '1.2.0',
      source_path: 'docs/resources/dialogue-format.schema.json',
      required_root_fields: ['schemaVersion', 'nodes'],
      sections: [
        {
          name: 'nodes',
          description: 'Nœuds dialogue',
          required_fields: ['id'],
        },
      ],
    })
  })

  it('renders green badge when schema is valid', () => {
    render(<SchemaValidationPanel {...DEFAULT_PROPS} isValid={true} />)

    const badge = screen.getByTestId('schema-status-badge')
    expect(badge.getAttribute('data-valid')).toBe('true')
    expect(screen.getByTestId('schema-valid-label')).toHaveTextContent('La scène peut être exportée vers Unity.')
  })

  it('renders error summary and list when schema is invalid', () => {
    const issues = [
      { code: 'missing_choice_id', message: "Erreur schéma Unity : champ requis 'choiceId' manquant", path: 'nodes.0.choices.0' },
      { code: 'validation_error', message: "Erreur schéma Unity : champ 'line' manquant", path: 'nodes.1.line' },
    ]
    render(
      <SchemaValidationPanel
        {...DEFAULT_PROPS}
        isValid={false}
        issues={issues}
      />
    )

    expect(screen.getByTestId('schema-error-summary')).toHaveTextContent("2 erreurs d'export")
    expect(screen.getAllByTestId('schema-error-item')).toHaveLength(2)
  })

  it('renders warnings section when valid with warnings only', () => {
    render(
      <SchemaValidationPanel
        {...DEFAULT_PROPS}
        isValid={true}
        warnings={[{ code: 'gdd_flag_threshold_exceeded', message: 'Liaisons conversationnelles : 11 (repère GDD ≤ 10).' }]}
      />
    )

    expect(screen.getByTestId('schema-status-badge').getAttribute('data-valid')).toBe('true')
    expect(screen.getByTestId('schema-warning-section')).toBeTruthy()
    expect(screen.queryByTestId('schema-valid-label')).toBeNull()
  })

  it('un avertissement lié à une réplique la nomme et y mène', async () => {
    const onReveal = vi.fn()
    const warning = { code: 'empty_line', message: "Réplique vide : l'écrire ou la supprimer.", node_id: 'node-abc' }
    render(
      <SchemaValidationPanel {...DEFAULT_PROPS} isValid={true} warnings={[warning]} onReveal={onReveal} whereOf={() => 'Le Gué'} />
    )
    await userEvent.setup().click(screen.getByRole('button', { name: `aller à « Le Gué » — ${warning.message}` }))
    expect(onReveal).toHaveBeenCalledWith(warning)
  })

  it('opens schema reference panel and closes it', async () => {
    render(<SchemaValidationPanel {...DEFAULT_PROPS} />)

    fireEvent.click(screen.getByTestId('schema-reference-link'))
    await waitFor(() => {
      expect(screen.getByTestId('unity-schema-reference-panel')).toBeTruthy()
    })
    expect(screen.getByTestId('schema-reference-content')).toBeTruthy()
    expect(screen.getByText(/Version :/)).toBeTruthy()
    expect(screen.getByText('1.2.0')).toBeTruthy()

    fireEvent.click(screen.getByTestId('schema-reference-close-btn'))
    await waitFor(() => {
      expect(screen.queryByTestId('unity-schema-reference-panel')).toBeNull()
    })
    expect(screen.getByTestId('schema-validation-panel')).toBeTruthy()
  })

  it('« aller à » : au clic et au clavier, seulement pour une erreur liée à une réplique', async () => {
    const user = userEvent.setup()
    const onReveal = vi.fn()
    const linked = { code: 'x', message: "Une réponse n'a pas de texte : l'écrire ou la supprimer.", node_id: 'node-abc' }
    render(
      <SchemaValidationPanel
        {...DEFAULT_PROPS}
        isValid={false}
        issues={[linked, { code: 'y', message: 'La scène est vide.' }]}
        onReveal={onReveal}
        whereOf={(issue) => (issue.node_id ? 'Ouverture' : null)}
      />
    )
    expect(screen.getAllByTestId('schema-error-item')[0]).toHaveTextContent('Ouverture')
    const goTo = screen.getByRole('button', { name: `aller à « Ouverture » — ${linked.message}` })
    await user.click(goTo)
    goTo.focus()
    await user.keyboard('{Enter}')
    expect(onReveal.mock.calls).toEqual([[linked], [linked]])
    expect(screen.getAllByRole('button', { name: /^aller à/ })).toHaveLength(1)
  })

  it('panne : la cause et « Réessayer », aucun compte d’erreurs', async () => {
    const onRetry = vi.fn()
    render(
      <SchemaValidationPanel
        {...DEFAULT_PROPS}
        isValid={false}
        failure={{ message: 'Vérification impossible : serveur injoignable.', onRetry }}
      />
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Vérification impossible : serveur injoignable.')
    expect(screen.queryByTestId('schema-status-badge')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(onRetry).toHaveBeenCalledOnce()
  })

  it('renders loading indicator when isLoading is true', () => {
    render(<SchemaValidationPanel {...DEFAULT_PROPS} isLoading={true} />)
    expect(screen.getByTestId('schema-loading-indicator')).toBeTruthy()
    expect(screen.queryByTestId('schema-status-badge')).toBeNull()
  })

  it('renders nothing when isOpen is false', () => {
    const { container } = render(
      <SchemaValidationPanel {...DEFAULT_PROPS} isOpen={false} />
    )
    expect(container.firstChild).toBeNull()
  })
})
