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
import { GraphEditorHeader } from '../components/graph/GraphEditorHeader'
import { useGraphStore } from '../store/graphStore'
import { makeMockGraphToolbar } from '../testFixtures/graphToolbar'

function expectInlineMinTouchPx(el: HTMLElement, label: string, px: number) {
  const h = el.style.minHeight
  const w = el.style.minWidth
  expect(h, `${label} minHeight`).toBe(`${px}px`)
  expect(w, `${label} minWidth`).toBe(`${px}px`)
}

function expectInlineMinTouch(el: HTMLElement, label: string) {
  expectInlineMinTouchPx(el, label, TOUCH_TARGET_MIN_PX)
}

vi.mock('../store/authStore', () => ({
  useAuthStore: vi.fn(() => ({
    user: { username: 'testuser' },
    isAuthenticated: true,
    logout: vi.fn(),
  })),
}))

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
          variant="segmented"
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

  it('GraphEditorHeader : confortable (large) min 44px', () => {
    const toolbar = makeMockGraphToolbar()
    render(
      <div style={{ width: '1200px' }}>
        <GraphEditorHeader
          toolbar={toolbar}

          hasActiveDialogue={true}
          activeDialogueFilename="f.json"
          onBatchTagApply={() => {}}
          handleBatchValidateSelection={() => {}}
          handleBatchDeleteSelection={() => {}}
          canEditGraph={true}
        />
      </div>
    )
    expectInlineMinTouch(screen.getByTestId('btn-undo'), 'graph toolbar Undo')
    expectInlineMinTouch(screen.getByTestId('btn-actions-dropdown'), 'graph toolbar Actions')
    expectInlineMinTouch(screen.getByTestId('btn-search-graph'), 'graph toolbar Rechercher')
    expectInlineMinTouch(screen.getByTestId('btn-quality-dropdown'), 'graph toolbar Qualités')
    const shortcutsBtn = screen.getByTitle('Raccourcis du graphe').closest('button') as HTMLElement
    expect(shortcutsBtn.style.minHeight).toBe(`${TOUCH_TARGET_MIN_PX}px`)
    expect(shortcutsBtn.style.minWidth).toBe(`${TOUCH_TARGET_MIN_PX}px`)
  })

  it('GraphEditorHeader : narrow (écran réduit) cible tactile réduite', () => {
    const toolbar = makeMockGraphToolbar()
    render(
      <div style={{ width: '320px' }}>
        <GraphEditorHeader
          toolbar={toolbar}

          hasActiveDialogue={true}
          activeDialogueFilename="f.json"
          onBatchTagApply={() => {}}
          handleBatchValidateSelection={() => {}}
          handleBatchDeleteSelection={() => {}}
          canEditGraph={true}
        />
      </div>
    )
    // Narrow: densité visuelle priorisée (peut être < 44px), mais doit rester cohérent entre boutons.
    const expectedNarrowMin = 32
    expectInlineMinTouchPx(
      screen.getByTestId('btn-undo'),
      'graph toolbar Undo (narrow)',
      expectedNarrowMin
    )
    expectInlineMinTouchPx(
      screen.getByTestId('btn-actions-dropdown'),
      'graph toolbar Actions (narrow)',
      expectedNarrowMin
    )
    expectInlineMinTouchPx(
      screen.getByTestId('btn-search-graph'),
      'graph toolbar Rechercher (narrow)',
      expectedNarrowMin
    )
    expectInlineMinTouchPx(
      screen.getByTestId('btn-quality-dropdown'),
      'graph toolbar Qualités (narrow)',
      expectedNarrowMin
    )
    const shortcutsBtn = screen.getByTitle('Raccourcis du graphe').closest('button') as HTMLElement
    expect(shortcutsBtn.style.minHeight).toBe(`${expectedNarrowMin}px`)
    expect(shortcutsBtn.style.minWidth).toBe(`${expectedNarrowMin}px`)
  })
})
