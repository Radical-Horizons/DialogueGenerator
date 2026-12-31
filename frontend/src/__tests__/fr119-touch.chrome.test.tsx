/**
 * Story 17.2 FR119 — cibles tactiles ≥ 44px (chrome shell + toolbar graphe).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { TOUCH_TARGET_MIN_PX } from '../constants'
import { AppPageShell } from '../components/layout/AppPageShell'
import { AppSideColumn } from '../components/layout/AppSideColumn'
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

  it('Coque des écrans : compte, « Autres écrans » et chacun de ses liens ≥ 44px sous 1024 px', () => {
    render(
      <BrowserRouter>
        <QueryClientProvider client={queryClient}>
          <AppPageShell
            testId="page"
            stacked
            compact
            home={{ label: 'ADMINISTRATION', to: '/admin' }}
            sectionLabel="Utilisateurs"
            sectionTestId="section"
            column={<AppSideColumn label="Sections" stacked />}
            status={null}
          >
            contenu
          </AppPageShell>
        </QueryClientProvider>
      </BrowserRouter>,
    )
    const userBtn = screen.getByRole('button', { name: /menu utilisateur testuser/i }) as HTMLElement
    expect(userBtn.style.width).toBe(`${TOUCH_TARGET_MIN_PX}px`)
    expect(userBtn.style.height).toBe(`${TOUCH_TARGET_MIN_PX}px`)

    const toggle = screen.getByRole('button', { name: 'Autres écrans' })
    expect(toggle).toHaveStyle({ minHeight: `${TOUCH_TARGET_MIN_PX}px` })
    fireEvent.click(toggle)
    const links = within(screen.getByRole('navigation', { name: 'Autour des scènes' })).getAllByRole('link')
    expect(links).toHaveLength(6)
    for (const link of links) expect(link).toHaveStyle({ minHeight: `${TOUCH_TARGET_MIN_PX}px` })
  })

  it('GraphEditorHeader : outils et Actions ▾ ≥ 44px', () => {
    renderGraphEditorHeader()
    expectInlineMinTouch(screen.getByTestId('btn-actions-dropdown'), 'graph toolbar Actions')
    expectInlineMinTouch(screen.getByTestId('btn-search-graph'), 'graph toolbar Rechercher')
    expectInlineMinTouch(screen.getByTestId('btn-quality-dropdown'), 'graph toolbar Qualités')
    expectInlineMinTouch(screen.getByRole('button', { name: 'Raccourcis du graphe' }), 'graph toolbar ?')
  })
})
