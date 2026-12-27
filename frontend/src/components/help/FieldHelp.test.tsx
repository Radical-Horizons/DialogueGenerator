/** « ? » d'un champ (story 11.3) : ouverture, fermeture, lien, une seule aide à la fois. */
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '../../store/authStore'
import { HELP_TERMS } from '../../utils/helpTerms'
import { FieldHelp } from './FieldHelp'

const signIn = (role: 'writer' | 'guest') =>
  useAuthStore.setState({ isAuthenticated: true, user: { id: role, username: role, role, is_active: true } })

const show = () =>
  render(
    <MemoryRouter>
      <FieldHelp help="budget">Budget</FieldHelp>
      <FieldHelp help={{ name: 'marques', content: <p>Une légende.</p> }}>Champs</FieldHelp>
    </MemoryRouter>,
  )
const mark = (name = 'Aide : Budget') => screen.getByRole('button', { name })

describe('FieldHelp', () => {
  beforeEach(() => signIn('writer'))
  afterEach(() => useAuthStore.setState({ isAuthenticated: false, user: null }))

  it('fermée au survol, ouverte au clic : définition du guide et lien vers sa section', async () => {
    const user = userEvent.setup()
    show()
    await user.hover(mark())
    expect(screen.queryByRole('note')).toBeNull()
    await user.click(mark())
    expect(screen.getByRole('note')).toHaveTextContent(HELP_TERMS.budget.definition)
    expect(mark()).toHaveAttribute('aria-expanded', 'true')
    const link = screen.getByRole('link', { name: /Aide : Ce que le modèle saura/ })
    expect(link).toHaveAttribute('target', '_blank')
    expect(link.getAttribute('href')).toContain('#ce-que-le-modele-saura-le-tiroir-contexte')
    expect(link.getAttribute('href')).toContain('fiches-et-contexte')
  })

  it('ENTRÉE ouvre ; ÉCHAP ferme l’aide seule, focus gardé, puis la touche va à ce qui la porte', async () => {
    const user = userEvent.setup()
    const outer = vi.fn()
    document.addEventListener('keydown', outer, true)
    show()
    await user.tab()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('note')).toBeInTheDocument()
    outer.mockClear()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('note')).toBeNull()
    expect(mark()).toHaveFocus()
    expect(outer).not.toHaveBeenCalled()
    await user.keyboard('{Escape}')
    expect(outer).toHaveBeenCalledTimes(1)
    document.removeEventListener('keydown', outer, true)
  })

  it('une seule aide ouverte à la fois', () => {
    show()
    fireEvent.click(mark())
    fireEvent.click(mark('Aide : marques'))
    expect(screen.getAllByRole('note')).toHaveLength(1)
    expect(screen.getByRole('note')).toHaveTextContent('Une légende.')
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('invité : la définition, sans lien', () => {
    signIn('guest')
    show()
    fireEvent.click(mark())
    expect(screen.getByRole('note')).toHaveTextContent(HELP_TERMS.budget.definition)
    expect(screen.queryByRole('link')).toBeNull()
  })
})
