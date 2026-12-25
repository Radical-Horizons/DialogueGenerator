/**
 * Écran « Fiches du GDD » (story 20.25, lot B) : groupes, filtre, synchro, invité, fiche inconnue, liens.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import type { GddFicheDetail, GddFichesListResponse, GddFicheSummary } from '../../types/gddFiches'
import { useAuthStore } from '../../store/authStore'

vi.mock('../../api/gddFiches', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/gddFiches')>()
  return { ...actual, listGddFiches: vi.fn(), getGddFiche: vi.fn(), syncGddEntity: vi.fn(), searchGddFiches: vi.fn() }
})
vi.mock('../../api/unityDialogues', () => ({ listUnityDialogues: vi.fn() }))
const gddImageApi = vi.hoisted(() => ({
  getGddImageIndex: vi.fn(),
  getGddImageBlob: vi.fn(),
  uploadGddImage: vi.fn(),
  deleteGddImage: vi.fn(),
}))
vi.mock('../../api/gddImages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/gddImages')>()),
  ...gddImageApi,
}))
vi.mock('../layout/AccountMenu', () => ({ AccountMenu: () => null }))
vi.mock('../context/GddEntityHistoryViewer', () => ({
  GddEntityHistoryViewer: ({ categoryStem, entityName }: { categoryStem: string; entityName: string }) => (
    <div data-testid="history">{`${categoryStem}:${entityName}`}</div>
  ),
}))
vi.mock('../../hooks/useMediaQuery', () => ({ useMediaQuery: () => true }))

import { getGddFiche, listGddFiches, searchGddFiches, syncGddEntity } from '../../api/gddFiches'
import { listUnityDialogues } from '../../api/unityDialogues'
import { useCommandPaletteStore } from '../../store/commandPaletteStore'
import { useGraphStore } from '../../store/graphStore'
import { GddFichesPage } from './GddFichesPage'
import { NO_USES_TEXT } from './FicheArticle'
import { useGddImageStore } from '../../store/gddImageStore'
import { useAppearanceStore } from '../../store/appearanceStore'
import { DEFAULT_APPEARANCE, saveLocalAppearance } from '../../utils/appearance'

const fiche = (id: string, name: string, extra: Partial<GddFicheSummary> = {}): GddFicheSummary => ({
  id,
  name,
  type: 'PNJ secondaire',
  epithet: '',
  occupation: '',
  notion_state: 'A relire',
  notion_modified_at: '2026-07-22T20:27:00.000Z',
  synced_at: '2026-12-04T08:12:00.000Z',
  uses: [],
  ...extra,
})

const GRISH = fiche('grish', 'Grish T’vok', {
  epithet: 'La Forge ambulante',
  occupation: 'Forge itinérante',
  uses: [{ scene_id: 'forgeron', title: 'Rencontre avec le forgeron itinérant', role: 'PNJ', reply_count: 19 }],
})
const AIROSSA = fiche('airossa', 'Aïrossa de la Marée Basse', { occupation: 'Survivante du projet Ysellor' })
const BORIALIS = fiche('borialis', 'Borialis', { type: 'Rêveur', epithet: "Le Rêveur qui boit l'élan" })

const LIST: GddFichesListResponse = {
  total: 4,
  categories: [
    {
      key: 'personnages', label: 'Personnages', singular: 'Personnage', category_file: 'Personnages.json',
      count: 3, fiches: [BORIALIS, GRISH, AIROSSA],
    },
    {
      key: 'lieux', label: 'Lieux', singular: 'Lieu', category_file: 'Lieux.json',
      count: 1, fiches: [fiche('atelier', 'Atelier', { type: 'Lieu secondaire' })],
    },
    { key: 'objets', label: 'Objets', singular: 'Objet', category_file: 'Objets.json', count: 0, fiches: [] },
    { key: 'especes', label: 'Espèces', singular: 'Espèce', category_file: 'Espèces.json', count: 0, fiches: [] },
    { key: 'communautes', label: 'Communautés', singular: 'Communauté', category_file: 'Communautés.json', count: 0, fiches: [] },
  ],
}

function detailOf(summary: GddFicheSummary): GddFicheDetail {
  return {
    ...summary,
    category: 'personnages',
    category_file: 'Personnages.json',
    aliases: '',
    facts: [{ label: 'ESPÈCE', value: 'Moribandons' }, { label: 'ÂGE', value: '47 Nuées' }],
    sections: [{ title: 'Résumé de la fiche', text: 'Un artisan de 3 mètres.' }],
  }
}

function LocationProbe() {
  const location = useLocation()
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>
}

function renderPage(url = '/fiches') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/fiches" element={<GddFichesPage />} />
          <Route path="/scene" element={<div>scène ouverte</div>} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function setRole(role: 'writer' | 'guest') {
  useAuthStore.setState({
    isAuthenticated: true,
    user: { id: '1', username: role, role, is_active: true } as never,
  })
}

beforeEach(() => {
  vi.mocked(listGddFiches).mockResolvedValue(LIST)
  vi.mocked(getGddFiche).mockImplementation(async (_cat, id) => {
    const all = LIST.categories.flatMap((c) => c.fiches)
    return detailOf(all.find((f) => f.id === id)!)
  })
  setRole('writer')
  vi.mocked(listUnityDialogues).mockResolvedValue({
    dialogues: [
      { filename: 'forgeron.json', file_path: '', size_bytes: 0, modified_time: '2026-12-02T09:00:00', title: 'Rencontre avec le forgeron itinérant', reply_count: 19 },
    ],
    total: 1,
  })
  vi.mocked(searchGddFiches).mockResolvedValue({
    query: 'forge', total: 1,
    results: [{ id: 'grish', category: 'personnages', category_label: 'Personnages', name: 'Grish T’vok', excerpt: 'La Forge ambulante', hits: 3, in_name: false }],
  })
  useCommandPaletteStore.setState({ isOpen: false, commandSources: {} })
})

afterEach(() => {
  vi.clearAllMocks()
  useCommandPaletteStore.getState().close()
})

describe('GddFichesPage', () => {
  it('catégories comptées, groupes « dans les scènes » puis « autres », première fiche du premier groupe', async () => {
    renderPage()

    expect(await screen.findByText('FICHES DU GDD — 4')).toHaveAttribute('data-testid', 'fiches-total')
    const cats = screen.getAllByTestId('fiches-category')
    expect(cats.map((c) => c.textContent)).toEqual(['Personnages3', 'Lieux1', 'Objets0', 'Espèces0', 'Communautés0'])
    expect(cats[0]).toHaveAttribute('aria-current', 'page')

    const inScenes = screen.getByTestId('fiches-group-scenes')
    expect(inScenes).toHaveTextContent('DANS LES SCÈNES — 1')
    expect(within(inScenes).getByRole('button', { name: /Grish/ })).toHaveTextContent('PNJ SECONDAIRE · 1 SCÈNE')
    const others = screen.getByTestId('fiches-group-others')
    expect(others).toHaveTextContent('AUTRES PERSONNAGES — 2')
    expect(within(others).getAllByTestId('fiches-item').map((b) => b.textContent)).toEqual([
      'Aïrossa de la Marée BassePNJ SECONDAIRE',
      'BorialisRÊVEUR',
    ])

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Grish T’vok')
    expect(screen.getByTestId('fiches-footer-count')).toHaveTextContent('4 FICHES · 5 CATÉGORIES')
  })

  it('fiche : état Notion, ligne de synchro, faits, UTILISÉE DANS mène à la scène', async () => {
    renderPage('/fiches?cat=personnages&fiche=grish')

    expect(await screen.findByText('ESPÈCE')).toBeInTheDocument()
    expect(screen.getByTestId('fiche-notion-state')).toHaveTextContent('NOTION · À RELIRE')
    expect(screen.getByTestId('fiche-sync-line')).toHaveTextContent(
      /NOTION · SYNCHRONISÉE LE \d{2}\/\d{2}\/2026 À \d{2}:\d{2}· MODIFIÉE DANS NOTION LE 22\/07\/2026/,
    )
    expect(screen.getByText('UTILISÉE DANS — 1')).toBeInTheDocument()
    const link = screen.getByTestId('fiche-use-link')
    expect(link).toHaveTextContent('Rencontre avec le forgeron itinérant')
    expect(link).toHaveTextContent('PNJ · 19 RÉPLIQUES')
    expect(screen.getByTestId('history')).toHaveTextContent('personnages:Grish T’vok')

    fireEvent.click(link)
    expect(await screen.findByText('scène ouverte')).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/scene?scene=forgeron')
  })

  it('fiche sans scène : phrase du board ; rien d’éditable', async () => {
    renderPage('/fiches?cat=personnages&fiche=borialis')

    expect(await screen.findByText(NO_USES_TEXT)).toBeInTheDocument()
    expect(screen.getByText('UTILISÉE DANS — 0')).toBeInTheDocument()
    const article = screen.getByTestId('fiche-article')
    expect(within(article).queryByRole('textbox')).toBeNull()
    expect(within(article).queryByRole('checkbox')).toBeNull()
  })

  it('filtre sans accents ni casse (nom, épithète, occupation, type) ; aucun résultat → message du board', async () => {
    renderPage()
    const input = await screen.findByTestId('fiches-filter')
    expect(input).toHaveAttribute('placeholder', 'Filtrer les personnages…')

    fireEvent.change(input, { target: { value: 'AIROSSA' } })
    expect(screen.getAllByTestId('fiches-item')).toHaveLength(1)
    fireEvent.change(input, { target: { value: 'elan' } })
    expect(screen.getAllByTestId('fiches-item').map((b) => b.textContent)).toEqual(['BorialisRÊVEUR'])
    fireEvent.change(input, { target: { value: 'ysellor' } })
    expect(screen.getAllByTestId('fiches-item')).toHaveLength(1)
    fireEvent.change(input, { target: { value: 'rêveur' } })
    expect(screen.getAllByTestId('fiches-item')).toHaveLength(1)

    fireEvent.change(input, { target: { value: 'zzz' } })
    expect(screen.queryAllByTestId('fiches-item')).toHaveLength(0)
    expect(screen.getByTestId('fiches-shown-count')).toHaveTextContent('0')
    expect(screen.getByTestId('fiches-no-match')).toHaveTextContent(
      "Aucun personnage ne correspond. Les fiches dont le nom, l'épithète ou l'occupation contient la recherche s'affichent ici.",
    )
  })

  it('choisir une fiche pose son id dans l’adresse ; une catégorie se choisit par lien', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /Borialis/ }))
    expect(screen.getByTestId('location')).toHaveTextContent('/fiches?cat=personnages&fiche=borialis')
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Borialis')

    fireEvent.click(screen.getAllByTestId('fiches-category')[1])
    expect(screen.getByTestId('location')).toHaveTextContent('/fiches?cat=lieux')
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Atelier')
  })

  it('fiche inconnue dans l’adresse : la première fiche de la catégorie', async () => {
    renderPage('/fiches?cat=personnages&fiche=inconnue')
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Grish T’vok')
  })

  it('Synchroniser : SYNCHRONISATION… puis liste et fiche rechargées', async () => {
    let resolve!: (value: { success: boolean; message: string; query_name: string }) => void
    vi.mocked(syncGddEntity).mockReturnValue(new Promise((r) => { resolve = r }))
    renderPage('/fiches?cat=personnages&fiche=grish')
    await screen.findByText('ESPÈCE')
    const listCalls = vi.mocked(listGddFiches).mock.calls.length
    const detailCalls = vi.mocked(getGddFiche).mock.calls.length

    fireEvent.click(screen.getByRole('button', { name: 'Synchroniser' }))
    expect(syncGddEntity).toHaveBeenCalledWith('Grish T’vok', 'Personnages.json')
    expect(screen.getByTestId('fiche-sync-line')).toHaveTextContent('SYNCHRONISATION…')
    expect(screen.getByRole('button', { name: 'Synchroniser' })).toBeDisabled()

    resolve({ success: true, message: 'ok', query_name: 'Grish' })
    await waitFor(() => expect(vi.mocked(listGddFiches).mock.calls.length).toBeGreaterThan(listCalls))
    await waitFor(() => expect(vi.mocked(getGddFiche).mock.calls.length).toBeGreaterThan(detailCalls))
    await waitFor(() => expect(screen.getByTestId('fiche-sync-line')).toHaveTextContent('SYNCHRONISÉE LE'))
  })

  it('échec de synchro : message en ligne, fiche intacte', async () => {
    vi.mocked(syncGddEntity).mockRejectedValue(new Error('Notion injoignable'))
    renderPage('/fiches?cat=personnages&fiche=grish')
    await screen.findByText('ESPÈCE')

    fireEvent.click(screen.getByRole('button', { name: 'Synchroniser' }))

    expect(await screen.findByRole('alert')).toHaveTextContent("La synchronisation n'a pas abouti : Notion injoignable")
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Grish T’vok')
    expect(screen.getByText('ESPÈCE')).toBeInTheDocument()
  })

  it('réponse « success: false » : traitée comme un échec', async () => {
    vi.mocked(syncGddEntity).mockResolvedValue({ success: false, message: 'Fiche introuvable dans Notion', query_name: 'x' })
    renderPage('/fiches?cat=personnages&fiche=grish')
    await screen.findByText('ESPÈCE')

    fireEvent.click(screen.getByRole('button', { name: 'Synchroniser' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Fiche introuvable dans Notion')
  })

  it('invité : lecture, pas de « Synchroniser »', async () => {
    setRole('guest')
    renderPage('/fiches?cat=personnages&fiche=grish')
    await screen.findByText('ESPÈCE')
    expect(screen.queryByRole('button', { name: 'Synchroniser' })).toBeNull()
  })

  it('colonne gauche : Toutes les scènes, Fiches du GDD courant, Profils d’auteur, Usage et coûts, Réglages CTRL+,', async () => {
    renderPage()
    const nav = await screen.findByRole('navigation', { name: 'Autour des scènes' })
    const links = within(nav).getAllByRole('link')
    expect(links.map((l) => l.textContent)).toEqual([
      '‹ Toutes les scènes',
      'Fiches du GDD',
      "Profils d'auteur",
      'Usage et coûts',
      'RéglagesCTRL+,',
      'Aide',
    ])
    expect(links[0]).toHaveAttribute('href', '/scene')
    expect(links[1]).toHaveAttribute('aria-current', 'page')
    expect(links[2]).toHaveAttribute('href', '/profils?section=voix')
    expect(links[3]).toHaveAttribute('href', '/usage')
    expect(links[4]).toHaveAttribute('href', '/reglages?section=modeles')
    expect(screen.queryByText(/CTRL\+K/)).toBeNull()
  })

  it('CTRL+, ouvre les Réglages', async () => {
    renderPage()
    await screen.findByRole('navigation', { name: 'Autour des scènes' })
    fireEvent.keyDown(window, { key: ',', ctrlKey: true })
    expect(screen.getByTestId('location')).toHaveTextContent('/reglages?section=modeles')
  })

  it('invité : ni Usage et coûts ni Réglages dans la colonne, CTRL+, ne fait rien', async () => {
    setRole('guest')
    renderPage()
    const nav = await screen.findByRole('navigation', { name: 'Autour des scènes' })
    expect(within(nav).queryByRole('link', { name: /Réglages|Usage/ })).toBeNull()
    fireEvent.keyDown(window, { key: ',', ctrlKey: true })
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/fiches/)
  })

  it('sections plus hautes que 520 px : bornées, « Lire la fiche entière » les déplie', async () => {
    const height = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(900)
    try {
      renderPage('/fiches?cat=personnages&fiche=grish')
      const more = await screen.findByRole('button', { name: /Lire la fiche entière/ })
      expect(more).toHaveTextContent('1 SECTION')
      expect(screen.getByTestId('fiche-sections')).toHaveStyle({ maxHeight: '520px' })

      fireEvent.click(more)
      expect(screen.queryByRole('button', { name: /Lire la fiche entière/ })).toBeNull()
      expect(screen.getByTestId('fiche-sections')).toHaveStyle({ maxHeight: 'none' })
    } finally {
      height.mockRestore()
    }
  })

  it('liste illisible : message d’erreur', async () => {
    vi.mocked(listGddFiches).mockRejectedValue(new Error('500'))
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent("Les fiches du GDD n'ont pas pu être lues.")
  })

  it('détail illisible : message d’erreur, résumé de la liste affiché', async () => {
    vi.mocked(getGddFiche).mockRejectedValue(new Error('500'))
    renderPage('/fiches?cat=personnages&fiche=grish')
    expect(await screen.findByRole('alert')).toHaveTextContent("Le contenu de la fiche n'a pas pu être lu.")
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Grish T’vok')
  })

  it('synchro de A qui finit pendant celle de B : l’état de B ne bouge pas', async () => {
    type SyncResult = { success: boolean; message: string; query_name: string }
    const pending: Array<(value: SyncResult) => void> = []
    vi.mocked(syncGddEntity).mockImplementation(() => new Promise((r) => { pending.push(r) }))
    renderPage('/fiches?cat=personnages&fiche=grish')
    await screen.findByText('ESPÈCE')
    fireEvent.click(screen.getByRole('button', { name: 'Synchroniser' }))

    fireEvent.click(screen.getByRole('button', { name: /Borialis/ }))
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Borialis')
    fireEvent.click(screen.getByRole('button', { name: 'Synchroniser' }))
    expect(pending).toHaveLength(2)

    pending[0]!({ success: true, message: 'ok', query_name: 'Grish' })
    await waitFor(() => expect(listGddFiches).toHaveBeenCalledTimes(2))
    expect(screen.getByTestId('fiche-sync-line')).toHaveTextContent('SYNCHRONISATION…')
    expect(screen.getByRole('button', { name: 'Synchroniser' })).toBeDisabled()

    pending[1]!({ success: true, message: 'ok', query_name: 'Borialis' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Synchroniser' })).toBeEnabled())
  })

  it('Notion renvoie une autre fiche : message nommant la fiche relue, données rechargées', async () => {
    vi.mocked(syncGddEntity).mockResolvedValue({
      success: true, message: 'ok', query_name: 'Grish T’vok', resolved_name: 'Grisha', notion_page_id: 'autre-id',
    })
    renderPage('/fiches?cat=personnages&fiche=grish')
    await screen.findByText('ESPÈCE')
    const listCalls = vi.mocked(listGddFiches).mock.calls.length

    fireEvent.click(screen.getByRole('button', { name: 'Synchroniser' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Grisha')
    expect(vi.mocked(listGddFiches).mock.calls.length).toBeGreaterThan(listCalls)
  })

  it('même id Notion à la casse et aux tirets près : pas d’erreur', async () => {
    vi.mocked(syncGddEntity).mockResolvedValue({
      success: true, message: 'ok', query_name: 'Grish', resolved_name: 'Grish T’vok', notion_page_id: 'GRI-SH',
    })
    renderPage('/fiches?cat=personnages&fiche=grish')
    await screen.findByText('ESPÈCE')
    fireEvent.click(screen.getByRole('button', { name: 'Synchroniser' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Synchroniser' })).toBeEnabled())
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('en-tête : champ « Rechercher, aller à, demander… CTRL+K » qui ouvre la palette', async () => {
    renderPage()
    await screen.findByText('FICHES DU GDD — 4')

    fireEvent.click(screen.getByRole('button', { name: 'Rechercher, aller à, demander… CTRL+K' }))

    expect(screen.getByRole('dialog', { name: 'Chercher, aller à, demander' })).toBeInTheDocument()
  })

  it('palette sur l’écran Fiches : ni RÉPLIQUES ni commandes du graphe ; une fiche s’ouvre ici', async () => {
    // Un graphe resté en mémoire d'une scène précédente ne doit pas fournir de répliques.
    useGraphStore.setState({
      nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { line: 'La forge chante.' } }],
    })
    renderPage()
    await screen.findByText('FICHES DU GDD — 4')
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    fireEvent.change(screen.getByTestId('scene-palette-input'), { target: { value: 'forge' } })

    await waitFor(() =>
      expect(screen.getAllByRole('group').map((g) => g.getAttribute('aria-label'))).toEqual([
        'DEMANDER',
        'SCÈNES',
        'FICHES DU GDD',
        'COMMANDES',
      ]),
    )
    const commands = within(screen.getByRole('group', { name: 'COMMANDES' }))
    expect(commands.getAllByRole('option').map((o) => o.textContent?.replace('↵', ''))).toEqual([
      'Nouvelle scèneALT+N',
      "Profils d'auteur",
      'Usage et coûts',
      'RéglagesCTRL+,',
      "Ouvrir l'aideGuides et recherche",
    ])

    fireEvent.click(within(screen.getByRole('group', { name: 'FICHES DU GDD' })).getByText('Grish T’vok'))
    expect(screen.getByTestId('location')).toHaveTextContent('/fiches?cat=personnages&fiche=grish')
    useGraphStore.getState().resetGraph()
  })

  it('invité : la palette ne propose ni « Nouvelle scène » ni « Usage et coûts »', async () => {
    setRole('guest')
    renderPage()
    await screen.findByText('FICHES DU GDD — 4')
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })

    const commands = within(screen.getByRole('group', { name: 'COMMANDES' }))
    expect(commands.getAllByRole('option').map((o) => o.textContent?.replace('↵', ''))).toEqual([
      "Profils d'auteur",
      "Ouvrir l'aideGuides et recherche",
    ])
  })
})

describe('GddFichesPage — image de la fiche (story 20.20 lot B)', () => {
  const ID = '1c36e4d21b4580f28124e9ddf8d9359e'
  const VALDA = fiche(ID, 'Valda')

  beforeEach(() => {
    useGddImageStore.getState().reset()
    useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE, ambiance: 'pleine' } })
    vi.mocked(listGddFiches).mockResolvedValue({
      ...LIST,
      categories: LIST.categories.map((c) => (c.key === 'personnages' ? { ...c, count: 4, fiches: [...c.fiches, VALDA] } : c)),
    })
    vi.mocked(getGddFiche).mockImplementation(async () => detailOf(VALDA))
    gddImageApi.getGddImageIndex.mockResolvedValue({ [ID]: { version: 'v1', source: 'manual' } })
    gddImageApi.getGddImageBlob.mockResolvedValue(new Blob(['webp']))
    gddImageApi.deleteGddImage.mockResolvedValue(undefined)
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:valda')
  })

  afterEach(() => {
    // Démonter d'abord : une page encore montée relirait l'index dès que l'ambiance repasse en Pleine.
    cleanup()
    saveLocalAppearance({ ...DEFAULT_APPEARANCE })
    useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE } })
    useGddImageStore.getState().reset()
  })

  it('écrivain : portrait de 96 px en tête, « Image… » et « Retirer l’image » pour un dépôt manuel', async () => {
    renderPage(`/fiches?cat=personnages&fiche=${ID}`)

    const portrait = await screen.findByTestId('fiche-portrait')
    expect(portrait).toHaveAttribute('alt', 'Valda')
    expect(portrait).toHaveStyle({ width: '96px', height: '96px' })
    expect(screen.getByRole('button', { name: 'Image de Valda…' })).toBeInTheDocument()

    fireEvent.click(await screen.findByRole('button', { name: 'Retirer l’image' }))
    await waitFor(() => expect(gddImageApi.deleteGddImage).toHaveBeenCalledWith(ID))
    await waitFor(() => expect(screen.queryByTestId('fiche-portrait')).toBeNull())
    expect(screen.queryByRole('button', { name: 'Retirer l’image' })).toBeNull()
  })

  it('image venue de Notion : pas de « Retirer l’image »', async () => {
    gddImageApi.getGddImageIndex.mockResolvedValue({ [ID]: { version: 'v1', source: 'notion' } })
    renderPage(`/fiches?cat=personnages&fiche=${ID}`)
    await screen.findByTestId('fiche-portrait')
    expect(screen.getByRole('button', { name: 'Image de Valda…' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retirer l’image' })).toBeNull()
  })

  it('invité : le portrait se lit, aucun bouton d’image', async () => {
    setRole('guest')
    renderPage(`/fiches?cat=personnages&fiche=${ID}`)
    await screen.findByTestId('fiche-portrait')
    expect(screen.queryByRole('button', { name: 'Image de Valda…' })).toBeNull()
    expect(screen.queryByTestId('fiche-image-actions')).toBeNull()
  })

  it('Réduite : « Image… » reste à l’écrivain ; ni portrait ni requête d’image', async () => {
    // La copie locale aussi : l'hydratation des réglages du compte la relit au montage.
    const reduite = { ...DEFAULT_APPEARANCE, ambiance: 'reduite' as const }
    saveLocalAppearance(reduite)
    useAppearanceStore.setState({ appearance: reduite })
    gddImageApi.uploadGddImage.mockResolvedValue({ entry_id: ID, version: 'v2', source: 'manual' })
    renderPage(`/fiches?cat=personnages&fiche=${ID}`)
    await screen.findByText('ESPÈCE')
    expect(screen.queryByTestId('fiche-portrait')).toBeNull()

    fireEvent.change(screen.getByLabelText('Fichier image de Valda'), {
      target: { files: [new File(['png'], 'valda.png', { type: 'image/png' })] },
    })
    expect(await screen.findByText('IMAGE ENREGISTRÉE')).toBeInTheDocument()
    expect(gddImageApi.uploadGddImage).toHaveBeenCalledWith(ID, expect.any(File), 'valda.png')
    expect(screen.queryByTestId('fiche-portrait')).toBeNull()
    expect(gddImageApi.getGddImageIndex).not.toHaveBeenCalled()
    expect(gddImageApi.getGddImageBlob).not.toHaveBeenCalled()
  })
})
