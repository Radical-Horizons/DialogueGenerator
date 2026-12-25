/**
 * BudgetSettings (story 20.27) : le quota s'enregistre seul, 800 ms après la dernière frappe
 * valide et au blur ; invalide ou inchangé, rien n'est envoyé.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { BudgetSettings, BUDGET_SAVE_DELAY_MS } from './BudgetSettings'
import * as costsAPI from '../../api/costs'
import type { SettingsSaveState } from '../../utils/settingsModel'

vi.mock('../../api/costs', () => ({
  getBudget: vi.fn(),
  updateBudget: vi.fn(),
}))

const mockGetBudget = vi.mocked(costsAPI.getBudget)
const mockUpdateBudget = vi.mocked(costsAPI.updateBudget)

const baseBudget = { quota: 100, amount: 10, remaining: 90, percentage: 10 }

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
    mockGetBudget.mockResolvedValue(baseBudget)
    mockUpdateBudget.mockImplementation(async (quota: number) => ({ ...baseBudget, quota }))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('aucun bouton Enregistrer, Appliquer ni Sauvegarder', async () => {
    await renderBudget()
    expect(screen.queryByRole('button')).toBeNull()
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
    expect(screen.getByRole('alert')).toHaveTextContent(/quota/i)
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(states.at(-1)?.status).toBe('error')
  })

  it('blur sans modification : aucun envoi', async () => {
    const { input } = await renderBudget()
    fireEvent.blur(input)
    await flush()
    expect(mockUpdateBudget).not.toHaveBeenCalled()
  })

  it('échec API : NON ENREGISTRÉ avec la raison, valeur gardée', async () => {
    mockUpdateBudget.mockRejectedValue(new Error('Serveur indisponible'))
    const { input, states } = await renderBudget()
    fireEvent.change(input, { target: { value: '25' } })
    await flush()
    expect(states.at(-1)).toEqual({ status: 'error', reason: 'Serveur indisponible' })
    expect(input).toHaveValue(25)
    expect(screen.getByRole('alert')).toHaveTextContent('Serveur indisponible')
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
    await act(async () => reject(new Error('Serveur indisponible')))
    expect(states.at(-1)).toEqual({ status: 'error', reason: 'Serveur indisponible' })
  })

  it('échec puis blur : la valeur repart et finit ENREGISTRÉ', async () => {
    mockUpdateBudget
      .mockRejectedValueOnce(new Error('Serveur indisponible'))
      .mockImplementationOnce(async (quota: number) => ({ ...baseBudget, quota }))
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
      (quota: number) => new Promise((res) => resolvers.push(() => res({ ...baseBudget, quota }))),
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
      (quota: number) => new Promise((res) => { resolve = () => res({ ...baseBudget, quota }) }),
    )
    const { input, states } = await renderBudget()
    fireEvent.change(input, { target: { value: '25' } })
    await flush()
    fireEvent.change(input, { target: { value: '-3' } })
    await act(async () => resolve())
    expect(screen.getByRole('alert')).toHaveTextContent(/quota/i)
    expect(states.at(-1)?.status).toBe('error')
  })
})
