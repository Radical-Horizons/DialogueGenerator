import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { ToastContainer, toastManager } from '../components/shared/Toast'

describe('Toast', () => {
  beforeEach(() => {
    toastManager.clear()
  })

  it('coalesces duplicate visible toasts and increments their count', () => {
    render(<ToastContainer />)

    let firstToastId = ''
    let secondToastId = ''
    act(() => {
      firstToastId = toastManager.show('Sauvegarde automatique échouée', 'error')
      secondToastId = toastManager.show('Sauvegarde automatique échouée', 'error')
    })

    expect(secondToastId).toBe(firstToastId)
    expect(toastManager.getToasts()).toHaveLength(1)
    expect(screen.getByText('Erreur (x2)')).toBeInTheDocument()
    expect(screen.getAllByText('Sauvegarde automatique échouée')).toHaveLength(1)
  })
})

describe('Toast — action avec raccourci (story 18.6, lot B)', () => {
  beforeEach(() => {
    toastManager.clear()
  })

  it('« Annuler » porte son raccourci en mono, et le clic lance l’action puis ferme le toast', () => {
    render(<ToastContainer />)
    let undone = 0
    act(() => {
      toastManager.show('Réponse supprimée', 'info', undefined, [
        { label: 'Annuler', hint: 'CTRL+Z', action: () => { undone += 1 } },
      ])
    })
    const button = screen.getByRole('button', { name: /Annuler/ })
    expect(button).toHaveTextContent('AnnulerCTRL+Z')
    act(() => button.click())
    expect(undone).toBe(1)
    expect(toastManager.getToasts()).toHaveLength(0)
  })
})
