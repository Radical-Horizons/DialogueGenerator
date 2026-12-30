import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useGraphStore } from '../../store/graphStore'
import type { ValidationErrorDetail } from '../../types/graph'
import { GraphHealthBadge } from './GraphHealthBadge'

const issue = (type: string, more: Partial<ValidationErrorDetail> = {}): ValidationErrorDetail => ({
  type,
  message: type,
  severity: 'warning',
  ...more,
})

const toggle = vi.fn()

function badgeFor(validationErrors: ValidationErrorDetail[], intentionalCycles: string[] = []) {
  act(() => useGraphStore.setState({ validationErrors, intentionalCycles }))
  render(<GraphHealthBadge showValidationPanel={false} setShowValidationPanel={toggle} />)
  return screen.queryByTestId('graph-health-badge')
}

describe('GraphHealthBadge', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    toggle.mockClear()
  })

  it('aucun problème : rien, la barre d’état le dit déjà', () => {
    expect(badgeFor([])).toBeNull()
  })

  it.each(['orphan_node', 'unreachable_node', 'dead_end_node', 'broken_reference', 'missing_dialogue_text', 'cul_de_sac_node'])(
    '%s : compté par la barre d’état ou simple fin, rien ici',
    (type) => {
      expect(badgeFor([issue(type, { node_id: 'n1' })])).toBeNull()
    },
  )

  it('ses problèmes propres se nomment ; un clic ouvre le détail', () => {
    const badge = badgeFor([issue('cycle_detected', { cycle_id: 'c1' }), issue('orphan_node')])!
    expect(badge).toHaveTextContent('1 cycle')
    fireEvent.click(badge)
    expect(toggle).toHaveBeenCalledTimes(1)
  })

  it('un cycle marqué voulu ne se montre plus', () => {
    expect(badgeFor([issue('cycle_detected', { cycle_id: 'c1' })], ['c1'])).toBeNull()
  })

  it('plusieurs sortes : un compte commun, sans « erreur » ni « avertissement »', () => {
    expect(badgeFor([issue('cycle_detected'), issue('missing_test', { severity: 'error' })])).toHaveTextContent(
      /^2 points à vérifier$/,
    )
  })
})
