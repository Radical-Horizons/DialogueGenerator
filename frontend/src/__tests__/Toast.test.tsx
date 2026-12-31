import { act, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastContainer } from '../components/shared/Toast'
import { toastManager, UNDO_TOAST_MS } from '../store/toastStore'
import { SceneToastRegion } from '../components/scene/shell/SceneToastRegion'
import { mockViewportWidth } from '../test/mockViewportWidth'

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
    expect(within(region).getByTestId('scene-toast')).toHaveTextContent('Réponse supprimée')
    expect(within(region).getByRole('button', { name: /Annuler/ })).toHaveTextContent('AnnulerCTRL+Z')
    expect(within(region).queryByText('Erreur réseau')).toBeNull()
    expect(screen.getAllByText('Réponse supprimée')).toHaveLength(1)
    expect(screen.getByText('Erreur réseau')).toBeInTheDocument()
  })

  it('annonce mono : deux lignes dans un même toast', () => {
    render(<SceneToastRegion />)
    act(() => {
      toastManager.show('SCÈNE MODIFIÉE AILLEURS\nLES DEUX VERSIONS SONT RÉUNIES', 'info', undefined, undefined, {
        placement: 'scene',
        mono: true,
      })
    })
    const toast = within(screen.getByTestId('scene-toast-region')).getByTestId('scene-toast')
    expect(toast).toHaveTextContent('SCÈNE MODIFIÉE AILLEURSLES DEUX VERSIONS SONT RÉUNIES')
    expect(within(toast).getByText('LES DEUX VERSIONS SONT RÉUNIES')).toHaveStyle({ display: 'block' })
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

describe('Toast d’annulation — 6 s et barre de décompte (story 20.18 lot C)', () => {
  beforeEach(() => {
    toastManager.clear()
    document.documentElement.removeAttribute('data-motion')
  })

  const undoToast = () =>
    toastManager.show('Réplique supprimée', 'info', UNDO_TOAST_MS, [{ label: 'Annuler', hint: 'CTRL+Z', action: () => {} }], {
      placement: 'scene',
      countdown: true,
    })

  it('région de la scène : barre de 2 px d’accent qui se vide en 6 s', () => {
    render(<SceneToastRegion />)
    act(() => {
      undoToast()
    })
    const bar = within(screen.getByTestId('scene-toast')).getByTestId('toast-countdown')
    expect(bar).toHaveStyle({ height: '2px', position: 'absolute', bottom: '0px' })
    expect(bar.style.animation).toContain('6000ms')
    expect(bar).not.toHaveAttribute('data-still')
  })

  it('téléphone (375 px) : toast et « Annuler » à 44 px ; au bureau, 40 et 30 px', () => {
    const viewport = mockViewportWidth(375)
    try {
      const { unmount } = render(<SceneToastRegion />)
      act(() => {
        undoToast()
      })
      expect(screen.getByTestId('scene-toast')).toHaveStyle({ height: '44px' })
      expect(screen.getByRole('button', { name: /Annuler/ })).toHaveStyle({ height: '44px' })
      unmount()
      toastManager.clear()
      viewport.setWidth(1300)
      render(<SceneToastRegion />)
      act(() => {
        undoToast()
      })
      expect(screen.getByTestId('scene-toast')).toHaveStyle({ height: '40px' })
      expect(screen.getByRole('button', { name: /Annuler/ })).toHaveStyle({ height: '30px' })
    } finally {
      viewport.restore()
    }
  })

  it('les nombres du message sont en mono (charte : aucun chiffre en sans-serif)', () => {
    render(<SceneToastRegion />)
    render(<ToastContainer />)
    act(() => {
      toastManager.show('2 répliques supprimées', 'info', UNDO_TOAST_MS, undefined, { placement: 'scene' })
      toastManager.show('12 nœuds supprimés', 'info', 2000)
    })
    const numbers = screen.getAllByTestId('toast-number')
    expect(numbers.map((n) => n.textContent)).toEqual(['2', '12'])
    for (const n of numbers) expect(n.style.fontFamily).not.toBe('')
    expect(within(screen.getByTestId('scene-toast')).getByText(/répliques supprimées/)).toBeInTheDocument()
  })

  it('mouvement réduit : la barre reste immobile', () => {
    document.documentElement.setAttribute('data-motion', 'reduce')
    render(<SceneToastRegion />)
    act(() => {
      undoToast()
    })
    const bar = screen.getByTestId('toast-countdown')
    expect(bar).toHaveAttribute('data-still', 'true')
    expect(bar.style.animation).toBe('none')
    document.documentElement.removeAttribute('data-motion')
  })

  it('hors scène (conteneur global) : même barre ; un toast sans décompte n’en a pas', () => {
    render(<ToastContainer />)
    act(() => {
      undoToast()
      toastManager.show('Disposition appliquée', 'success', 2000)
    })
    expect(screen.getAllByTestId('toast-countdown')).toHaveLength(1)
  })

  it('le toast se retire de lui-même au bout de 6 s', () => {
    vi.useFakeTimers()
    try {
      render(<SceneToastRegion />)
      act(() => {
        undoToast()
      })
      act(() => vi.advanceTimersByTime(UNDO_TOAST_MS - 1))
      expect(toastManager.getToasts()).toHaveLength(1)
      act(() => vi.advanceTimersByTime(1))
      expect(toastManager.getToasts()).toHaveLength(0)
    } finally {
      vi.useRealTimers()
    }
  })
})
