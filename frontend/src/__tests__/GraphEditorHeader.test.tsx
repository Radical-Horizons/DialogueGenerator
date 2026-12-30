/** Les commandes du graphe, toutes dans la barre de vue ; une rangée de plus pour la sélection multiple seulement. */
import { act, fireEvent, screen, within } from '@testing-library/react'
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

  const names = (slot: HTMLElement) =>
    within(slot)
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label') ?? button.textContent)
  const cycle = { type: 'cycle_detected', cycle_id: 'c1', message: 'Cycle', severity: 'warning' } as const

  it('vue Graphe : tout tient dans la barre de vue, sans bouton Jouer', () => {
    useGraphStore.setState({ validationErrors: [cycle] })
    const { slot, container } = renderGraphEditorHeader()
    expect(names(slot)).toEqual([
      'Annuler CTRL+Z',
      'Rétablir CTRL+Y',
      'Disposer : choisir la direction',
      'Actions',
      'Qualités',
      'Rechercher',
      'Raccourcis du graphe',
      '1 cycle',
      'TEXTE',
      'TECHNIQUE',
    ])
    expect(container).toBeEmptyDOMElement()
  })

  it('barre moyenne : la touche et le nom du problème cèdent, pas les commandes', () => {
    useGraphStore.setState({ validationErrors: [cycle] })
    const { slot } = renderGraphEditorHeader({}, 980)
    expect(within(slot).queryByText('TOUCHE L')).toBeNull()
    expect(within(slot).getByRole('button', { name: '1 cycle' })).toHaveTextContent(/^1$/)
    expect(within(slot).getByRole('button', { name: 'Qualités' })).toBeInTheDocument()
  })

  it('barre étroite : Rechercher et Qualités passent dans Actions ▾, la lentille se réduit à TECHNIQUE', () => {
    const setShowSearchBar = vi.fn()
    const { slot } = renderGraphEditorHeader(
      { toolbar: makeMockToolbar({ showActionsDropdown: true, setShowSearchBar }) },
      770,
    )
    const bar = within(slot)
    expect(bar.queryByRole('button', { name: /^(Rechercher|Qualités|TEXTE)$/ })).toBeNull()
    const menu = within(bar.getByRole('menu'))
    for (const name of ['Note de qualité', "Vérifier l'export Unity", 'Coût de chaque réplique générée']) {
      expect(menu.getByRole('menuitem', { name })).not.toHaveAttribute('aria-disabled')
    }
    fireEvent.click(menu.getByRole('menuitem', { name: 'Rechercher' }))
    expect(setShowSearchBar).toHaveBeenCalledTimes(1)

    const technical = bar.getByRole('button', { name: 'TECHNIQUE' })
    fireEvent.click(technical)
    expect(technical).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(technical)
    expect(useGraphViewStore.getState().sceneLens).toBe('texte')
  })

  it('sélection multiple : sa rangée sur le canvas, hors de la barre', () => {
    useGraphStore.setState({ selectedNodeIds: ['a'] })
    const { slot } = renderGraphEditorHeader()
    expect(screen.queryByTestId('graph-selection-row')).toBeNull()
    act(() => useGraphStore.setState({ selectedNodeIds: ['a', 'b'] }))
    expect(within(screen.getByTestId('graph-selection-row')).getByText('2 répliques sélectionnées')).toBeInTheDocument()
    expect(within(slot).queryByTestId('graph-selection-row')).toBeNull()
  })

  it('le fil va jusqu’à la réplique sélectionnée ; hors du Graphe, aucun', () => {
    const crumbSlot = document.body.appendChild(document.createElement('div'))
    const nodes = [
      { id: 'START', choices: [{ choiceId: 'c', text: 'Oui', targetNode: 'b' }] },
      { id: 'b', choices: [{ choiceId: 'd', text: 'Fin', targetNode: 'END' }] },
    ]
    useGraphStore.setState({ documentId: 'fil', document: { nodes } })
    const { unmount } = renderGraphEditorHeader({ crumbSlot })
    expect(crumbSlot).toHaveTextContent('START › 01 › 01')
    act(() => useGraphStore.setState({ selectedNodeId: 'b' }))
    expect(within(crumbSlot).getByTestId('graph-path-crumb')).toHaveTextContent(/^START › 01$/)
    unmount()
    renderGraphEditorHeader({ crumbSlot, canvasHidden: true })
    expect(crumbSlot).toBeEmptyDOMElement()
    crumbSlot.remove()
  })

  it('« Jouer » ouvre la vue Jouer', () => {
    const onOpenPlayView = vi.fn()
    renderGraphEditorHeader({ onOpenPlayView, toolbar: makeMockToolbar({ showValidationToolsDropdown: true }) })
    fireEvent.click(screen.getByTestId('btn-dialogue-preview'))
    expect(onOpenPlayView).toHaveBeenCalledTimes(1)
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
        const { slot, unmount } = renderGraphEditorHeader({ toolbar, canvasHidden }, 375)
        const menu = within(slot).getByRole('menu')
        for (const name of ['Nouvelle réplique', 'Générer une réplique']) {
          expectInactive(
            within(menu).getByRole('menuitem', { name }),
            'Le graphe se lit seulement sur téléphone. Écrire depuis le Script.',
          )
        }
        expectInactive(within(menu).getByRole('menuitem', { name: 'Règles de contexte' }), 'Indisponible sur téléphone.')
        expect(within(slot).queryByRole('button', { name: /^(Disposer|Qualités)/ })).toBeNull()
        if (!canvasHidden) {
          expect(within(menu).getByRole('menuitem', { name: 'Rechercher' })).not.toHaveAttribute('aria-disabled')
          expectInactive(within(menu).getByRole('menuitem', { name: 'Note de qualité' }), 'Indisponible sur téléphone.')
        }
        expect(within(slot).getByRole('button', { name: 'Annuler CTRL+Z' })).toBeInTheDocument()
        unmount()
      }
      viewport.setWidth(900)
      const { slot } = renderGraphEditorHeader({ toolbar, canvasHidden: true })
      expect(within(within(slot).getByRole('menu')).getByRole('menuitem', { name: 'Nouvelle réplique' })).not.toHaveAttribute('aria-disabled')
    } finally {
      viewport.restore()
    }
  })

  it('vue Script : ↶ ↷ et Actions ▾ seulement', () => {
    const { slot } = renderGraphEditorHeader({ canvasHidden: true })
    expect(within(slot).queryByRole('group', { name: 'Lentille' })).toBeNull()
    expect(within(slot).getByTestId('btn-undo')).toBeInTheDocument()
    expect(names(slot)).toEqual(['Annuler CTRL+Z', 'Rétablir CTRL+Y', 'Actions'])
  })

  it('invité : chercher et la lentille ; ni menu, ni sélection multiple, ni santé, ni ↶ ↷', () => {
    signInAs('guest')
    useGraphStore.setState({ validationErrors: [cycle] })
    // Même étroite : Actions ▾ lui manque pour recevoir la recherche.
    const { slot } = renderGraphEditorHeader({ canEditGraph: false }, 770)
    expect(within(slot).queryByTestId('btn-undo')).toBeNull()
    expect(names(slot)).toEqual(['Rechercher', 'Raccourcis du graphe', 'TEXTE', 'TECHNIQUE'])
    expect(screen.queryByRole('button', { name: /^(Actions|Qualités|Disposer|Sélection)/ })).toBeNull()
    expect(screen.queryByTestId('graph-health-badge')).toBeNull()
  })
})
