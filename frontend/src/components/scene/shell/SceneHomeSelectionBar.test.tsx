/**
 * Story 20.26 lot C — barre « n SÉLECTIONNÉES » et menu « Exports ▾ » de l'Accueil.
 */
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { DialogueCollection } from '../../../api/collections'
import { SceneHomeExportsMenu, SceneHomeSelectionBar, type SceneHomeSelectionBarProps } from './SceneHomeSelectionBar'
import { selectedScenesLabel } from './sceneHomeModel'

const COLLECTIONS = [
  { id: 'c-1', name: 'Acte I', dialogue_ids: [] },
  { id: 'c-2', name: 'Acte II', dialogue_ids: [] },
] as unknown as DialogueCollection[]

function renderBar(props: Partial<SceneHomeSelectionBarProps> = {}) {
  const handlers = {
    onToggleSelectAll: vi.fn(),
    onValidate: vi.fn(),
    onPreview: vi.fn(),
    onExport: vi.fn(),
    onAddToCollection: vi.fn(),
    onClear: vi.fn(),
  }
  render(
    <SceneHomeSelectionBar
      collectionsSettled
      count={2}
      allSelected={false}
      collections={COLLECTIONS}
      busy={false}
      addingToCollection={false}
      {...handlers}
      {...props}
    />,
  )
  return handlers
}

describe('SceneHomeSelectionBar', () => {
  it('collections pas encore lues : dit qu’elles arrivent, pas qu’elles sont illisibles', () => {
    renderBar({ collections: null, collectionsSettled: false })
    const select = screen.getByRole('combobox', { name: 'Ajouter à une collection' })
    expect(select).toHaveAccessibleDescription(expect.stringContaining('Lecture des collections en cours.'))
  })

  it('compte en mono, singulier et pluriel', () => {
    expect(selectedScenesLabel(1)).toBe('1 SÉLECTIONNÉE')
    expect(selectedScenesLabel(3)).toBe('3 SÉLECTIONNÉES')
    renderBar()
    expect(screen.getByTestId('scene-home-selection-count')).toHaveTextContent('2 SÉLECTIONNÉES')
  })

  it('chaque bouton déclenche son geste ; aucun bouton plein', () => {
    const h = renderBar()
    fireEvent.click(screen.getByRole('button', { name: 'Tout sélectionner' }))
    fireEvent.click(screen.getByRole('button', { name: "Vérifier l'export Unity" }))
    fireEvent.click(screen.getByRole('button', { name: "Aperçu de l'export" }))
    fireEvent.click(screen.getByRole('button', { name: 'Exporter' }))
    fireEvent.click(screen.getByRole('button', { name: 'Désélectionner' }))
    expect(h.onToggleSelectAll).toHaveBeenCalledTimes(1)
    expect(h.onValidate).toHaveBeenCalledTimes(1)
    expect(h.onPreview).toHaveBeenCalledTimes(1)
    expect(h.onExport).toHaveBeenCalledTimes(1)
    expect(h.onClear).toHaveBeenCalledTimes(1)
    for (const button of screen.getAllByRole('button')) {
      expect(button.style.background).toBe('transparent')
    }
  })

  it('« Tout sélectionner » enfoncé quand tout l’affiché est coché', () => {
    renderBar({ allSelected: true })
    expect(screen.getByRole('button', { name: 'Tout sélectionner' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('« Ajouter à une collection » : la collection choisie reçoit la sélection', () => {
    const h = renderBar()
    fireEvent.change(screen.getByRole('combobox', { name: 'Ajouter à une collection' }), { target: { value: 'c-2' } })
    expect(h.onAddToCollection).toHaveBeenCalledWith('c-2')
  })

  it('select fermé : les flèches, Début, Fin et les pages ne choisissent rien ; ALT+↓ reste natif', () => {
    renderBar()
    const select = screen.getByRole('combobox', { name: 'Ajouter à une collection' })
    for (const key of ['ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown']) {
      expect(fireEvent.keyDown(select, { key })).toBe(false)
    }
    expect(fireEvent.keyDown(select, { key: 'ArrowDown', altKey: true })).toBe(true)
    expect(fireEvent.keyDown(select, { key: 'F4' })).toBe(true)
    expect(fireEvent.keyDown(select, { key: ' ' })).toBe(true)
  })

  it('sans collection, l’ajout est inactif ; pendant un lot, les gestes attendent', () => {
    renderBar({ collections: [], busy: true })
    expect(screen.getByRole('combobox', { name: 'Ajouter à une collection' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('button', { name: "Vérifier l'export Unity" })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('button', { name: 'Exporter' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('button', { name: 'Désélectionner' })).toBeEnabled()
  })

  it('téléphone : cibles de 44 px', () => {
    renderBar({ compact: true })
    expect(screen.getByRole('button', { name: 'Exporter' }).style.height).toBe('44px')
  })
})

describe('SceneHomeExportsMenu', () => {
  function renderMenu() {
    const handlers = { onOpenLogs: vi.fn(), onOpenDownloadOptions: vi.fn() }
    render(<SceneHomeExportsMenu {...handlers} />)
    return handlers
  }

  it('deux entrées ; choisir referme le menu et rend le focus au bouton avant d’ouvrir', () => {
    const h = renderMenu()
    const button = screen.getByRole('button', { name: /Exports/ })
    expect(button).toHaveAttribute('aria-haspopup', 'menu')
    fireEvent.click(button)
    const items = screen.getAllByRole('menuitem')
    expect(items.map((i) => i.textContent)).toEqual(["Journal d'export", 'Options de téléchargement'])
    expect(items[0]).toHaveFocus()
    fireEvent.click(items[0])
    expect(h.onOpenLogs).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(button).toHaveFocus()
  })

  it('clavier : ↓ ouvre, flèches et Fin parcourent, ÉCHAP ferme et rend le focus', () => {
    const h = renderMenu()
    const button = screen.getByRole('button', { name: /Exports/ })
    fireEvent.keyDown(button, { key: 'ArrowDown' })
    const menu = screen.getByRole('menu')
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(screen.getByRole('menuitem', { name: 'Options de téléchargement' })).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(screen.getByRole('menuitem', { name: "Journal d'export" })).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'End' })
    expect(screen.getByRole('menuitem', { name: 'Options de téléchargement' })).toHaveFocus()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Options de téléchargement' }))
    expect(h.onOpenDownloadOptions).toHaveBeenCalledTimes(1)
    fireEvent.click(button)
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(button).toHaveFocus()
  })
})
