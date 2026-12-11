import { act, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { ToastContainer, toastManager } from '../components/shared/Toast'
import { SceneToastRegion } from '../components/scene/shell/SceneToastRegion'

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

describe('Toast — région de la scène (story 20.10)', () => {
  beforeEach(() => {
    toastManager.clear()
  })

  it('placement « scene » sans région montée : conteneur global', () => {
    render(<ToastContainer />)
    act(() => {
      toastManager.show('Réponse supprimée', 'info', undefined, undefined, { placement: 'scene' })
    })
    expect(toastManager.getToasts()[0].placement).toBeUndefined()
    expect(screen.getByText('Réponse supprimée')).toBeInTheDocument()
  })

  it('région montée : le toast de scène y va, le conteneur global garde les autres', () => {
    render(
      <>
        <ToastContainer />
        <SceneToastRegion />
      </>,
    )
    act(() => {
      toastManager.show('Réponse supprimée', 'info', undefined, [{ label: 'Annuler', hint: 'CTRL+Z', action: () => {} }], {
        placement: 'scene',
      })
      toastManager.show('Erreur réseau', 'error')
    })
    const region = screen.getByTestId('scene-toast-region')
    expect(within(region).getByRole('status')).toHaveTextContent('Réponse supprimée')
    expect(within(region).getByRole('button', { name: /Annuler/ })).toHaveTextContent('AnnulerCTRL+Z')
    expect(within(region).queryByText('Erreur réseau')).toBeNull()
    expect(screen.getAllByText('Réponse supprimée')).toHaveLength(1)
    expect(screen.getByText('Erreur réseau')).toBeInTheDocument()
  })

  it('annonce mono : deux lignes dans un `status`', () => {
    render(<SceneToastRegion />)
    act(() => {
      toastManager.show('VERSION PLUS RÉCENTE ADOPTÉE\nSAISIE RÉAPPLIQUÉE', 'info', undefined, undefined, {
        placement: 'scene',
        mono: true,
      })
    })
    const status = within(screen.getByTestId('scene-toast-region')).getByRole('status')
    expect(status).toHaveTextContent('VERSION PLUS RÉCENTE ADOPTÉESAISIE RÉAPPLIQUÉE')
    expect(within(status).getByText('SAISIE RÉAPPLIQUÉE')).toHaveStyle({ display: 'block' })
  })

  it('région démontée : ses toasts encore affichés passent au conteneur global', () => {
    render(<ToastContainer />)
    const region = render(<SceneToastRegion />)
    act(() => {
      toastManager.show('Réponse supprimée', 'info', undefined, undefined, { placement: 'scene' })
    })
    expect(screen.getAllByText('Réponse supprimée')).toHaveLength(1)
    region.unmount()
    expect(toastManager.getToasts()[0].placement).toBeUndefined()
    expect(screen.getByText('Réponse supprimée')).toBeInTheDocument()
  })
})
