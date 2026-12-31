/**
 * BudgetSettings (story 20.27) : le quota s'enregistre seul, 800 ms après la dernière frappe
 * valide et au blur ; invalide ou inchangé, rien n'est envoyé.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { BudgetSettings } from './BudgetSettings'
import { BUDGET_SAVE_DELAY_MS } from './QuotaField'
import * as costsAPI from '../../api/costs'
import { useAuthStore } from '../../store/authStore'
import type { SettingsSaveState } from '../../utils/settingsModel'
import { apiRefusal, networkFailure } from '../../testFixtures/apiErrors'

vi.mock('../../api/costs', () => ({
  getBudget: vi.fn(),
  updateBudget: vi.fn(),
  updateTeamQuota: vi.fn(),
}))

const mockGetBudget = vi.mocked(costsAPI.getBudget)
const mockUpdateBudget = vi.mocked(costsAPI.updateBudget)
const mockUpdateTeamQuota = vi.mocked(costsAPI.updateTeamQuota)

const baseBudget = { quota: 100, amount: 10, remaining: 90, percentage: 10, own_quota: true, team_quota: 20 }

const budgetWith = (quota: number | null) => ({
  ...baseBudget,
  quota: quota ?? baseBudget.team_quota,
  own_quota: quota !== null,
})

function signIn(role: 'admin' | 'writer') {
  useAuthStore.setState({ user: { id: '1', username: 'marc', role, is_active: true } })
}

async function renderBudget() {
  const states: SettingsSaveState[] = []
  const view = render(<BudgetSettings onSaveStateChange={(s) => states.push(s)} />)
  await act(async () => {})
  return { input: screen.getByLabelText(/Quota mensuel/i), states, ...view }
}

async function flush(ms = BUDGET_SAVE_DELAY_MS) {
  await act(async () => {
    vi.advanceTimersByTime(ms)
  })
}

describe('BudgetSettings', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    signIn('admin')
    mockGetBudget.mockResolvedValue(baseBudget)
    mockUpdateBudget.mockImplementation(async (quota) => budgetWith(quota))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('auteur : quota et dépense en lecture, aucun champ', async () => {
    signIn('writer')
    render(<BudgetSettings />)
    await act(async () => {})
    expect(screen.getByText('100,00 $')).toBeInTheDocument()
    expect(screen.queryByRole('spinbutton')).toBeNull()
    expect(screen.getByText('Seul l\'administrateur peut changer ce plafond.')).toBeInTheDocument()
  })

  it('aucun bouton Enregistrer, Appliquer ni Sauvegarder', async () => {
    await renderBudget()
    expect(screen.queryByRole('button', { name: /enregistrer|appliquer|sauvegarder/i })).toBeNull()
  })

  it('quota valide : ENREGISTREMENT… pendant l’attente, un seul PUT 800 ms après la dernière frappe, puis ENREGISTRÉ', async () => {
    const { input, states } = await renderBudget()
    fireEvent.change(input, { target: { value: '2' } })
    expect(states.at(-1)?.status).toBe('saving')
    await flush(400)
    fireEvent.change(input, { target: { value: '25' } })
    await flush(BUDGET_SAVE_DELAY_MS - 1)
    expect(mockUpdateBudget).not.toHaveBeenCalled()
    expect(states.at(-1)?.status).toBe('saving')
    await flush(1)
    expect(mockUpdateBudget).toHaveBeenCalledTimes(1)
    expect(mockUpdateBudget).toHaveBeenCalledWith(25)
    expect(states.at(-1)?.status).toBe('saved')
    expect(states.filter((s) => s.status === 'saved')).toHaveLength(1)
  })

  it('blur : enregistre aussitôt, une seule fois', async () => {
    const { input } = await renderBudget()
    fireEvent.change(input, { target: { value: '150' } })
    fireEvent.blur(input)
    await act(async () => {})
    expect(mockUpdateBudget).toHaveBeenCalledWith(150)
    await flush()
    expect(mockUpdateBudget).toHaveBeenCalledTimes(1)
  })

  it.each(['-3', '0.001'])('quota invalide %s : message en place, aucun envoi', async (value) => {
    const { input, states } = await renderBudget()
    fireEvent.change(input, { target: { value } })
    await flush()
    fireEvent.blur(input)
    await flush()
    expect(mockUpdateBudget).not.toHaveBeenCalled()
    expect(input).toHaveAccessibleDescription(/quota/i)
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(states.at(-1)?.status).toBe('error')
  })

  it('blur sans modification : aucun envoi', async () => {
    const { input } = await renderBudget()
    fireEvent.blur(input)
    await flush()
    expect(mockUpdateBudget).not.toHaveBeenCalled()
  })

  it('lecture en échec : cause dite, « Réessayer » la relance', async () => {
    mockGetBudget.mockRejectedValueOnce(networkFailure())
    render(<BudgetSettings />)
    await act(async () => {})
    expect(screen.getByRole('alert')).toHaveTextContent('Budget illisible : serveur injoignable.')
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    await act(async () => {})
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByText('Budget mensuel')).toBeInTheDocument()
  })

  it('quota de l’équipe : enregistré seul, suivi aussitôt par un compte sans quota propre', async () => {
    const following = { ...baseBudget, quota: 20, own_quota: false }
    mockGetBudget.mockResolvedValue(following)
    mockUpdateTeamQuota.mockResolvedValue({ ...following, quota: 50, team_quota: 50 })
    const { input, states } = await renderBudget()
    fireEvent.change(screen.getByLabelText(/Quota de l'équipe/), { target: { value: '50' } })
    await flush()
    expect(mockUpdateTeamQuota).toHaveBeenCalledExactlyOnceWith(50)
    expect(mockUpdateBudget).not.toHaveBeenCalled()
    expect(input).toHaveValue(50)
    expect(screen.getByText('50,00 $')).toBeInTheDocument()
    expect(states.at(-1)?.status).toBe('saved')
  })

  it('quota suivi de l’équipe : la même valeur, retapée, fixe celui du compte', async () => {
    mockGetBudget.mockResolvedValue({ ...baseBudget, quota: 20, own_quota: false })
    const { input, states } = await renderBudget()
    fireEvent.change(input, { target: { value: '2' } })
    fireEvent.change(input, { target: { value: '20' } })
    await flush()
    expect(mockUpdateBudget).toHaveBeenCalledExactlyOnceWith(20)
    expect(states.at(-1)?.status).toBe('saved')
    fireEvent.blur(input)
    await flush()
    expect(mockUpdateBudget).toHaveBeenCalledTimes(1)
  })

  it('quota suivi de l’équipe : traverser le champ sans frappe ne fixe rien', async () => {
    const { input } = await renderBudget()
    // Une saisie annulée, puis le retour à l'équipe : la valeur affichée n'est plus une saisie.
    fireEvent.change(input, { target: { value: '10' } })
    fireEvent.change(input, { target: { value: '100' } })
    fireEvent.click(screen.getByRole('button', { name: "Suivre le quota de l'équipe" }))
    await act(async () => {})
    expect(input).toHaveValue(20)
    fireEvent.focus(input)
    fireEvent.blur(input)
    await flush()
    expect(mockUpdateBudget).toHaveBeenCalledExactlyOnceWith(null)
  })

  it('quota de l’équipe changé : une saisie en attente sur le quota du compte reste', async () => {
    mockUpdateTeamQuota.mockResolvedValue({ ...baseBudget, quota: 50, team_quota: 50, own_quota: false })
    const { input } = await renderBudget()
    const team = screen.getByLabelText(/Quota de l'équipe/)
    fireEvent.change(team, { target: { value: '50' } })
    fireEvent.change(input, { target: { value: '7' } })
    fireEvent.blur(team)
    await act(async () => {})
    expect(input).toHaveValue(7)
    await flush()
    expect(mockUpdateBudget).toHaveBeenCalledExactlyOnceWith(7)
  })

  it('« Suivre le quota de l’équipe » en échec : la raison est dite, le quota reste', async () => {
    mockUpdateBudget.mockRejectedValue(apiRefusal('Serveur indisponible'))
    const { input, states } = await renderBudget()
    fireEvent.click(screen.getByRole('button', { name: "Suivre le quota de l'équipe" }))
    await act(async () => {})
    expect(mockUpdateBudget).toHaveBeenCalledExactlyOnceWith(null)
    expect(states.at(-1)).toEqual({ status: 'error', reason: 'Serveur indisponible' })
    expect(input).toHaveValue(100)
  })

  it('échec API : NON ENREGISTRÉ avec la raison, valeur gardée', async () => {
    mockUpdateBudget.mockRejectedValue(apiRefusal('Serveur indisponible'))
    const { input, states } = await renderBudget()
    fireEvent.change(input, { target: { value: '25' } })
    await flush()
    expect(states.at(-1)).toEqual({ status: 'error', reason: 'Serveur indisponible' })
    expect(input).toHaveValue(25)
    expect(input).toHaveAccessibleDescription('Serveur indisponible')
  })

  it('démonté avant les 800 ms : la frappe part quand même et son issue est dite', async () => {
    const { input, states, unmount } = await renderBudget()
    fireEvent.change(input, { target: { value: '30' } })
    unmount()
    expect(mockUpdateBudget).toHaveBeenCalledWith(30)
    await act(async () => {})
    expect(states.at(-1)?.status).toBe('saved')
  })

  it('démonté pendant un envoi qui échoue : NON ENREGISTRÉ quand même', async () => {
    let reject: (e: Error) => void = () => {}
    mockUpdateBudget.mockImplementation(() => new Promise((_, r) => { reject = r }))
    const { input, states, unmount } = await renderBudget()
    fireEvent.change(input, { target: { value: '30' } })
    await flush()
    unmount()
    await act(async () => reject(apiRefusal('Serveur indisponible')))
    expect(states.at(-1)).toEqual({ status: 'error', reason: 'Serveur indisponible' })
  })

  it('échec puis blur : la valeur repart et finit ENREGISTRÉ', async () => {
    mockUpdateBudget
      .mockRejectedValueOnce(apiRefusal('Serveur indisponible'))
      .mockImplementationOnce(async (quota) => budgetWith(quota))
    const { input, states } = await renderBudget()
    fireEvent.change(input, { target: { value: '25' } })
    await flush()
    expect(states.at(-1)?.status).toBe('error')
    fireEvent.blur(input)
    await act(async () => {})
    expect(mockUpdateBudget).toHaveBeenCalledTimes(2)
    expect(states.at(-1)?.status).toBe('saved')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('deux envois croisés : la réponse dépassée est ignorée', async () => {
    const resolvers: Array<() => void> = []
    mockUpdateBudget.mockImplementation(
      (quota) => new Promise((res) => resolvers.push(() => res(budgetWith(quota)))),
    )
    const { input, states } = await renderBudget()
    fireEvent.change(input, { target: { value: '25' } })
    await flush()
    fireEvent.change(input, { target: { value: '30' } })
    await flush()
    expect(mockUpdateBudget).toHaveBeenCalledTimes(2)
    await act(async () => resolvers[1]())
    expect(states.at(-1)?.status).toBe('saved')
    const savedCount = states.filter((s) => s.status === 'saved').length
    await act(async () => resolvers[0]())
    expect(states.filter((s) => s.status === 'saved')).toHaveLength(savedCount)
    expect(screen.getByText('30,00 $')).toBeInTheDocument()
    // 30 est enregistré : y revenir ne renvoie rien.
    fireEvent.change(input, { target: { value: '31' } })
    fireEvent.change(input, { target: { value: '30' } })
    expect(states.at(-1)?.status).toBe('idle')
  })

  it('réponse d’un envoi alors qu’une saisie invalide a suivi : l’erreur reste', async () => {
    let resolve: () => void = () => {}
    mockUpdateBudget.mockImplementation(
      (quota) => new Promise((res) => { resolve = () => res(budgetWith(quota)) }),
    )
    const { input, states } = await renderBudget()
    fireEvent.change(input, { target: { value: '25' } })
    await flush()
    fireEvent.change(input, { target: { value: '-3' } })
    await act(async () => resolve())
    expect(input).toHaveAccessibleDescription(/quota/i)
    expect(states.at(-1)?.status).toBe('error')
  })
})
