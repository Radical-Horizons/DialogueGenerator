import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axios from 'axios'

import { UserManagementPanel } from './UserManagementPanel'
import * as costsApi from '../../api/costs'
import * as usersApi from '../../api/users'
import type { UserResponse } from '../../types/api'
import { networkFailure } from '../../testFixtures/apiErrors'
import { mockViewportWidth } from '../../test/mockViewportWidth'

const navigateMock = vi.fn()
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return {
    ...actual,
    useNavigate: () => navigateMock,
  }
})

vi.mock('../../api/users')
vi.mock('../../api/costs')
const authMocks = vi.hoisted(() => ({
  state: {
    user: {
      id: 'admin-id',
      username: 'admin',
      role: 'admin' as 'admin' | 'writer',
      is_active: true,
    } as {
      id: string
      username: string
      role: 'admin' | 'writer'
      is_active: boolean
    } | null,
    fetchCurrentUser: vi.fn().mockResolvedValue(undefined),
  },
}))
vi.mock('../../store/authStore', () => ({
  useAuthStore: () => authMocks.state,
}))

const writer = {
  id: 'writer-id',
  username: 'writer',
  email: 'writer@example.com',
  role: 'writer' as const,
  is_active: true,
  created_at: '2026-07-15T00:00:00Z',
  updated_at: '2026-07-15T00:00:00Z',
}

const budget = { quota: 10, amount: 3.2, percentage: 32, remaining: 6.8, own_quota: true, team_quota: 50 }

describe('UserManagementPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    navigateMock.mockReset()
    authMocks.state.user = {
      id: 'admin-id',
      username: 'admin',
      role: 'admin',
      is_active: true,
    }
    authMocks.state.fetchCurrentUser.mockResolvedValue(undefined)
    vi.mocked(usersApi.listUsers).mockResolvedValue([writer])
    vi.mocked(costsApi.listAccountBudgets).mockResolvedValue([{ username: 'writer', ...budget }])
  })

  it('liste les comptes et crée un writer', async () => {
    const interaction = userEvent.setup()
    vi.mocked(usersApi.createUser).mockResolvedValue({
      ...writer,
      id: 'new-id',
      username: 'new-writer',
      email: 'new@example.com',
    })
    render(<UserManagementPanel />)

    expect(await screen.findByText('writer')).toBeInTheDocument()
    await interaction.type(screen.getByLabelText('Nom d’utilisateur'), 'new-writer')
    await interaction.type(screen.getByLabelText('Email'), 'new@example.com')
    await interaction.type(screen.getByLabelText('Mot de passe initial'), 'strong-pass-123')
    await interaction.click(screen.getByRole('button', { name: 'Créer le compte' }))

    await waitFor(() => {
      expect(usersApi.createUser).toHaveBeenCalledWith({
        username: 'new-writer',
        email: 'new@example.com',
        password: 'strong-pass-123',
      })
    })
    expect(await screen.findByText('new-writer')).toBeInTheDocument()
  })

  it('quota d’un auteur : dépense du mois, enregistré pour son compte, état dit sur place', async () => {
    vi.mocked(costsApi.updateAccountBudget).mockResolvedValue({ ...budget, quota: 25, percentage: 12.8 })
    render(<UserManagementPanel />)

    const field = await screen.findByLabelText('Quota mensuel de writer (USD)')
    expect(field).toHaveValue(10)
    expect(screen.getByText(/Dépensé ce mois/)).toHaveTextContent(/3,20/)
    fireEvent.change(field, { target: { value: '25' } })
    fireEvent.blur(field)

    expect(await screen.findByText(/ENREGISTRÉ · \d{2}:\d{2}/)).toBeInTheDocument()
    expect(costsApi.updateAccountBudget).toHaveBeenCalledExactlyOnceWith('writer', 25)
  })

  it('« Suivre le quota de l’équipe » retire le quota propre, puis dit pourquoi il est inactif', async () => {
    vi.mocked(costsApi.updateAccountBudget).mockResolvedValue({ ...budget, quota: 50, own_quota: false })
    render(<UserManagementPanel />)

    const follow = await screen.findByRole('button', { name: "Suivre le quota de l'équipe" })
    fireEvent.click(follow)

    await waitFor(() => expect(screen.getByLabelText('Quota mensuel de writer (USD)')).toHaveValue(50))
    expect(costsApi.updateAccountBudget).toHaveBeenCalledExactlyOnceWith('writer', null)
    expect(follow).toHaveAccessibleDescription("Ce compte suit déjà le quota de l'équipe.")
  })

  it('compte inactif : aucun quota ; budgets illisibles : les comptes restent gérables', async () => {
    vi.mocked(usersApi.listUsers).mockResolvedValue([
      writer,
      { ...writer, id: 'parti-id', username: 'parti', is_active: false },
    ])
    vi.mocked(costsApi.listAccountBudgets).mockRejectedValueOnce(networkFailure())
    render(<UserManagementPanel />)

    expect(await screen.findByText(/Quotas des comptes illisibles/)).toBeInTheDocument()
    expect(screen.getByLabelText('Rôle de writer')).toBeEnabled()
    expect(screen.queryByLabelText(/Quota mensuel/)).toBeNull()
  })

  it('la place du quota est tenue pendant sa lecture, et rendue si elle échoue', async () => {
    let answer: (rows: Awaited<ReturnType<typeof costsApi.listAccountBudgets>>) => void = () => {}
    vi.mocked(costsApi.listAccountBudgets).mockReturnValue(new Promise((resolve) => (answer = resolve)))
    vi.mocked(usersApi.listUsers).mockResolvedValue([writer, { ...writer, id: 'off', username: 'parti', is_active: false }])
    const { unmount } = render(<UserManagementPanel />)
    await screen.findByText('writer')
    const slot = screen.getByTestId('account-quota')
    const reserved = slot.style.minHeight
    expect(parseInt(reserved, 10)).toBeGreaterThan(60)
    expect(slot).toBeEmptyDOMElement()

    answer([{ username: 'writer', ...budget }])
    expect(await screen.findByLabelText('Quota mensuel de writer (USD)')).toBeInTheDocument()
    expect(screen.getByTestId('account-quota').style.minHeight).toBe(reserved)
    unmount()

    vi.mocked(costsApi.listAccountBudgets).mockRejectedValue(networkFailure())
    render(<UserManagementPanel />)
    await screen.findByText(/Quotas des comptes illisibles/)
    expect(screen.queryByTestId('account-quota')).toBeNull()
  })

  it.each([
    [375, 2, '1 / -1'],
    [1024, 4, '1 / -1'],
    [1440, 5, ''],
  ])('à %i px : %i colonnes fixes, aucune vide', async (width, columns, quotaColumn) => {
    const viewport = mockViewportWidth(width)
    try {
      render(<UserManagementPanel />)
      const quota = await screen.findByTestId('account-quota')
      const grid = quota.closest('article')!.style.gridTemplateColumns
      expect(grid).not.toContain('auto-fill')
      expect(grid.match(/minmax\([^)]*\)|\d+px/g)).toHaveLength(columns)
      expect(quota.style.gridColumn).toBe(quotaColumn)
    } finally {
      viewport.restore()
    }
  })

  it('confirme promotion admin et désactivation avant mutation', async () => {
    const interaction = userEvent.setup()
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(usersApi.updateUser)
      .mockResolvedValueOnce({ ...writer, role: 'admin' })
      .mockResolvedValueOnce({ ...writer, role: 'admin', is_active: false })
    render(<UserManagementPanel />)

    await interaction.selectOptions(
      await screen.findByLabelText('Rôle de writer'),
      'admin',
    )
    await waitFor(() => {
      expect(usersApi.updateUser).toHaveBeenCalledWith('writer-id', { role: 'admin' })
    })
    await interaction.click(screen.getByRole('button', { name: 'Désactiver' }))

    expect(confirmSpy).toHaveBeenCalledTimes(2)
    await waitFor(() => {
      expect(usersApi.updateUser).toHaveBeenLastCalledWith(
        'writer-id',
        { is_active: false },
      )
    })
  })

  it('affiche les états vide et erreur', async () => {
    vi.mocked(usersApi.listUsers).mockResolvedValueOnce([])
    const { rerender } = render(<UserManagementPanel />)
    expect(await screen.findByText('Aucun utilisateur.')).toBeInTheDocument()

    vi.mocked(usersApi.listUsers).mockRejectedValueOnce(networkFailure())
    rerender(<UserManagementPanel key="error" />)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Serveur injoignable. Vérifier la connexion, puis réessayer.',
    )
  })

  it('redirige hors de la page admin sur 403', async () => {
    const forbidden = new axios.AxiosError(
      'Admin role required',
      'ERR_BAD_REQUEST',
      undefined,
      undefined,
      {
        status: 403,
        statusText: 'Forbidden',
        headers: {},
        config: {} as never,
        data: { detail: 'Admin role required' },
      },
    )
    vi.mocked(usersApi.listUsers).mockRejectedValueOnce(forbidden)
    render(<UserManagementPanel />)
    await waitFor(() => {
      expect(authMocks.state.fetchCurrentUser).toHaveBeenCalled()
      expect(navigateMock).toHaveBeenCalledWith('/', { replace: true })
    })
  })

  it('annule promotion et désactivation sans appeler l’API', async () => {
    const interaction = userEvent.setup()
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<UserManagementPanel />)

    const roleSelect = await screen.findByLabelText('Rôle de writer')
    await interaction.selectOptions(roleSelect, 'admin')
    await interaction.click(screen.getByRole('button', { name: 'Désactiver' }))

    expect(confirmSpy).toHaveBeenCalledTimes(2)
    expect(usersApi.updateUser).not.toHaveBeenCalled()
    expect(roleSelect).toHaveValue('writer')
  })

  it('sérialise les mutations d’un compte et désactive ses contrôles', async () => {
    const interaction = userEvent.setup()
    let resolveUpdate: ((value: UserResponse) => void) | undefined
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(usersApi.updateUser).mockImplementation(() => (
      new Promise((resolve) => {
        resolveUpdate = resolve
      })
    ))
    render(<UserManagementPanel />)

    const roleSelect = await screen.findByLabelText('Rôle de writer')
    await interaction.selectOptions(roleSelect, 'admin')

    await waitFor(() => expect(roleSelect).toBeDisabled())
    expect(screen.getByRole('button', { name: 'Désactiver' })).toBeDisabled()
    expect(usersApi.updateUser).toHaveBeenCalledTimes(1)

    resolveUpdate?.({ ...writer, role: 'admin' })
    await waitFor(() => expect(roleSelect).not.toBeDisabled())
    expect(roleSelect).toHaveValue('admin')
  })

  it('préserve le tri username et bloque la création pendant la liste initiale', async () => {
    const interaction = userEvent.setup()
    let resolveList: ((value: (typeof writer)[]) => void) | undefined
    vi.mocked(usersApi.listUsers).mockImplementation(() => (
      new Promise((resolve) => {
        resolveList = resolve
      })
    ))
    vi.mocked(usersApi.createUser).mockResolvedValue({
      ...writer,
      id: 'alpha-id',
      username: 'Alpha',
      email: 'alpha@example.com',
    })
    render(<UserManagementPanel />)

    expect(screen.getByRole('button', { name: 'Créer le compte' })).toBeDisabled()
    resolveList?.([{ ...writer, username: 'Zulu' }])
    await screen.findByText('Zulu')

    await interaction.type(screen.getByLabelText('Nom d’utilisateur'), 'Alpha')
    await interaction.type(screen.getByLabelText('Email'), 'alpha@example.com')
    await interaction.type(screen.getByLabelText('Mot de passe initial'), 'strong-pass-123')
    await interaction.click(screen.getByRole('button', { name: 'Créer le compte' }))

    const list = screen.getByRole('region', { name: 'COMPTES' })
    const names = [...list.querySelectorAll('strong')]
    expect(names.map((node) => node.textContent)).toEqual(['Alpha', 'Zulu'])
  })

  it('affiche les détails de validation backend et la limite bcrypt en octets', async () => {
    const interaction = userEvent.setup()
    vi.mocked(usersApi.createUser).mockRejectedValueOnce({
      isAxiosError: true,
      response: {
        data: {
          error: {
            message: "Demande refusée : une valeur n'est pas acceptée.",
            details: {
              username: "Nom d'utilisateur invalide",
              email: 'Email invalide',
              password: 'Mot de passe invalide',
            },
          },
        },
      },
    })
    render(<UserManagementPanel />)
    await screen.findByText('writer')

    await interaction.type(screen.getByLabelText('Nom d’utilisateur'), 'bad')
    await interaction.type(screen.getByLabelText('Email'), 'bad@example.com')
    await interaction.type(screen.getByLabelText('Mot de passe initial'), 'strong-pass-123')
    await interaction.click(screen.getByRole('button', { name: 'Créer le compte' }))

    expect(await screen.findByText("Nom d'utilisateur invalide")).toBeInTheDocument()
    expect(screen.getByText('Email invalide')).toBeInTheDocument()
    expect(screen.getByText('Mot de passe invalide')).toBeInTheDocument()

    await interaction.clear(screen.getByLabelText('Mot de passe initial'))
    await interaction.type(screen.getByLabelText('Mot de passe initial'), 'é'.repeat(40))
    await interaction.click(screen.getByRole('button', { name: 'Créer le compte' }))
    expect(screen.getByText(/Mot de passe trop long : le raccourcir/)).toBeInTheDocument()
    expect(usersApi.createUser).toHaveBeenCalledTimes(1)
  })

  it('rafraîchit immédiatement l’identité après auto-rétrogradation', async () => {
    const interaction = userEvent.setup()
    authMocks.state.user = {
      id: 'writer-id',
      username: 'admin',
      role: 'admin',
      is_active: true,
    }
    vi.mocked(usersApi.listUsers).mockResolvedValue([
      { ...writer, role: 'admin' },
      {
        ...writer,
        id: 'other-admin',
        username: 'other-admin',
        role: 'admin',
      },
    ])
    authMocks.state.fetchCurrentUser.mockImplementationOnce(async () => {
      authMocks.state.user = {
        id: 'writer-id',
        username: 'admin',
        role: 'writer',
        is_active: true,
      }
    })
    vi.mocked(usersApi.updateUser).mockResolvedValue({ ...writer, role: 'writer' })
    render(<UserManagementPanel />)

    await interaction.selectOptions(
      await screen.findByLabelText('Rôle de writer'),
      'writer',
    )

    await waitFor(() => expect(authMocks.state.fetchCurrentUser).toHaveBeenCalledOnce())
    expect(authMocks.state.user?.role).toBe('writer')
  })

  it('nettoie immédiatement l’identité après auto-désactivation', async () => {
    const interaction = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    authMocks.state.user = {
      id: 'writer-id',
      username: 'admin',
      role: 'admin',
      is_active: true,
    }
    authMocks.state.fetchCurrentUser.mockImplementationOnce(async () => {
      authMocks.state.user = null
      throw new Error('inactive')
    })
    vi.mocked(usersApi.listUsers).mockResolvedValue([
      { ...writer, role: 'admin' },
      {
        ...writer,
        id: 'other-admin',
        username: 'other-admin',
        role: 'admin',
      },
    ])
    vi.mocked(usersApi.updateUser).mockResolvedValue({
      ...writer,
      role: 'admin',
      is_active: false,
    })
    render(<UserManagementPanel />)

    const targetCard = (await screen.findByText('writer')).closest('article')
    expect(targetCard).not.toBeNull()
    await interaction.click(
      within(targetCard as HTMLElement).getByRole('button', { name: 'Désactiver' }),
    )

    await waitFor(() => expect(authMocks.state.fetchCurrentUser).toHaveBeenCalledOnce())
    expect(authMocks.state.user).toBeNull()
  })
})
