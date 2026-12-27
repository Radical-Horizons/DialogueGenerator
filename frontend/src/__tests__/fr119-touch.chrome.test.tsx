/**
 * Story 17.2 FR119 — cibles tactiles ≥ 44px (chrome shell + toolbar graphe).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { TOUCH_TARGET_MIN_PX } from '../constants'
import { segmentedTabTypography } from '../theme/responsiveChrome'
import { Header } from '../components/layout/Header'
import { Tabs } from '../components/shared/Tabs'
import { useGraphStore } from '../store/graphStore'
import { renderGraphEditorHeader } from './graphEditorHeaderTestUtils'

function expectInlineMinTouch(el: HTMLElement, label: string) {
  expect(el.style.minHeight, `${label} minHeight`).toBe(`${TOUCH_TARGET_MIN_PX}px`)
  expect(el.style.minWidth, `${label} minWidth`).toBe(`${TOUCH_TARGET_MIN_PX}px`)
}

vi.mock('../store/authStore', () => {
  const state = { user: { username: 'testuser', role: 'writer' }, isAuthenticated: true, logout: vi.fn() }
  const useAuthStore = Object.assign(
    (selector?: (s: typeof state) => unknown) => (selector ? selector(state) : state),
    { getState: () => state, setState: () => {} },
  )
  return { useAuthStore }
})

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
})


describe('FR119 touch targets — chrome', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useGraphStore.getState().resetGraph()
  })

  it('Header : Réglages et menu utilisateur ≥ 44px (styles inline)', () => {
    render(
      <BrowserRouter>
        <QueryClientProvider client={queryClient}>
          <Header />
        </QueryClientProvider>
      </BrowserRouter>
    )
    // Écran 1c : « Options » est devenu le libellé mono « Réglages », lien vers l'écran
    // /reglages depuis la story 20.27. La cible tactile est inchangée.
    const settingsLink = screen.getByRole('link', { name: /^réglages$/i }) as HTMLElement
    expect(settingsLink).toHaveAttribute('href', '/reglages?section=modeles')
    expectInlineMinTouch(settingsLink, 'header Réglages')
    const userBtn = screen.getByRole('button', { name: /menu utilisateur testuser/i }) as HTMLElement
    expect(userBtn.style.width).toBe(`${TOUCH_TARGET_MIN_PX}px`)
    expect(userBtn.style.height).toBe(`${TOUCH_TARGET_MIN_PX}px`)
  })

  it('Tabs segmentés : minHeight ≥ 44px / minWidth 44px en colonne étroite (FR119 mobile)', () => {
    render(
      <div style={{ width: 320 }}>
        <Tabs
          activeTabId="a"
          onTabChange={() => {}}
          tabs={[
            { id: 'a', label: 'Onglet A', content: <div /> },
            { id: 'b', label: 'Onglet B', content: <div /> },
          ]}
        />
      </div>
    )
    const tabA = screen.getByRole('button', { name: 'Onglet A' }) as HTMLElement
    expect(tabA.style.minHeight, 'tab A minHeight').toBe(
      `${segmentedTabTypography.narrow.tabMinHeightPx}px`,
    )
    expect(tabA.style.minWidth, 'tab A minWidth').toBe(`${TOUCH_TARGET_MIN_PX}px`)
    expect(segmentedTabTypography.narrow.tabMinHeightPx).toBeGreaterThanOrEqual(TOUCH_TARGET_MIN_PX)
  })

  it('GraphEditorHeader : outils et Actions ▾ ≥ 44px', () => {
    renderGraphEditorHeader()
    expectInlineMinTouch(screen.getByTestId('btn-actions-dropdown'), 'graph toolbar Actions')
    expectInlineMinTouch(screen.getByTestId('btn-search-graph'), 'graph toolbar Rechercher')
    expectInlineMinTouch(screen.getByTestId('btn-quality-dropdown'), 'graph toolbar Qualités')
    expectInlineMinTouch(screen.getByRole('button', { name: 'Raccourcis du graphe' }), 'graph toolbar ?')
  })
})
