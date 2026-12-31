import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { useAuthStore } from '../../store/authStore'
import { AdminPage } from './AdminPage'
import { adminHref, resolveAdminTabId } from './adminTabs'

vi.mock('./UserManagementPanel', () => ({ UserManagementPanel: () => <div>Panel utilisateurs</div> }))
vi.mock('./LlmModelsPanel', () => ({ LlmModelsPanel: () => <div>Panel modèles</div> }))
vi.mock('./AuditLogsPanel', () => ({ AuditLogsPanel: () => <div>Panel audit</div> }))
vi.mock('./SearchIndexPanel', () => ({ SearchIndexPanel: () => <div>Panel index</div> }))
vi.mock('../scene/palette/ScenePalette', () => ({ ScenePalette: () => null }))
vi.mock('../scene/discussion/AskDrawerHost', () => ({ AskDrawerHost: () => null }))

beforeEach(() => {
  useAuthStore.setState({ user: { id: 'a', username: 'admin', role: 'admin', is_active: true }, isAuthenticated: true })
})

const renderAt = (url: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[url]}>
        <AdminPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )

describe('adminTabs', () => {
  it('lit les sections connues, bascule sinon sur Utilisateurs', () => {
    expect(resolveAdminTabId('llm-models')).toBe('llm-models')
    expect(resolveAdminTabId('audit-logs')).toBe('audit-logs')
    expect(resolveAdminTabId('unknown')).toBe('users')
    expect(resolveAdminTabId(null)).toBe('users')
  })

  it('l’adresse d’une section se relit ; Utilisateurs reste `/admin`', () => {
    expect(adminHref('users')).toBe('/admin')
    expect(adminHref('search-index')).toBe('/admin?tab=search-index')
  })
})

describe('AdminPage', () => {
  it('sections dans la colonne : titre, fil d’Ariane et contenu suivent celle qui est ouverte', async () => {
    const interaction = userEvent.setup()
    renderAt('/admin')
    const nav = within(screen.getByRole('navigation', { name: 'Administration' }))
    expect(nav.getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Utilisateurs',
      'Modèles LLM',
      'Journaux d’audit',
      'Index de recherche',
    ])
    expect(screen.getByRole('heading', { level: 1, name: 'Utilisateurs' })).toBeInTheDocument()
    expect(screen.getByText('Panel utilisateurs')).toBeInTheDocument()

    for (const [label, panel] of [
      ['Modèles LLM', 'Panel modèles'],
      ['Journaux d’audit', 'Panel audit'],
      ['Index de recherche', 'Panel index'],
    ]) {
      await interaction.click(nav.getByRole('link', { name: label }))
      expect(screen.getByText(panel)).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 1, name: label })).toBeInTheDocument()
      expect(screen.getByTestId('admin-breadcrumb-section')).toHaveTextContent(label)
      expect(nav.getByRole('link', { name: label })).toHaveAttribute('aria-current', 'page')
    }
  })

  it('l’adresse d’avant ouvre la même section', () => {
    renderAt('/admin?tab=audit-logs')
    expect(screen.getByText('Panel audit')).toBeInTheDocument()
  })
})
