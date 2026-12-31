/** Barre de vue en invité : en Script, l'emplacement d'« Actions ▾ » reste vide, rien ne l'annonce. */
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SceneViewBar, type SceneViewBarProps } from './SceneViewBar'

const renderBar = (props: Partial<SceneViewBarProps>) =>
  render(<SceneViewBar view="script" onSelectView={vi.fn()} actionsSlotRef={vi.fn()} {...props} />)
const divider = () => screen.getByTestId('scene-view-bar').querySelector(':scope > span[aria-hidden]')

describe('SceneViewBar', () => {
  it('sans Actions ▾ : pas de filet en Script ; Graphe et Jouer ont leurs commandes', () => {
    const { rerender } = renderBar({})
    expect(divider()).not.toBeNull()
    rerender(<SceneViewBar view="script" onSelectView={vi.fn()} actionsSlotRef={vi.fn()} withActions={false} />)
    expect(divider()).toBeNull()
    rerender(<SceneViewBar view="graphe" onSelectView={vi.fn()} actionsSlotRef={vi.fn()} withActions={false} />)
    expect(divider()).not.toBeNull()
    rerender(<SceneViewBar view="jouer" onSelectView={vi.fn()} actionsSlotRef={vi.fn()} withActions={false} />)
    expect(divider()).not.toBeNull()
  })

  it('téléphone, invité en Graphe : la rangée de commandes reste, « Rechercher » y vit', () => {
    renderBar({ compact: true, view: 'graphe', withActions: false })
    expect(screen.getByTestId('scene-view-bar-actions')).toBeInTheDocument()
  })
})
