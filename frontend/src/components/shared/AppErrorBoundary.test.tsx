import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useJournalAvailability } from '../../utils/graphJournal'
import { logger } from '../../utils/logging'
import { AppErrorBoundary, DrawerErrorBoundary, ViewErrorBoundary } from './AppErrorBoundary'
import { ToastContainer } from './Toast'
import { toastManager } from '../../store/toastStore'

let broken = true
function Fragile() {
  if (broken) throw new Error('Cannot read properties of undefined')
  return <p>contenu</p>
}

beforeEach(() => {
  broken = true
  useJournalAvailability.setState({ available: true })
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  vi.spyOn(logger, 'error').mockImplementation(() => undefined)
})
afterEach(() => vi.restoreAllMocks())

describe('erreurs d’affichage', () => {
  it('à la racine : message clair, erreur au journal, jamais son texte brut à l’écran', () => {
    render(<AppErrorBoundary><Fragile /></AppErrorBoundary>)
    expect(screen.getByRole('alert')).toHaveTextContent("L'application s'est arrêtée")
    expect(screen.getByRole('alert')).toHaveTextContent('gardé sur ce poste')
    expect(screen.queryByText(/Cannot read/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Recharger la page' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Toutes les scènes' })).toHaveAttribute('href', '/scene')
    expect(logger.error).toHaveBeenCalledWith(
      "Erreur d'affichage",
      expect.objectContaining({ message: 'Cannot read properties of undefined' }),
      expect.objectContaining({ context: expect.objectContaining({ componentStack: expect.any(String) }) }),
    )
  })

  it('ne promet pas le texte gardé quand ce navigateur ne le permet pas', () => {
    useJournalAvailability.setState({ available: false })
    render(<AppErrorBoundary><Fragile /></AppErrorBoundary>)
    expect(screen.getByRole('alert')).not.toHaveTextContent('est gardé')
    expect(screen.getByRole('alert')).toHaveTextContent('peuvent manquer')
  })

  it('dans une vue : le reste de l’écran vit, et Réessayer la réaffiche', () => {
    render(
      <>
        <p>barre d’état</p>
        <ViewErrorBoundary title="Le Script s'est arrêté"><Fragile /></ViewErrorBoundary>
      </>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent("Le Script s'est arrêté")
    expect(screen.getByText('barre d’état')).toBeInTheDocument()
    broken = false
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(screen.getByText('contenu')).toBeInTheDocument()
  })

  it('dans un tiroir : il se ferme et le dit', () => {
    vi.spyOn(toastManager, 'show')
    function Screen() {
      const [open, setOpen] = useState(true)
      return (
        <>
          <ToastContainer />
          <p>{open ? 'ouvert' : 'fermé'}</p>
          {open && <DrawerErrorBoundary onClose={() => setOpen(false)}><Fragile /></DrawerErrorBoundary>}
        </>
      )
    }
    render(<Screen />)
    expect(screen.getByText('fermé')).toBeInTheDocument()
    expect(toastManager.show).toHaveBeenCalledWith(expect.stringContaining('a fermé ce panneau'), 'error')
  })
})
