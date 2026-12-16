import { afterEach, describe, expect, it, vi } from 'vitest'
import { useGraphViewStore } from '../../store/graphViewStore'
import { bringCardSpanToWriteTier } from './enterTextCard'

/** Carte rendue en (300, 100), 360 × 300, dans un canvas de 1000 × 700. */
function mount(viewport: { x: number; y: number; zoom: number }) {
  const setCenter = vi.fn()
  useGraphViewStore.setState({
    reactFlowInstance: {
      getViewport: () => viewport,
      setCenter,
      getNode: () => ({ positionAbsolute: { x: 300, y: 100 }, width: 360, height: 300 }),
    } as never,
    canvasElement: { clientWidth: 1000, clientHeight: 700 } as never,
  })
  return setCenter
}

describe('bringCardSpanToWriteTier — la carte et son emplacement ensemble dans la vue (20.11 lot B)', () => {
  afterEach(() => useGraphViewStore.setState({ reactFlowInstance: null, canvasElement: null }))

  it('au palier « écrire », carte et emplacement entiers : la vue ne bouge pas', () => {
    const setCenter = mount({ x: -200, y: 0, zoom: 1 })
    bringCardSpanToWriteTier('START', 0, 820)
    expect(setCenter).not.toHaveBeenCalled()
  })

  it('emplacement hors de la vue : centrée sur la carte et l’emplacement, zoom gardé', () => {
    const setCenter = mount({ x: 0, y: 0, zoom: 1 })
    bringCardSpanToWriteTier('START', 0, 820)
    expect(setCenter).toHaveBeenCalledWith(710, 250, { zoom: 1, duration: 0 })
  })

  it('sous le palier « écrire » : 100 %, même cadrage en un seul appel', () => {
    const setCenter = mount({ x: 0, y: 0, zoom: 0.4 })
    bringCardSpanToWriteTier('START', 0, 820)
    expect(setCenter).toHaveBeenCalledTimes(1)
    expect(setCenter).toHaveBeenCalledWith(710, 250, { zoom: 1, duration: 0 })
  })

  it('zoomée au-delà de 100 % : recule jusqu’à faire tenir la carte et l’emplacement, jamais sous 100 %', () => {
    const fits = mount({ x: 0, y: 0, zoom: 1.95 })
    bringCardSpanToWriteTier('START', 0, 820)
    const [, , fitted] = fits.mock.calls[0]
    expect(fitted.zoom).toBeGreaterThan(1)
    expect(820 * fitted.zoom).toBeLessThanOrEqual(1000)

    const floor = mount({ x: 0, y: 0, zoom: 1.95 })
    bringCardSpanToWriteTier('START', 0, 1200)
    expect(floor).toHaveBeenCalledWith(300 + 480, 250, { zoom: 1, duration: 0 })
  })

  it('plus large que la vue : la carte à la marge gauche', () => {
    const setCenter = mount({ x: 0, y: 0, zoom: 1 })
    bringCardSpanToWriteTier('START', 0, 1200)
    expect(setCenter).toHaveBeenCalledWith(300 + 480, 250, { zoom: 1, duration: 0 })
  })
})
