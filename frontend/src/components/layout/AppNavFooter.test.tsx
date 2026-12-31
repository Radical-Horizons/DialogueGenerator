/** « Autour des scènes » : mêmes liens, même ordre, page courante marquée, sous ses trois formes. */
import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useAuthStore } from '../../store/authStore'
import { AppNavFolded, AppNavFooter, AppNavRail } from './AppNavFooter'

const HREFS = ['/scene', '/fiches', '/profils?section=voix', '/usage', '/reglages?section=modeles', '/aide']

function signInAs(role: 'writer' | 'guest') {
  useAuthStore.setState({ user: { id: role, username: role, role, is_active: true }, isAuthenticated: true })
}

beforeEach(() => signInAs('writer'))

const renderAt = (url: string, nav: JSX.Element) => render(<MemoryRouter initialEntries={[url]}>{nav}</MemoryRouter>)
const nav = () => within(screen.getByRole('navigation', { name: 'Autour des scènes' }))
const hrefs = () => nav().getAllByRole('link').map((link) => link.getAttribute('href'))
const currentHrefs = () => nav().queryAllByRole('link', { current: 'page' }).map((link) => link.getAttribute('href'))

describe('AppNavFooter', () => {
  it.each([
    ['/scene?vue=graphe', ['/scene']],
    ['/scene?scene=forgeron&vue=graphe', []],
    ['/fiches?cat=lieux', ['/fiches']],
    ['/profils?section=templates', ['/profils?section=voix']],
    ['/usage', ['/usage']],
    ['/reglages?section=compte', ['/reglages?section=modeles']],
    ['/aide?guide=jouer', ['/aide']],
    ['/admin', []],
  ])('%s : six liens dans le même ordre, page courante marquée', (url, current) => {
    const column = renderAt(url, <AppNavFooter />)
    expect(hrefs()).toEqual(HREFS)
    expect(currentHrefs()).toEqual(current)
    column.unmount()

    renderAt(url, <AppNavRail />)
    expect(hrefs()).toEqual(HREFS)
    expect(currentHrefs()).toEqual(current)
  })

  it('rail : chaque icône a un nom lu, sans texte visible qui le double', () => {
    renderAt('/scene', <AppNavRail />)
    expect(nav().getAllByRole('link').map((link) => link.getAttribute('aria-label'))).toEqual([
      'Toutes les scènes',
      'Fiches du GDD',
      "Profils d'auteur",
      'Usage et coûts',
      'Réglages',
      'Aide',
    ])
  })

  it('replié : une ligne, puis les autres écrans, refermés une fois l’un d’eux choisi', () => {
    renderAt('/usage', <AppNavFolded />)
    const toggle = nav().getByRole('button', { name: 'Autres écrans' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(hrefs()).toEqual(['/scene'])

    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(hrefs()).toEqual(HREFS)
    expect(currentHrefs()).toEqual(['/usage'])

    fireEvent.click(nav().getByRole('link', { name: 'Fiches du GDD' }))
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })

  it('replié avec un autre retour : « Toutes les scènes » passe dans la liste', () => {
    renderAt('/aide', <AppNavFolded lead={<a href="/scene?scene=x">‹ Retour à la scène</a>} />)
    fireEvent.click(nav().getByRole('button', { name: 'Autres écrans' }))
    expect(hrefs()).toEqual(['/scene?scene=x', ...HREFS])
  })

  it.each([
    ['colonne', <AppNavFooter key="c" />],
    ['rail', <AppNavRail key="r" />],
    ['replié', <AppNavFolded key="f" />],
  ])('invité, %s : aucun lien', (_name, element) => {
    signInAs('guest')
    renderAt('/scene', element)
    expect(screen.queryByRole('navigation')).toBeNull()
  })
})
