/**
 * L'en-tête du graphe : une rangée d'outils sous la barre de vue, où partent ↶ ↷, Actions ▾ et la
 * lentille (story 20.5, lot A).
 */
import { fireEvent, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectInactive } from '../testFixtures/inactiveAction'
import { useGraphStore } from '../store/graphStore'
import { makeMockToolbar, renderGraphEditorHeader, signInAs } from './graphEditorHeaderTestUtils'
import { SCENE_LENS_STORAGE_KEY, useGraphViewStore } from '../store/graphViewStore'
import { mockViewportWidth } from '../test/mockViewportWidth'

describe('GraphEditorHeader', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    useGraphStore.getState().resetGraph()
    useGraphViewStore.setState({ sceneLens: 'texte' })
  })

  it('rend ↶ ↷ et Actions ▾ dans la barre de vue, une seule fois', () => {
    const setShowActionsDropdown = vi.fn()
    const { slot } = renderGraphEditorHeader({ toolbar: makeMockToolbar({ setShowActionsDropdown }) })
    const bar = within(slot)
    expect(bar.getByRole('button', { name: 'Annuler CTRL+Z' })).toHaveTextContent('↶')
    expect(bar.getByRole('button', { name: 'Rétablir CTRL+Y' })).toHaveTextContent('↷')
    fireEvent.click(bar.getByRole('button', { name: /^Actions/ }))
    expect(setShowActionsDropdown).toHaveBeenCalled()

    expect(screen.getAllByTestId('btn-undo')).toHaveLength(1)
    expect(screen.getAllByTestId('btn-actions-dropdown')).toHaveLength(1)
  })

  it('une rangée d’outils dans l’ordre de la maquette, la santé en dernier, sans état d’enregistrement', () => {
    renderGraphEditorHeader()
    const toolbar = within(screen.getByTestId('graph-editor-toolbar'))
    expect(toolbar.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Nœud',
      'Disposer▾',
      'Jouer',
      'Qualités▾',
      'Rech.',
      '?',
    ])
    expect(
      toolbar.getByText('?').compareDocumentPosition(toolbar.getByTestId('graph-health-badge')) &
        window.Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(screen.queryByTestId('graph-save-status-mono')).toBeNull()
  })

  it('« Jouer » et « Preview scénario » ouvrent la vue Jouer', () => {
    const onOpenPlayView = vi.fn()
    renderGraphEditorHeader({
      onOpenPlayView,
      toolbar: makeMockToolbar({ showValidationToolsDropdown: true }),
    })
    fireEvent.click(screen.getByTestId('btn-scenario-playthrough'))
    expect(onOpenPlayView).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByTestId('btn-dialogue-preview'))
    expect(onOpenPlayView).toHaveBeenCalledTimes(2)
  })

  it('menu Actions ▾ en position fixe : la barre de vue qui défile ne le coupe pas (lot D)', () => {
    const { slot } = renderGraphEditorHeader({ toolbar: makeMockToolbar({ showActionsDropdown: true }) })
    expect(within(slot).getByRole('menu')).toHaveStyle({ position: 'fixed' })
  })

  it('vue Graphe (20.9 lot B) : TEXTE · TECHNIQUE cliquables, aria-pressed suit la lentille, après Actions ▾', () => {
    const { slot } = renderGraphEditorHeader()
    const lens = within(slot).getByRole('group', { name: 'Lentille' })
    const text = within(lens).getByRole('button', { name: 'TEXTE' })
    const technical = within(lens).getByRole('button', { name: 'TECHNIQUE' })
    expect(text).toHaveAttribute('aria-pressed', 'true')
    expect(text).toHaveStyle({ height: '26px' })
    expect(technical).toHaveAttribute('aria-pressed', 'false')
    expect(technical).not.toHaveAttribute('aria-disabled')
    expect(within(lens).getByText('TOUCHE L')).toBeInTheDocument()

    fireEvent.click(technical)
    expect(useGraphViewStore.getState().sceneLens).toBe('technique')
    expect(technical).toHaveAttribute('aria-pressed', 'true')
    expect(text).toHaveAttribute('aria-pressed', 'false')
    expect(window.localStorage.getItem(SCENE_LENS_STORAGE_KEY)).toBe('technique')
    fireEvent.click(text)
    expect(useGraphViewStore.getState().sceneLens).toBe('texte')

    const actions = within(slot).getByRole('button', { name: /^Actions/ })
    expect(actions.compareDocumentPosition(lens) & window.Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // Un espace flexible la cale à droite de la barre.
    expect((lens.previousElementSibling as HTMLElement).style.flex).toMatch(/^1/)
  })

  it('téléphone (20.18 lot A), même depuis le Script : Nouveau, Générer et Disposer coupés ; ↶ ↷ restent', () => {
    const viewport = mockViewportWidth(375)
    const toolbar = makeMockToolbar({ showActionsDropdown: true })
    try {
      for (const canvasHidden of [true, false]) {
        const { slot, unmount } = renderGraphEditorHeader({ toolbar, canvasHidden })
        const menu = within(slot).getByRole('menu')
        for (const name of ['Nouveau nœud', 'Générer nœud']) {
          expectInactive(
            within(menu).getByRole('menuitem', { name }),
            'Le graphe se lit seulement sur téléphone. Écrire depuis le Script.',
          )
        }
        expectInactive(within(menu).getByRole('menuitem', { name: 'Règles de contexte' }), 'Indisponible sur téléphone.')
        expectInactive(screen.getByRole('button', { name: /Auto-layout/ }), 'Le graphe se lit seulement sur téléphone.')
        expectInactive(screen.getByRole('button', { name: 'Qualités' }), 'Indisponible sur téléphone.')
        expect(within(slot).getByRole('button', { name: 'Annuler CTRL+Z' })).toBeInTheDocument()
        unmount()
      }
      viewport.setWidth(900)
      const { slot } = renderGraphEditorHeader({ toolbar, canvasHidden: true })
      expect(within(within(slot).getByRole('menu')).getByRole('menuitem', { name: 'Nouveau nœud' })).not.toHaveAttribute('aria-disabled')
    } finally {
      viewport.restore()
    }
  })

  it('vue Script : pas de lentille, ↶ ↷ et Actions ▾ restent', () => {
    const { slot } = renderGraphEditorHeader({ canvasHidden: true })
    expect(within(slot).queryByRole('group', { name: 'Lentille' })).toBeNull()
    expect(within(slot).getByTestId('btn-undo')).toBeInTheDocument()
    expect(within(slot).getByRole('button', { name: /^Actions/ })).toBeInTheDocument()
  })

  it('invité : chercher et la lentille ; ni menu, ni sélection multiple, ni santé, ni ↶ ↷', () => {
    signInAs('guest')
    const { slot } = renderGraphEditorHeader({ canEditGraph: false })
    expect(within(slot).queryByTestId('btn-undo')).toBeNull()
    expect(within(slot).getByRole('group', { name: 'Lentille' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^(Actions|Qualités|Disposer|Auto-layout|Sélection)/ })).toBeNull()
    expect(screen.queryByTestId('graph-health-badge')).toBeNull()
  })
})
