/** Barre de vue en invité : l'emplacement d'« Actions ▾ » reste vide, rien ne l'annonce. */
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SceneViewBar, type SceneViewBarProps } from './SceneViewBar'

const renderBar = (props: Partial<SceneViewBarProps>) =>
  render(<SceneViewBar view="script" onSelectView={vi.fn()} actionsSlotRef={vi.fn()} {...props} />)
const divider = () => screen.getByTestId('scene-view-bar').querySelector(':scope > span[aria-hidden]')

describe('SceneViewBar', () => {
  it('sans Actions ▾ : pas de filet après les onglets, sauf en Jouer qui a ses propres commandes', () => {
    const { rerender } = renderBar({})
    expect(divider()).not.toBeNull()
    rerender(<SceneViewBar view="graphe" onSelectView={vi.fn()} actionsSlotRef={vi.fn()} withActions={false} />)
    expect(divider()).toBeNull()
    rerender(<SceneViewBar view="jouer" onSelectView={vi.fn()} actionsSlotRef={vi.fn()} withActions={false} />)
    expect(divider()).not.toBeNull()
  })

  it('téléphone, sans Actions ▾ ni fil : pas de rangée de commandes vide', () => {
    const { unmount } = renderBar({ compact: true, view: 'graphe' })
    expect(screen.getByTestId('scene-view-bar-row')).toBeInTheDocument()
    unmount()
    renderBar({ compact: true, view: 'graphe', withActions: false })
    expect(screen.queryByTestId('scene-view-bar-row')).toBeNull()
  })
})
