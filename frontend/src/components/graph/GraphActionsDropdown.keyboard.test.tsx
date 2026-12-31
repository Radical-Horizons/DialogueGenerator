/** « Actions ▾ » et « Qualités ▾ » au clavier (story 11.3) : flèches, Début, Fin, ÉCHAP, entrée inactive et sa raison. */
import { createRef, useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { GraphActionsDropdown } from './GraphActionsDropdown'
import { GraphMenuItems } from './GraphMenuItems'

const run = vi.fn()
const ITEMS = [
  { id: 'a', label: 'Nouvelle réplique', disabledReason: null, run },
  { id: 'b', label: 'Générer une réplique', disabledReason: "Sélectionner d'abord une réplique.", run },
  { id: 'c', label: 'Filtres', disabledReason: null, run },
]

function Menu({ blockedReason = null }: { blockedReason?: string | null }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <GraphActionsDropdown
        blockedReason={blockedReason}
        actionsDropdownRef={createRef<HTMLDivElement>()}
        showActionsDropdown={open}
        setShowActionsDropdown={setOpen}
        renderMenuItems={() => <GraphMenuItems items={ITEMS} closeMenu={() => setOpen(false)} />}
      />
      <button type="button">Après</button>
    </>
  )
}

const item = (name: string) => screen.getByRole('menuitem', { name })
const trigger = () => screen.getByRole('button', { name: 'Actions' })

describe('menu de la barre au clavier', () => {
  it('ouvre sur la première entrée ; flèches, Début et Fin ; ÉCHAP rend le focus au bouton', async () => {
    const user = userEvent.setup()
    render(<Menu />)
    await user.tab()
    await user.keyboard('{Enter}')
    expect(item('Nouvelle réplique')).toHaveFocus()
    await user.keyboard('{End}')
    expect(item('Filtres')).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(item('Nouvelle réplique')).toHaveFocus()
    await user.keyboard('{ArrowUp}{Home}{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(trigger()).toHaveFocus()
  })

  it('entrée inactive : atteinte aux flèches, raison dite, rien d’exécuté, menu ouvert ; ÉCHAP ferme le menu', async () => {
    run.mockClear()
    const user = userEvent.setup()
    render(<Menu />)
    await user.tab()
    await user.keyboard('{Enter}{ArrowDown}')
    expect(item('Générer une réplique')).toHaveFocus()
    expect(screen.getByRole('note')).toHaveTextContent("Sélectionner d'abord une réplique.")
    await user.keyboard('{Enter}')
    expect(run).not.toHaveBeenCalled()
    expect(screen.getByRole('menu')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('TAB quitte le menu vers le contrôle suivant', async () => {
    const user = userEvent.setup()
    render(<Menu />)
    await user.click(trigger())
    await user.tab()
    expect(screen.queryByRole('menu')).toBeNull()
    expect(screen.getByRole('button', { name: 'Après' })).toHaveFocus()
  })

  it('menu fermé par une raison : le bouton la dit et n’ouvre rien', async () => {
    const user = userEvent.setup()
    render(<Menu blockedReason="La scène se charge." />)
    await user.click(trigger())
    expect(screen.queryByRole('menu')).toBeNull()
    expect(screen.getByRole('note')).toHaveTextContent('La scène se charge.')
  })
})
