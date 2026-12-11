/**
 * Export du graphe en image : options passées à html-to-image.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { exportGraphToPNG, exportGraphToSVG } from './graphExport'

const htmlToImage = vi.hoisted(() => ({
  toPng: vi.fn(),
  toSvg: vi.fn(),
}))
vi.mock('html-to-image', () => htmlToImage)

type Options = { filter: (node: HTMLElement) => boolean; backgroundColor: string }

const EXPORTS = [
  ['PNG', exportGraphToPNG, htmlToImage.toPng],
  ['SVG', exportGraphToSVG, htmlToImage.toSvg],
] as const

describe.each(EXPORTS)('export %s', (_format, exportGraph, render) => {
  beforeEach(() => {
    document.body.innerHTML = '<div class="react-flow"></div>'
    render.mockReset().mockResolvedValue('data:,')
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  const options = async (): Promise<Options> => {
    await exportGraph(null, 'graphe')
    return render.mock.calls[0][1] as Options
  }

  // html-to-image applique le filtre à tous les enfants, texte compris : un nœud texte
  // n'a pas de `classList`, et l'export entier échouait.
  it('garde les nœuds texte et écarte contrôles et minimap', async () => {
    const { filter } = await options()
    const element = (className: string) => {
      const node = document.createElement('div')
      node.className = className
      return node
    }

    expect(filter(document.createTextNode('React Flow') as unknown as HTMLElement)).toBe(true)
    expect(filter(element('react-flow__node'))).toBe(true)
    expect(filter(element('react-flow__controls'))).toBe(false)
    expect(filter(element('react-flow__minimap'))).toBe(false)
  })

  // Story 18.11 : barrette de zoom et cadre de la carte de la scène sont du chrome.
  it('écarte le chrome marqué `data-export-exclude`', async () => {
    const { filter } = await options()
    const chrome = document.createElement('div')
    chrome.setAttribute('data-export-exclude', 'true')
    expect(filter(chrome)).toBe(false)
    expect(filter(document.createComment('commentaire') as unknown as HTMLElement)).toBe(true)
  })

  it('un champ ouvert dans le canvas rend son focus, et la capture attend deux images', async () => {
    document.body.innerHTML = '<div class="react-flow"><textarea></textarea></div><input id="dehors" />'
    const field = document.querySelector('textarea') as HTMLTextAreaElement
    field.focus()
    const blurred: string[] = []
    field.addEventListener('blur', () => blurred.push('blur'))
    let frames = 0
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames += 1
      setTimeout(() => callback(0), 0)
      return frames
    })
    render.mockImplementation(async () => {
      blurred.push(`capture après ${frames} images`)
      return 'data:,'
    })

    await exportGraph(null, 'graphe')
    expect(blurred).toEqual(['blur', 'capture après 2 images'])
    expect(document.activeElement).not.toBe(field)
  })

  it('un focus hors du canvas reste où il est, sans attente', async () => {
    document.body.innerHTML = '<div class="react-flow"></div><input id="dehors" />'
    const outside = document.getElementById('dehors') as HTMLInputElement
    outside.focus()
    const raf = vi.spyOn(window, 'requestAnimationFrame')
    await exportGraph(null, 'graphe')
    expect(outside).toHaveFocus()
    expect(raf).not.toHaveBeenCalled()
  })
})
