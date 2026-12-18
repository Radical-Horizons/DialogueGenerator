/**
 * Story 20.5, lot A — l'en-tête du graphe dans l'enveloppe d'une scène : ↶ ↷ et Actions ▾
 * partent dans la barre de vue ; ni titre, ni retour, ni état d'enregistrement (barre d'état).
 * Hors scène, le lien « OUVRIR DANS LA SCÈNE ».
 */
import { fireEvent, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useGraphStore } from '../store/graphStore'
import { makeMockToolbar, renderGraphEditorHeader } from './graphEditorHeaderTestUtils'
import { SCENE_LENS_STORAGE_KEY, useGraphViewStore } from '../store/graphViewStore'
import { mockViewportWidth } from '../test/mockViewportWidth'

describe('GraphEditorHeader — mode scène (20.5)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({ lastSavedAt: Date.now() })
    useGraphViewStore.setState({ sceneLens: 'texte' })
  })

  function renderInScene(canEditGraph = true, canvasHidden = false) {
    const slot = document.createElement('div')
    slot.setAttribute('data-testid', 'view-bar-slot')
    document.body.appendChild(slot)
    const setShowActionsDropdown = vi.fn()
    const toolbar = makeMockToolbar({ setShowActionsDropdown })
    const utils = renderGraphEditorHeader({
      narrow: false,
      toolbar,
      activeDialogueFilename: 'forgeron.json',
      canEditGraph,
      canOpenGraphActions: true,
      scene: { viewBarSlot: slot, canvasHidden },
    })
    return { ...utils, slot, setShowActionsDropdown }
  }

  it('rend ↶ ↷ et Actions ▾ dans la barre de vue, une seule fois', () => {
    const { slot, setShowActionsDropdown } = renderInScene()
    const bar = within(slot)
    expect(bar.getByRole('button', { name: 'Annuler CTRL+Z' })).toBeInTheDocument()
    expect(bar.getByRole('button', { name: 'Rétablir CTRL+Y' })).toBeInTheDocument()
    const actions = bar.getByRole('button', { name: /^Actions/ })
    fireEvent.click(actions)
    expect(setShowActionsDropdown).toHaveBeenCalled()

    expect(screen.getAllByTestId('btn-undo')).toHaveLength(1)
    expect(screen.getAllByTestId('btn-actions-dropdown')).toHaveLength(1)
    slot.remove()
  })

  it('ne rend ni titre, ni compteurs, ni état d’enregistrement, ni lien vers la scène', () => {
    const { slot } = renderInScene()
    expect(screen.queryByTestId('graph-toolbar-top-left')).toBeNull()
    expect(screen.queryByTestId('graph-toolbar-counts')).toBeNull()
    expect(screen.queryByTestId('graph-save-status-mono')).toBeNull()
    expect(screen.queryByTestId('graph-open-in-scene')).toBeNull()
    expect(screen.queryByTestId('scenes-home-link')).toBeNull()
    // Les outils absents du board restent dans une rangée sous la barre de vue.
    expect(screen.getByTestId('graph-editor-toolbar-tools')).toBeInTheDocument()
    slot.remove()
  })

  it('menu Actions ▾ en position fixe : la barre de vue qui défile ne le coupe pas (lot D)', () => {
    const slot = document.createElement('div')
    document.body.appendChild(slot)
    renderGraphEditorHeader({
      narrow: false,
      toolbar: makeMockToolbar({ showActionsDropdown: true }),
      activeDialogueFilename: 'forgeron.json',
      canEditGraph: true,
      canOpenGraphActions: true,
      scene: { viewBarSlot: slot },
    })
    expect(within(slot).getByRole('menu')).toHaveStyle({ position: 'fixed' })
    slot.remove()
  })

  it('vue Graphe (20.9 lot B) : TEXTE · TECHNIQUE cliquables, aria-pressed suit la lentille, après Actions ▾', () => {
    const { slot } = renderInScene()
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
    slot.remove()
  })

  it('téléphone (20.18 lot A), même depuis le Script : Nouveau, Générer et Disposer coupés ; ↶ ↷ restent', () => {
    const viewport = mockViewportWidth(375)
    try {
      for (const canvasHidden of [true, false]) {
        const slot = document.createElement('div')
        document.body.appendChild(slot)
        const { unmount } = renderGraphEditorHeader({
          narrow: false,
          toolbar: makeMockToolbar({ showActionsDropdown: true }),
          activeDialogueFilename: 'forgeron.json',
          canEditGraph: true,
          canOpenGraphActions: true,
          scene: { viewBarSlot: slot, canvasHidden },
        })
        const menu = within(slot).getByRole('menu')
        expect(within(menu).getByRole('menuitem', { name: 'Nouveau nœud' })).toBeDisabled()
        expect(within(menu).getByRole('menuitem', { name: 'Générer nœud' })).toBeDisabled()
        expect(screen.getByRole('button', { name: /Auto-layout/ })).toBeDisabled()
        expect(within(slot).getByRole('button', { name: 'Annuler CTRL+Z' })).toBeInTheDocument()
        unmount()
        slot.remove()
      }
      viewport.setWidth(900)
      const slot = document.createElement('div')
      document.body.appendChild(slot)
      renderGraphEditorHeader({
        narrow: false,
        toolbar: makeMockToolbar({ showActionsDropdown: true }),
        activeDialogueFilename: 'forgeron.json',
        canEditGraph: true,
        canOpenGraphActions: true,
        scene: { viewBarSlot: slot, canvasHidden: true },
      })
      expect(within(within(slot).getByRole('menu')).getByRole('menuitem', { name: 'Nouveau nœud' })).toBeEnabled()
      slot.remove()
    } finally {
      viewport.restore()
    }
  })

  it('vue Script : pas de lentille, ↶ ↷ et Actions ▾ restent', () => {
    const { slot } = renderInScene(true, true)
    expect(within(slot).queryByRole('group', { name: 'Lentille' })).toBeNull()
    expect(within(slot).getByRole('button', { name: /^Actions/ })).toBeInTheDocument()
    slot.remove()
  })

  it('invité : Actions ▾ reste ouvrable, ↶ ↷ absents', () => {
    const { slot } = renderInScene(false)
    expect(within(slot).queryByTestId('btn-undo')).toBeNull()
    expect(within(slot).getByRole('button', { name: /^Actions/ })).not.toBeDisabled()
    slot.remove()
  })

  it('hors scène, toolbar large : lien « OUVRIR DANS LA SCÈNE » sur ce dialogue', () => {
    renderGraphEditorHeader({ narrow: false, activeDialogueFilename: 'forgeron.json' })
    expect(screen.getByTestId('graph-open-in-scene')).toHaveAttribute(
      'href',
      '/scene?scene=forgeron&vue=graphe',
    )
    expect(screen.getByTestId('graph-open-in-scene')).toHaveTextContent('OUVRIR DANS LA SCÈNE')
  })

  it('toolbar étroite : lien « OUVRIR DANS LA SCÈNE » aussi (lot D)', () => {
    renderGraphEditorHeader({ narrow: true, activeDialogueFilename: 'forgeron.json' })
    expect(screen.getByTestId('graph-open-in-scene')).toHaveAttribute(
      'href',
      '/scene?scene=forgeron&vue=graphe',
    )
  })

  it('toolbar étroite, sans dialogue : lien « SCÈNES » (lot D)', () => {
    renderGraphEditorHeader({ narrow: true, activeDialogueFilename: null })
    expect(screen.getByTestId('scenes-home-link')).toHaveAttribute('href', '/scene')
  })

  it('hors scène, sans dialogue : lien « SCÈNES » vers l’Accueil (lot C)', () => {
    renderGraphEditorHeader({ narrow: false, activeDialogueFilename: null })
    expect(screen.queryByTestId('graph-open-in-scene')).toBeNull()
    expect(screen.getByTestId('scenes-home-link')).toHaveAttribute('href', '/scene')
    expect(screen.getByTestId('scenes-home-link')).toHaveTextContent('SCÈNES')
  })
})
