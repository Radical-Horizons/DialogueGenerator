/** Écran `/usage` dans la coque : colonne des parties, barre d'état, un seul titre principal. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import * as costsApi from '../../api/costs'
import * as usageApi from '../../api/llmUsage'
import { mockViewportWidth, type ViewportMock } from '../../test/mockViewportWidth'
import { UsagePage } from './UsagePage'
import { setUsageAccount, STATISTICS } from './usageTestUtils'

vi.mock('../scene/palette/ScenePalette', () => ({ ScenePalette: () => null }))
vi.mock('../scene/discussion/AskDrawerHost', () => ({ AskDrawerHost: () => null }))

const scrollIntoView = vi.fn()
let viewport: ViewportMock

function renderAt(url = '/usage') {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[url]}>
        <UsagePage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  viewport = mockViewportWidth(1440)
  setUsageAccount()
  scrollIntoView.mockReset()
  Element.prototype.scrollIntoView = scrollIntoView
  vi.spyOn(costsApi, 'getBudget').mockResolvedValue({
    quota: 50,
    amount: 12,
    percentage: 24,
    remaining: 38,
    own_quota: false,
    team_quota: 50,
  } as never)
  vi.spyOn(usageApi, 'getUsageStatistics').mockResolvedValue(STATISTICS)
  vi.spyOn(usageApi, 'getUsageHistory').mockResolvedValue({ records: [], total: 0, page: 1, page_size: 50, total_pages: 1 } as never)
})
afterEach(() => {
  vi.restoreAllMocks()
  viewport.restore()
})

describe('UsagePage', () => {
  it('titre unique, appels et période dans la barre d’état', async () => {
    renderAt()
    expect(await screen.findByText('470 APPELS · DU 25/11/2026 AU 24/12/2026')).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 1 }).map((title) => title.textContent)).toEqual(['Usage et coûts'])
    expect(screen.getByTestId('app-nav-usage')).toHaveAttribute('aria-current', 'page')
  })

  it('chaque lien de la colonne vise une partie affichée et y défile', async () => {
    renderAt()
    const nav = within(await screen.findByRole('navigation', { name: 'Dans cette page' }))
    await screen.findByText('HISTORIQUE DES APPELS')
    for (const link of nav.getAllByRole('link')) {
      const target = document.getElementById(link.getAttribute('href')!.split('#')[1])
      expect(target, link.textContent ?? '').not.toBeNull()
      scrollIntoView.mockClear()
      fireEvent.click(link)
      expect(scrollIntoView.mock.contexts).toEqual([target])
    }
  })

  it('un filtre sans aucun appel, puis élargi : la page ne redescend pas à la partie visée', async () => {
    renderAt('/usage#historique')
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1))
    vi.mocked(usageApi.getUsageStatistics).mockResolvedValue({ ...STATISTICS, calls_count: 0 })
    fireEvent.change(screen.getByLabelText('DU'), { target: { value: '2026-12-01' } })
    await screen.findByTestId('usage-empty')
    expect(screen.queryByRole('navigation', { name: 'Dans cette page' })).toBeNull()
    vi.mocked(usageApi.getUsageStatistics).mockResolvedValue(STATISTICS)
    fireEvent.change(screen.getByLabelText('DU'), { target: { value: '2026-11-20' } })
    await screen.findByRole('navigation', { name: 'Dans cette page' })
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
  })

  it('sans appel : aucune partie à viser', async () => {
    vi.mocked(usageApi.getUsageStatistics).mockResolvedValue({ ...STATISTICS, calls_count: 0 })
    renderAt()
    expect(await screen.findByTestId('usage-empty')).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Dans cette page' })).toBeNull()
    expect(screen.getByTestId('usage-status')).toHaveTextContent('0 APPEL ·')
  })

  it('empilé : la navigation seule, pas de liste de parties au-dessus des chiffres', async () => {
    viewport.restore()
    viewport = mockViewportWidth(375)
    renderAt()
    await screen.findByText('HISTORIQUE DES APPELS')
    expect(screen.queryByRole('navigation', { name: 'Dans cette page' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Autres écrans' })).toBeInTheDocument()
  })
})
