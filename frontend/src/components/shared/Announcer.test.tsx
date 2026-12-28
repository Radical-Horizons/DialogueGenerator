/** Annonces au lecteur d'écran : une zone unique, un message par événement (story 14.4). */
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { announce, forgetAnnouncementsOf, useAnnouncerStore } from '../../store/announcerStore'
import { toastManager } from '../../store/toastStore'
import { SceneToastRegion } from '../scene/shell/SceneToastRegion'
import { ANNOUNCEMENT_MS, Announcer } from './Announcer'
import { ToastContainer } from './Toast'

const said = (testId = 'announcer') => Array.from(screen.getByTestId(testId).children, (line) => line.textContent)

describe('Announcer', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    toastManager.clear()
    useAnnouncerStore.setState({ announcements: [] })
  })
  afterEach(() => void vi.useRealTimers())

  it('les zones existent avant tout message, et ne relisent pas les messages d’avant', () => {
    render(<Announcer />)
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    expect(screen.getByRole('alert')).toBeEmptyDOMElement()
    expect(screen.getByRole('status')).toHaveAttribute('aria-atomic', 'false')
    act(() => announce('Un', 'lot'))
    const first = screen.getByText('Un')
    act(() => announce('Deux', 'lot'))
    expect(said()).toEqual(['Un', 'Deux'])
    expect(screen.getByText('Un')).toBe(first)
  })

  it('le même message deux fois est lu deux fois ; chacun s’efface ensuite', () => {
    render(<Announcer />)
    act(() => announce('Génération en cours', 'generation'))
    act(() => void vi.advanceTimersByTime(ANNOUNCEMENT_MS / 2))
    act(() => announce('Génération en cours', 'generation'))
    expect(said()).toHaveLength(2)
    act(() => void vi.advanceTimersByTime(ANNOUNCEMENT_MS / 2))
    expect(said()).toHaveLength(1)
    act(() => void vi.advanceTimersByTime(ANNOUNCEMENT_MS / 2))
    expect(said()).toHaveLength(0)
  })

  it('une source oubliée n’emporte pas les autres', () => {
    render(<Announcer />)
    act(() => {
      announce('Échec', 'save', { urgent: true })
      announce('Lot terminé', 'lot')
      forgetAnnouncementsOf('save')
    })
    expect(said('announcer-urgent')).toEqual([])
    expect(said()).toEqual(['Lot terminé'])
  })

  it('un toast est lu une fois, où qu’il s’affiche, avec son type ; rouvrir la région ne le relit pas', () => {
    const page = (region: boolean) => (
      <>
        <Announcer />
        <ToastContainer />
        {region && <SceneToastRegion />}
      </>
    )
    const { rerender } = render(page(true))
    act(() => {
      toastManager.show('Réplique supprimée', 'info', undefined, undefined, { placement: 'scene' })
      toastManager.show('Budget presque atteint', 'warning')
      toastManager.show('Export refusé\n2 erreurs', 'error')
      toastManager.show('Déjà annoncé ailleurs', 'error', undefined, undefined, { silent: true })
    })
    rerender(page(false))
    rerender(page(true))
    expect(said()).toEqual(['Réplique supprimée', 'Avertissement : Budget presque atteint'])
    expect(said('announcer-urgent')).toEqual(['Erreur : Export refusé. 2 erreurs'])
    expect(screen.getAllByRole('status')).toHaveLength(1)
    expect(screen.getAllByRole('alert')).toHaveLength(1)
  })

  it('le même toast redemandé est relu', () => {
    render(<Announcer />)
    act(() => {
      toastManager.show('Export refusé', 'error')
      toastManager.show('Export refusé', 'error')
    })
    expect(said('announcer-urgent')).toHaveLength(2)
  })
})
