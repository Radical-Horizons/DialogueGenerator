/**
 * Liste de recherche : rôles ARIA, recherche sans accents sur le libellé et le détail, clavier porté
 * par le champ (la liste vit aussi dans des popovers qui arrêtent les touches), fermeture.
 */
import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Combobox, type ComboboxOption } from './Combobox'

const OPTIONS: ComboboxOption[] = [
  { value: 'node-a', label: 'Le marché', detail: 'Grish · Combien pour la lame ? · node-a' },
  { value: 'node-b', label: 'Réconciliation', detail: 'Korga · Faisons la paix. · node-b' },
  { value: 'node-c', label: 'La dispute', detail: 'Grish · Assez, marché conclu ! · node-c' },
]

const onChange = vi.fn()
const onClose = vi.fn()

function Host({ options = OPTIONS }: { options?: ComboboxOption[] }) {
  const [open, setOpen] = useState(true)
  // Comme un popover : aucune touche n'en sort.
  return (
    <div onKeyDown={(event) => event.stopPropagation()}>
      {open && (
        <Combobox
          options={options}
          value={null}
          onChange={onChange}
          defaultOpen
          aria-label="Réplique à relier"
          onClose={(restoreFocus) => {
            onClose(restoreFocus)
            setOpen(false)
          }}
        />
      )}
      <button type="button">Après</button>
    </div>
  )
}

const field = () => screen.getByRole('combobox', { name: 'Réplique à relier' })
const names = () => screen.queryAllByRole('option').map((option) => option.textContent)

describe('Combobox', () => {
  it('ouvert d’emblée : champ focalisé, liste nommée, rien de surligné', () => {
    render(<Host />)
    expect(field()).toHaveFocus()
    expect(field()).toHaveAttribute('aria-expanded', 'true')
    const list = screen.getByRole('listbox')
    expect(field()).toHaveAttribute('aria-controls', list.id)
    expect(names()).toHaveLength(3)
    expect(field()).not.toHaveAttribute('aria-activedescendant')
    fireEvent.keyDown(field(), { key: 'Enter' })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('cherche sans accents ni casse, mot à mot, dans le libellé et le détail ; le libellé d’abord', () => {
    render(<Host />)
    fireEvent.change(field(), { target: { value: 'MARCHE' } })
    expect(names()).toEqual([expect.stringContaining('Le marché'), expect.stringContaining('La dispute')])
    fireEvent.change(field(), { target: { value: 'paix korga' } })
    expect(names()).toEqual([expect.stringContaining('Réconciliation')])
    fireEvent.change(field(), { target: { value: 'node-c' } })
    expect(names()).toEqual([expect.stringContaining('La dispute')])
    fireEvent.change(field(), { target: { value: 'introuvable' } })
    expect(names()).toEqual([])
    expect(screen.getByText('Aucun résultat')).toBeInTheDocument()
  })

  it('au clavier : la première trouvée se prend par ENTRÉE, les flèches en changent', () => {
    onChange.mockClear()
    onClose.mockClear()
    render(<Host />)
    fireEvent.change(field(), { target: { value: 'marche' } })
    const [first, second] = screen.getAllByRole('option')
    expect(field()).toHaveAttribute('aria-activedescendant', first.id)
    fireEvent.keyDown(field(), { key: 'ArrowDown' })
    expect(field()).toHaveAttribute('aria-activedescendant', second.id)
    expect(second).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(field(), { key: 'Enter' })
    expect(onChange).toHaveBeenCalledWith('node-c')
    expect(onClose).toHaveBeenCalledWith(true)
  })

  it('ÉCHAP ferme et rend le focus ; TAB aussi, sans rien choisir', async () => {
    onChange.mockClear()
    onClose.mockClear()
    const { unmount } = render(<Host />)
    fireEvent.keyDown(field(), { key: 'Escape' })
    expect(onClose).toHaveBeenLastCalledWith(true)
    expect(screen.queryByRole('listbox')).toBeNull()
    unmount()
    render(<Host />)
    await userEvent.setup().tab()
    expect(onClose).toHaveBeenLastCalledWith(true)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('un clic dehors ferme sans reprendre le focus', () => {
    onClose.mockClear()
    render(<Host />)
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Après' }))
    expect(onClose).toHaveBeenCalledWith(false)
  })
})
