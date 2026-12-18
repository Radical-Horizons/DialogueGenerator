/**
 * Page d'aide `/aide?guide=…#section` (story 20.22) : guide en lecture, ancre de section, liste
 * des guides, guide inconnu.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as helpAPI from '../../api/help'
import { HelpPage } from './HelpPage'
import { helpAnchorFromHash, helpHref, parseHelpInline, parseHelpText } from './helpModel'

vi.mock('../../api/help', () => ({ getHelpGuide: vi.fn(), listHelpGuides: vi.fn() }))
vi.mock('../layout/AccountMenu', () => ({ AccountMenu: () => null }))

const GUIDE = {
  id: 'lot-et-revue',
  title: 'Lot et revue',
  sections: [
    { id: 'en-bref', title: 'En bref', text: 'Un lot écrit plusieurs suites.' },
    { id: 'lancer-un-lot', title: 'Lancer un lot', text: 'CTRL+MAJ+↵ ouvre le **tiroir**.\n\n- Choisir la portée\n- Lancer' },
  ],
}

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/aide" element={<HelpPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

const originalScrollIntoView = Element.prototype.scrollIntoView

describe('HelpPage (story 20.22)', () => {
  afterEach(() => {
    Element.prototype.scrollIntoView = originalScrollIntoView
  })

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(helpAPI.listHelpGuides).mockResolvedValue([
      { id: 'ecrans', title: 'Les écrans', sections: [] },
      { id: 'lot-et-revue', title: 'Lot et revue', sections: [] },
    ])
    vi.mocked(helpAPI.getHelpGuide).mockResolvedValue(GUIDE)
  })

  it('guide et section ancrée : titre, sections, liste, ancre mise en avant', async () => {
    const scrolled = vi.fn()
    Element.prototype.scrollIntoView = scrolled
    renderAt('/aide?guide=lot-et-revue#lancer-un-lot')
    expect(await screen.findByRole('heading', { name: 'Lot et revue', level: 1 })).toBeInTheDocument()
    expect(helpAPI.getHelpGuide).toHaveBeenCalledWith('lot-et-revue')
    const section = screen.getByTestId('help-section-lancer-un-lot')
    expect(section).toHaveAttribute('id', 'lancer-un-lot')
    expect(section).toHaveAttribute('aria-current', 'location')
    expect(within(section).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Choisir la portée', 'Lancer'])
    expect(within(section).getByText('tiroir').tagName).toBe('STRONG')
    expect(section).not.toHaveTextContent('**')
    // Le défilement vers l'ancre part d'un effet postérieur au rendu du guide.
    await waitFor(() => expect(scrolled).toHaveBeenCalled())
    expect(await screen.findByTestId('help-nav-lot-et-revue')).toHaveAttribute('aria-current', 'page')
    expect(screen.getByTestId('help-breadcrumb-guide')).toHaveTextContent('Lot et revue')
  })

  it('sans guide : la description des écrans', async () => {
    renderAt('/aide')
    await screen.findByRole('heading', { level: 1 })
    expect(helpAPI.getHelpGuide).toHaveBeenCalledWith('ecrans')
  })

  it('guide hors liste blanche (404) : le dit, sans contenu', async () => {
    vi.mocked(helpAPI.getHelpGuide).mockRejectedValue({ response: { status: 404 } })
    renderAt('/aide?guide=SECURITY')
    expect(await screen.findByTestId('help-missing')).toHaveTextContent('Ce guide n')
    expect(screen.queryByTestId('help-guide')).toBeNull()
  })

  it('hash mal encodé (lien tronqué) : la page s’affiche, aucune section visée', async () => {
    const scrolled = vi.fn()
    Element.prototype.scrollIntoView = scrolled
    renderAt('/aide?guide=lot-et-revue#%E0%A4%A')
    expect(await screen.findByRole('heading', { name: 'Lot et revue', level: 1 })).toBeInTheDocument()
    expect(screen.getByTestId('help-section-lancer-un-lot')).not.toHaveAttribute('aria-current')
    expect(scrolled).not.toHaveBeenCalled()
    expect(helpAnchorFromHash('#%E0%A4%A')).toBe('%E0%A4%A')
    expect(helpAnchorFromHash('#lancer%20un-lot')).toBe('lancer un-lot')
  })

  it('modèle : adresse et découpage du texte', () => {
    expect(helpHref('lot-et-revue', 'lancer-un-lot')).toBe('/aide?guide=lot-et-revue#lancer-un-lot')
    expect(helpHref()).toBe('/aide')
    expect(parseHelpText('Un\ndeux.\n\n- a\n- b\n  suite')).toEqual([
      { kind: 'paragraph', text: 'Un deux.' },
      { kind: 'list', items: ['a', 'b suite'] },
    ])
    expect(parseHelpText('Quatre portées :\n- **réponse** : la suite')).toEqual([
      { kind: 'paragraph', text: 'Quatre portées :' },
      { kind: 'list', items: ['**réponse** : la suite'] },
    ])
    expect(parseHelpInline('**réponse** : `CTRL+K` et *seul')).toEqual([
      { text: 'réponse', strong: true },
      { text: ' : ' },
      { text: 'CTRL+K', code: true },
      { text: ' et *seul' },
    ])
  })
})
