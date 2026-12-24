import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

import { NarrowOverlayDrawer } from './NarrowOverlayDrawer'

function renderDrawer(open: boolean) {
  const onClose = vi.fn()
  render(
    <NarrowOverlayDrawer
      open={open}
      titleId="filters-title"
      title="Filtrer les templates"
      closeLabel="Fermer les filtres"
      onClose={onClose}
    >
      <p>Filtres</p>
    </NarrowOverlayDrawer>,
  )
  return onClose
}

describe('NarrowOverlayDrawer', () => {
  it('se ferme par ÉCHAP, par le bouton et par un clic en dehors', () => {
    const onClose = renderDrawer(true)
    expect(screen.getByRole('button', { name: 'Fermer les filtres' })).toHaveFocus()

    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Fermer les filtres' }))
    fireEvent.click(screen.getByTestId('narrow-drawer-backdrop'))
    expect(onClose).toHaveBeenCalledTimes(3)
  })

  it('fermé, n’écoute pas ÉCHAP', () => {
    const onClose = renderDrawer(false)
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
  })
})
