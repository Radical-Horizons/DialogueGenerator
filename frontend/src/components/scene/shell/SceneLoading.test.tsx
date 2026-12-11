/**
 * Chargement de la scène (board `Etats` 05, story 20.10) : la rangée mono puis des filets d'un
 * pixel, sans spinner ; partagé par le Script, la vue Graphe et l'attente de la liste des scènes.
 */
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { SceneLoading } from './SceneLoading'
import { sceneLoadingLabel } from './sceneLoadingLabel'

describe('SceneLoading', () => {
  it('libellé : nombre de répliques groupé, singulier, ou rien', () => {
    expect(sceneLoadingLabel(1240)).toMatch(/^CHARGEMENT · 1\s240 RÉPLIQUES$/u)
    expect(sceneLoadingLabel(1)).toBe('CHARGEMENT · 1 RÉPLIQUE')
    expect(sceneLoadingLabel(null)).toBe('CHARGEMENT')
  })

  it('rangée `status`, filets décoratifs, aucun spinner', () => {
    const { container } = render(<SceneLoading replyCount={19} />)
    const wrapper = screen.getByTestId('scene-loading')
    expect(wrapper).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByRole('status')).toHaveTextContent('CHARGEMENT · 19 RÉPLIQUES')
    const rules = container.querySelectorAll('[aria-hidden="true"] > span')
    expect(rules.length).toBeGreaterThanOrEqual(3)
    for (const rule of rules) expect((rule as HTMLElement).style.height).toBe('1px')
    expect(container.querySelector('svg, [class*="spin"]')).toBeNull()
  })
})
