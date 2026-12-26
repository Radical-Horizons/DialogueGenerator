import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { wouldLoseText } from '../../utils/lazyWithReload'
import { reloadAfterSave, watchForNewVersion } from '../../utils/newVersionNotice'
import { NewVersionBanner } from './NewVersionBanner'

vi.mock('../../utils/newVersionNotice', () => ({
  watchForNewVersion: vi.fn(() => () => undefined),
  reloadAfterSave: vi.fn(() => new Promise(() => {})),
}))

vi.mock('../../utils/lazyWithReload', () => ({ wouldLoseText: vi.fn(() => false) }))

const announce = () => act(() => vi.mocked(watchForNewVersion).mock.calls[0][0]())

describe('NewVersionBanner', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('n’apparaît qu’à une nouvelle version, et recharge seulement au clic', () => {
    render(<NewVersionBanner />)
    expect(screen.queryByRole('status')).toBeNull()
    announce()
    expect(screen.getByRole('status')).toHaveTextContent('Nouvelle version disponible')
    expect(reloadAfterSave).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Recharger' }))
    expect(reloadAfterSave).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: 'Enregistrement…' })).toBeDisabled()
  })

  it('texte payé qui ne vit que dans la page : dit d’abord, l’auteur choisit', async () => {
    const reload = vi.fn()
    vi.stubGlobal('location', { ...window.location, reload })
    vi.mocked(reloadAfterSave).mockImplementation(async (then) => then?.())
    vi.mocked(wouldLoseText).mockReturnValueOnce(true)
    render(<NewVersionBanner />)
    announce()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Recharger' })))
    expect(reload).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('Recharger perdrait un texte en cours')

    vi.mocked(wouldLoseText).mockReturnValueOnce(true)
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Recharger quand même' })))
    expect(reload).toHaveBeenCalledOnce()
    // Ce qui s'est écrit depuis le premier clic part aussi.
    expect(reloadAfterSave).toHaveBeenCalledTimes(2)
  })

  it('texte posé ou refusé depuis : l’avertissement s’en va', async () => {
    vi.useFakeTimers()
    vi.mocked(reloadAfterSave).mockImplementation(async (then) => then?.())
    vi.mocked(wouldLoseText).mockReturnValue(true)
    render(<NewVersionBanner />)
    announce()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Recharger' })))
    act(() => vi.advanceTimersByTime(5_000))
    expect(screen.getByRole('status')).toHaveTextContent('Recharger perdrait un texte en cours')

    vi.mocked(wouldLoseText).mockReturnValue(false)
    act(() => vi.advanceTimersByTime(1_000))
    expect(screen.getByRole('status')).toHaveTextContent('Nouvelle version disponible')
    expect(screen.getByRole('button', { name: 'Recharger' })).toBeEnabled()
  })

  it('se ferme sans recharger', () => {
    render(<NewVersionBanner />)
    announce()
    fireEvent.click(screen.getByRole('button', { name: 'Plus tard' }))
    expect(screen.queryByRole('status')).toBeNull()
    expect(reloadAfterSave).not.toHaveBeenCalled()
  })
})
