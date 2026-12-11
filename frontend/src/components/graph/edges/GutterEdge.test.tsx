/** Story 20.8 : bout de lien lointain dans la gouttière, bouton qui centre la cible. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { Position, ReactFlowProvider } from 'reactflow'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { GutterEdge } from './GutterEdge'

// Le vrai rend dans un portail que seul un canvas monté fournit.
vi.mock('reactflow', async (importOriginal) => ({
  ...(await importOriginal<typeof import('reactflow')>()),
  EdgeLabelRenderer: ({ children }: { children: ReactNode }) => <foreignObject>{children}</foreignObject>,
}))

const renderEdge = () =>
  render(
    <ReactFlowProvider>
      <svg>
        <GutterEdge
          id="e"
          source="b"
          target="START"
          sourceX={0}
          sourceY={0}
          targetX={0}
          targetY={0}
          sourcePosition={Position.Right}
          targetPosition={Position.Left}
          data={{ gutter: { title: 'Le seuil', ports: ['choice:b0'], index: 0 } }}
        />
      </svg>
    </ReactFlowProvider>
  )

describe('GutterEdge', () => {
  beforeEach(() => useGraphViewStore.getState().clearFocus())

  it('« → TITRE » centre la carte visée', () => {
    renderEdge()
    const button = screen.getByTestId('gutter-link')
    expect(button).toHaveTextContent('→ Le seuil')
    expect(button).toHaveAttribute('aria-label', 'Aller à la carte Le seuil')
    fireEvent.click(button)
    expect(useGraphViewStore.getState().focusQueue).toEqual(['START'])
  })

  it('hors de l’ordre de TAB, toujours cliquable (story 18.9, lot B)', () => {
    renderEdge()
    const button = screen.getByTestId('gutter-link')
    expect(button.tabIndex).toBe(-1)
    expect(button.tagName).toBe('BUTTON')
  })

  it('SUPPR et RETOUR ARRIÈRE n’atteignent pas la carte sélectionnée ; les autres raccourcis passent', () => {
    const keys: string[] = []
    const onKey = (event: KeyboardEvent) => keys.push(event.key)
    window.addEventListener('keydown', onKey)
    try {
      renderEdge()
      const button = screen.getByTestId('gutter-link')
      // React Flow ignore les touches venues de `.nokey`.
      expect(button.closest('.nokey')).not.toBeNull()
      for (const key of ['Delete', 'Backspace', 'k']) fireEvent.keyDown(button, { key })
      expect(keys).toEqual(['k'])
    } finally {
      window.removeEventListener('keydown', onKey)
    }
  })
})
