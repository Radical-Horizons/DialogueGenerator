/**
 * Story 20.18 lot B (R7-B1) : un appui long sur le texte écrit sur place (rendu ou champ ouvert),
 * ou sur un `[role="button"]` de la carte, n'ouvre pas le menu du nœud ; le nœud lui-même, qui porte
 * `role="button"` dans React Flow, le garde.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import {
  CONTEXT_MENU_LONG_PRESS_MS,
  isLongPressExempt,
  useGraphContextMenuLongPress,
} from './useGraphContextMenuLongPress'

function Canvas({ onNode, onPane = vi.fn() }: { onNode: (id: string) => void; onPane?: () => void }) {
  const handlers = useGraphContextMenuLongPress({ enabled: true, onNodeLongPress: onNode, onPaneLongPress: onPane })
  return (
    <div
      onPointerDownCapture={handlers.onPointerDownCapture}
      onPointerUpCapture={handlers.onPointerUpCapture}
    >
      <div className="react-flow__node" role="button" data-id="N1" data-testid="node">
        <header data-testid="header">EN-TÊTE</header>
        <div className="dg-in-situ-read nodrag nopan" role="button" data-testid="read">
          Réplique rendue
        </div>
        <textarea className="dg-in-situ-field" data-testid="field" />
        <span className="dg-in-situ-read" data-testid="speaker-read">
          GRISH
        </span>
        <div role="button" data-testid="role-button">
          Autre lecture
        </div>
      </div>
      {/* Lien focalisable de la section Graphe de `/` (`edgesFocusable`), dans le pane : React Flow lui donne ce rôle. */}
      <div className="react-flow__pane">
        <svg>
          <g className="react-flow__edge" role="button" data-testid="edge">
            <path data-testid="edge-path" d="M0 0L10 10" />
          </g>
        </svg>
      </div>
    </div>
  )
}

const touchDown = (element: Element) =>
  element.dispatchEvent(
    new PointerEvent('pointerdown', { bubbles: true, clientX: 10, clientY: 10, pointerId: 1, pointerType: 'touch' })
  )

describe('useGraphContextMenuLongPress — exemptions (story 20.18 lot B)', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it.each(['read', 'field', 'speaker-read', 'role-button'])('appui long sur « %s » : aucun menu du nœud', (testId) => {
    const onNode = vi.fn()
    const { getByTestId } = render(<Canvas onNode={onNode} />)
    act(() => {
      touchDown(getByTestId(testId))
      vi.advanceTimersByTime(CONTEXT_MENU_LONG_PRESS_MS + 50)
    })
    expect(onNode).not.toHaveBeenCalled()
  })

  it.each(['node', 'header'])('appui long sur « %s » : le menu du nœud s’ouvre', (testId) => {
    const onNode = vi.fn()
    const { getByTestId } = render(<Canvas onNode={onNode} />)
    act(() => {
      touchDown(getByTestId(testId))
      vi.advanceTimersByTime(CONTEXT_MENU_LONG_PRESS_MS + 50)
    })
    expect(onNode).toHaveBeenCalledWith('N1', 10, 10)
  })

  it('appui long sur un lien focalisable (rôle bouton de React Flow) : le menu du canvas s’ouvre', () => {
    const onNode = vi.fn()
    const onPane = vi.fn()
    const { getByTestId } = render(<Canvas onNode={onNode} onPane={onPane} />)
    expect(isLongPressExempt(getByTestId('edge-path'))).toBe(false)
    act(() => {
      touchDown(getByTestId('edge-path'))
      vi.advanceTimersByTime(CONTEXT_MENU_LONG_PRESS_MS + 50)
    })
    expect(onNode).not.toHaveBeenCalled()
    expect(onPane).toHaveBeenCalledWith(10, 10)
  })

  it('isLongPressExempt : le nœud React Flow n’est pas exempté par son propre rôle', () => {
    const node = document.createElement('div')
    node.className = 'react-flow__node'
    node.setAttribute('role', 'button')
    const inner = document.createElement('span')
    node.appendChild(inner)
    expect(isLongPressExempt(node)).toBe(false)
    expect(isLongPressExempt(inner)).toBe(false)
  })
})
