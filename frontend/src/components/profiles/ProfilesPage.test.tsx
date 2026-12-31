/**
 * Écran Profils d'auteur (story 20.27 lot B) : section lue dans l'URL, groupes de voix, création
 * et duplication, barre d'état, Templates en mode gestion, colonnes empilées.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import type { AuthorProfile, PrebuiltAuthorProfile } from '../../api/authorProfiles'
import { useAuthStore } from '../../store/authStore'
import { useCommandPaletteStore } from '../../store/commandPaletteStore'
import { useSceneProfileStore } from '../../store/sceneProfileStore'

vi.mock('../../api/authorProfiles', () => ({
  listAuthorProfilesApi: vi.fn(),
  listPrebuiltAuthorProfilesApi: vi.fn(),
  createAuthorProfileApi: vi.fn(),
  updateAuthorProfileApi: vi.fn(),
  deleteAuthorProfileApi: vi.fn(),
}))
vi.mock('../../utils/migrateLocalAuthorProfiles', () => ({
  migrateLocalAuthorProfiles: vi.fn().mockResolvedValue({ migrated: 0, failed: 0 }),
}))
vi.mock('../../api/templates', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/templates')>()),
  listTemplatesApi: vi.fn(),
}))
vi.mock('../layout/AccountMenu', () => ({ AccountMenu: () => null }))
let wide = true
vi.mock('../../hooks/useMediaQuery', () => ({
  useMediaQuery: (query: string) => (query.includes('min-width') ? wide : !wide),
}))
vi.mock('../generation/TemplateCatalog', () => ({
  TemplateCatalog: () => <div data-testid="template-catalog-stub" />,
}))
vi.mock('../scene/palette/ScenePalette', async () => {
  const { useCommandPaletteStore: store } = await import('../../store/commandPaletteStore')
  type Command = { id: string; label: string; run: () => void }
  const ScenePalette = (props: { commands?: Command[] }) =>
    store((s) => s.isOpen) ? (
      <ul aria-label="Commandes de la palette">
        {(props.commands ?? []).map((c) => (
          <li key={c.id} onClick={() => c.run()}>
            {c.label}
          </li>
        ))}
      </ul>
    ) : null
  return { ScenePalette }
})

import {
  createAuthorProfileApi,
  listAuthorProfilesApi,
  listPrebuiltAuthorProfilesApi,
  updateAuthorProfileApi,
} from '../../api/authorProfiles'
import { listTemplatesApi } from '../../api/templates'
import { useTemplateStore } from '../../store/templateStore'
import type { Template } from '../../types/template'
import { ProfilesPage } from './ProfilesPage'
import { apiRefusal, networkFailure } from '../../testFixtures/apiErrors'

const voice = (id: string, name: string, relation: AuthorProfile['relation'], visibility: AuthorProfile['visibility'] = 'shared'): AuthorProfile => ({
  id,
  name,
  description: '',
  content: `Texte de ${name}`,
  metadata: { created: '2026-12-01T10:00:00Z', modified: '2026-12-01T10:00:00Z' },
  visibility,
  relation,
})

const OWN = [voice('v-sobre', 'Sobre', 'owned'), voice('v-brut', 'Brut', 'owned', 'private'), voice('v-eq', 'Lyrique', 'team')]
const PREBUILT: PrebuiltAuthorProfile[] = [
  { id: 'p-noir', name: 'Noir', description: 'Polar', content: 'Phrases sèches, ombres.' },
]

function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>
}

const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })

const pageTree = (url: string) => (
  <QueryClientProvider client={client}>
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/profils" element={<ProfilesPage />} />
        <Route path="*" element={<div>ailleurs</div>} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>
  </QueryClientProvider>
)

const renderPage = (url = '/profils') => render(pageTree(url))

const location = () => screen.getByTestId('location').textContent

beforeEach(() => {
  client.clear()
  wide = true
  vi.mocked(listAuthorProfilesApi).mockResolvedValue(OWN)
  vi.mocked(listPrebuiltAuthorProfilesApi).mockResolvedValue(PREBUILT)
  vi.mocked(updateAuthorProfileApi).mockImplementation(async (id, body) => ({ ...OWN.find((v) => v.id === id)!, ...body }))
  useSceneProfileStore.setState({ voices: [], status: 'idle' })
  vi.mocked(listTemplatesApi).mockResolvedValue([{ id: 't1' }, { id: 't2' }] as Template[])
  useTemplateStore.setState({ templates: [], isLoading: false, error: null })
  useAuthStore.setState({ isAuthenticated: true, user: { id: '1', username: 'marc', role: 'writer', is_active: true } as never })
})

afterEach(() => {
  useCommandPaletteStore.getState().close()
  vi.clearAllMocks()
})

describe('ProfilesPage — coque et sections', () => {
  it('sans section : Voix d’écriture, fil d’Ariane, colonne et entrées autour des scènes', async () => {
    renderPage()
    expect(screen.getByRole('heading', { level: 1, name: "Voix d'écriture" })).toBeInTheDocument()
    expect(screen.getByTestId('profiles-breadcrumb-section')).toHaveTextContent("Voix d'écriture")
    expect(screen.getByTestId('profiles-nav-voix')).toHaveAttribute('aria-current', 'page')
    const around = within(screen.getByRole('navigation', { name: 'Autour des scènes' })).getAllByRole('link')
    expect(around.map((l) => l.textContent)).toEqual([
      '‹ Toutes les scènes',
      'Fiches du GDD',
      "Profils d'auteur",
      'Usage et coûts',
      'RéglagesCTRL+,',
      'Aide',
    ])
    expect(screen.queryByRole('button', { name: /Enregistrer|Sauvegarder|Appliquer/ })).toBeNull()
    await screen.findByTestId('voices-group-mine')
  })

  it('section inconnue : Voix', async () => {
    renderPage('/profils?section=zz')
    expect(screen.getByRole('heading', { level: 1, name: "Voix d'écriture" })).toBeInTheDocument()
    await screen.findByTestId('voices-group-mine')
  })

  it('la section se choisit par l’URL ; Templates = catalogue en mode gestion, sans application', async () => {
    renderPage()
    fireEvent.click(screen.getByTestId('profiles-nav-templates'))
    expect(location()).toBe('/profils?section=templates')
    expect(screen.getByRole('heading', { level: 1, name: 'Templates' })).toBeInTheDocument()
    expect(screen.getByTestId('template-catalog-stub')).toBeInTheDocument()
    expect(screen.getByTestId('templates-section')).toHaveTextContent('Enregistrer comme template')
  })

  it('sous-titres mono : voix enregistrées et templates, lus dès l’ouverture', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByTestId('profiles-nav-voix-sub')).toHaveTextContent('3 VOIX'))
    await waitFor(() => expect(screen.getByTestId('profiles-nav-templates-sub')).toHaveTextContent('2 TEMPLATES'))
  })

  it('lecture des voix en échec : pas de « 0 VOIX »', async () => {
    vi.mocked(listAuthorProfilesApi).mockRejectedValue(new Error('Serveur indisponible'))
    renderPage()
    await waitFor(() => expect(screen.getByTestId('profiles-nav-templates-sub')).toBeInTheDocument())
    expect(screen.queryByTestId('profiles-nav-voix-sub')).toBeNull()
  })

  it('l’état d’enregistrement est celui de la section : il repart à zéro sur Templates', async () => {
    renderPage()
    fireEvent.click((await screen.findAllByTestId('voice-row'))[1])
    fireEvent.change(screen.getByTestId('voice-editor-content'), { target: { value: 'Neuf' } })
    fireEvent.blur(screen.getByTestId('voice-editor-content'))
    await waitFor(() => expect(screen.getByTestId('profiles-save-state')).toHaveTextContent(/ENREGISTRÉ ·/))
    fireEvent.click(screen.getByTestId('profiles-nav-templates'))
    expect(screen.getByTestId('profiles-save-state')).not.toHaveTextContent(/ENREGISTRÉ ·/)
  })

  it('palette : Fiches, Usage, Réglages ; CTRL+, ouvre les Réglages', async () => {
    renderPage()
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    const items = within(screen.getByRole('list', { name: 'Commandes de la palette' })).getAllByRole('listitem')
    expect(items.map((li) => li.textContent)).toEqual(expect.arrayContaining(['Fiches du GDD', 'Usage et coûts', 'Réglages']))
    useCommandPaletteStore.getState().close()
    fireEvent.keyDown(window, { key: ',', ctrlKey: true })
    await waitFor(() => expect(location()).toBe('/reglages?section=modeles'))
  })
})

describe('ProfilesPage — voix', () => {
  it('trois groupes : MES VOIX, ÉQUIPE, VOIX FOURNIES, triés par nom', async () => {
    renderPage()
    expect(await screen.findByTestId('voices-group-mine')).toHaveTextContent('MES VOIX · 2')
    expect(screen.getByTestId('voices-group-team')).toHaveTextContent('ÉQUIPE · 1')
    expect(screen.getByTestId('voices-group-prebuilt')).toHaveTextContent('VOIX FOURNIES · 1')
    const mine = within(screen.getByRole('list', { name: 'Mes voix' })).getAllByTestId('voice-row')
    expect(mine.map((r) => r.textContent)).toEqual(['BrutPRIVÉE', 'SobrePARTAGÉE'])
    expect(screen.getByTestId('voices-empty-detail')).toBeInTheDocument()
  })

  it('une voix choisie s’écrit en place et la barre d’état dit ENREGISTRÉ', async () => {
    renderPage()
    fireEvent.click((await screen.findAllByTestId('voice-row'))[1])
    const content = screen.getByTestId('voice-editor-content')
    expect(content).toHaveValue('Texte de Sobre')
    fireEvent.change(content, { target: { value: 'Neuf' } })
    fireEvent.blur(content)
    await waitFor(() => expect(updateAuthorProfileApi).toHaveBeenCalledWith('v-sobre', { content: 'Neuf' }))
    await waitFor(() => expect(screen.getByTestId('profiles-save-state')).toHaveTextContent(/ENREGISTRÉ · \d\d:\d\d/))
  })

  it('« Nouvelle voix » : un seul bouton plein, crée la voix et ouvre son éditeur', async () => {
    vi.mocked(createAuthorProfileApi).mockResolvedValue(voice('v-new', 'Nouvelle voix', 'owned'))
    renderPage()
    await screen.findByTestId('voices-group-mine')
    fireEvent.click(screen.getByTestId('voices-new'))
    await waitFor(() => expect(createAuthorProfileApi).toHaveBeenCalledWith({ name: 'Nouvelle voix', content: '' }))
    expect(await screen.findByTestId('voice-editor-name')).toHaveValue('Nouvelle voix')
    expect(screen.getByTestId('voices-group-mine')).toHaveTextContent('MES VOIX · 3')
  })

  it('voix fournie : lecture, « Dupliquer en voix » crée une copie privée et l’ouvre', async () => {
    vi.mocked(createAuthorProfileApi).mockImplementation(async (body) => ({
      ...voice('v-copy', body.name, 'owned', body.visibility ?? 'shared'),
      content: body.content ?? '',
    }))
    renderPage()
    fireEvent.click(await screen.findByTestId('prebuilt-voice-row'))
    expect(screen.getByTestId('prebuilt-voice-view')).toHaveTextContent('Phrases sèches, ombres.')
    expect(screen.queryByTestId('voice-editor-content')).toBeNull()
    fireEvent.click(screen.getByTestId('prebuilt-voice-duplicate'))
    await waitFor(() =>
      expect(createAuthorProfileApi).toHaveBeenCalledWith({
        name: 'Noir (copie)',
        description: 'Polar',
        content: 'Phrases sèches, ombres.',
        visibility: 'private',
      }),
    )
    expect(await screen.findByTestId('voice-editor-content')).toHaveValue('Phrases sèches, ombres.')
  })

  it('voix illisibles : cause dite, « Réessayer » les relit', async () => {

    vi.mocked(listAuthorProfilesApi).mockRejectedValue(networkFailure())
    renderPage()
    const notice = await screen.findByRole('alert')
    expect(notice).toHaveTextContent("Une partie des voix n'a pas pu être lue : serveur injoignable.")
    vi.mocked(listAuthorProfilesApi).mockResolvedValue([])
    fireEvent.click(within(notice).getByRole('button', { name: 'Réessayer' }))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  })

  it('création en échec : la raison est dite, rien n’est ouvert', async () => {
    vi.mocked(createAuthorProfileApi).mockRejectedValue(apiRefusal('Nom déjà pris.'))
    renderPage()
    await screen.findByTestId('voices-group-mine')
    fireEvent.click(screen.getByTestId('voices-new'))
    expect(await screen.findByTestId('voices-action-error')).toHaveTextContent('Voix non créée : nom déjà pris.')
    expect(screen.getByTestId('profiles-save-state')).toHaveTextContent('NON ENREGISTRÉ')
    expect(screen.getByTestId('voices-empty-detail')).toBeInTheDocument()
  })
})

describe('ProfilesPage — petits écrans', () => {
  it('sous 1024 px : colonnes empilées, rangées de 44 px', async () => {
    wide = false
    renderPage()
    const row = (await screen.findAllByTestId('voice-row'))[0]
    expect(row).toHaveStyle({ minHeight: '44px' })
    expect(screen.getByTestId('voices-section')).toHaveStyle({ flexDirection: 'column' })
  })

  it('sous 1024 px : la voix s’ouvre sous sa ligne, un second clic la referme', async () => {
    wide = false
    renderPage()
    const row = (await screen.findAllByTestId('voice-row'))[0]
    expect(row).toHaveAttribute('aria-expanded', 'false')
    expect(row).toHaveClass('dg-list-row')
    expect(row.style.background).toBe('')
    fireEvent.click(row)
    expect(row).toHaveAttribute('aria-expanded', 'true')
    expect(row).toHaveAttribute('data-selected', 'true')
    expect(row.closest('li')).toContainElement(screen.getByTestId('voice-editor'))
    fireEvent.click(row)
    expect(screen.queryByTestId('voice-editor')).toBeNull()
  })

  it('sous 1024 px : renommée, la voix ouverte garde sa place et le champ son focus', async () => {
    wide = false
    renderPage()
    const mine = () =>
      within(screen.getByRole('list', { name: 'Mes voix' })).getAllByTestId('voice-row').map((r) => r.textContent)
    fireEvent.click((await screen.findAllByTestId('voice-row'))[0])
    const name = screen.getByTestId('voice-editor-name')
    name.focus()
    fireEvent.change(name, { target: { value: 'Zélé' } })
    await waitFor(() => expect(mine()).toEqual(['ZéléPRIVÉE', 'SobrePARTAGÉE']), { timeout: 3000 })
    expect(name).toHaveFocus()
    fireEvent.click(screen.getAllByTestId('voice-row')[0])
    expect(mine()).toEqual(['SobrePARTAGÉE', 'ZéléPRIVÉE'])
  })

  it.each([[true, false], [false, true]])('fenêtre qui passe 1024 px (large %s → %s) : frappe et focus gardés', async (before, after) => {
    wide = before
    const { rerender } = renderPage()
    fireEvent.click((await screen.findAllByTestId('voice-row'))[1])
    const content = screen.getByTestId('voice-editor-content')
    content.focus()
    fireEvent.change(content, { target: { value: 'Phrase en cours' } })
    wide = after
    rerender(pageTree('/profils'))
    expect(screen.getByTestId('voices-section')).toHaveStyle({ flexDirection: after ? 'row' : 'column' })
    expect(screen.getByTestId('voice-editor-content')).toBe(content)
    expect(content).toHaveValue('Phrase en cours')
    expect(content).toHaveFocus()
    expect(updateAuthorProfileApi).not.toHaveBeenCalled()
  })

  it('refermée avec un nom vide : le texte part avec l’ancien nom et se retrouve à la réouverture', async () => {
    wide = false
    renderPage()
    const row = (await screen.findAllByTestId('voice-row'))[1]
    fireEvent.click(row)
    fireEvent.change(screen.getByTestId('voice-editor-name'), { target: { value: '' } })
    fireEvent.change(screen.getByTestId('voice-editor-content'), { target: { value: 'Réécrit' } })
    fireEvent.click(row)
    await waitFor(() => expect(updateAuthorProfileApi).toHaveBeenCalledWith('v-sobre', { content: 'Réécrit' }))
    fireEvent.click(row)
    expect(screen.getByTestId('voice-editor-name')).toHaveValue('Sobre')
    expect(screen.getByTestId('voice-editor-content')).toHaveValue('Réécrit')
  })

  it('refermée pendant une panne : la saisie revient à la réouverture et repart', async () => {
    wide = false
    renderPage()
    const row = (await screen.findAllByTestId('voice-row'))[1]
    vi.mocked(updateAuthorProfileApi).mockRejectedValue(networkFailure())
    fireEvent.click(row)
    fireEvent.change(screen.getByTestId('voice-editor-content'), { target: { value: 'Hors ligne' } })
    fireEvent.click(row)
    await waitFor(() => expect(updateAuthorProfileApi).toHaveBeenCalledTimes(1))
    vi.mocked(updateAuthorProfileApi).mockResolvedValue({ ...OWN[0], content: 'Hors ligne' })
    fireEvent.click(row)
    const content = screen.getByTestId('voice-editor-content')
    expect(content).toHaveValue('Hors ligne')
    fireEvent.blur(content)
    await waitFor(() => expect(updateAuthorProfileApi).toHaveBeenCalledTimes(2))
  })
})
