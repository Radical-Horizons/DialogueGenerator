/** Avertissement avant de détacher les suites d'une réplique : ce qu'il dit, et ce qu'il répond. */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { useDetachWarningStore } from '../../../store/detachWarningStore'
import { DetachWarning } from './DetachWarning'

function ask(count: number, reversible: boolean) {
  let answered!: Promise<boolean>
  act(() => {
    answered = useDetachWarningStore.getState().ask({ count, reversible })
  })
  return answered
}

describe('DetachWarning', () => {
  afterEach(() => useDetachWarningStore.getState().answer(false))

  it('nomme les suites détachées et ce qui les rétablit ; « Générer » accepte', async () => {
    render(<DetachWarning />)
    expect(screen.queryByRole('alertdialog')).toBeNull()
    const answered = ask(2, true)
    const dialog = screen.getByRole('alertdialog', { name: 'Détacher 2 suites ?' })
    expect(dialog).toHaveTextContent('Ses 2 suites ne seront plus reliées. Revenir à la version actuelle rétablit les liens.')
    expect(screen.getByRole('button', { name: 'Annuler' })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Générer' }))
    await expect(answered).resolves.toBe(true)
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('version remplacée : la suite reste dans la scène ; ÉCHAP annule', async () => {
    render(<DetachWarning />)
    const answered = ask(1, false)
    const dialog = screen.getByRole('alertdialog', { name: 'Détacher la suite ?' })
    expect(dialog).toHaveTextContent('Sa suite ne sera plus reliée ; elle reste dans la scène.')
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    await expect(answered).resolves.toBe(false)
  })

  it('scène quittée pendant la question : rien ne part ; une seconde question est refusée', async () => {
    const { unmount } = render(<DetachWarning />)
    const answered = ask(1, true)
    await expect(useDetachWarningStore.getState().ask({ count: 1, reversible: true })).resolves.toBe(false)
    unmount()
    await expect(answered).resolves.toBe(false)
  })
})
