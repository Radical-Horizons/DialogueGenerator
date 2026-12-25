import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Badge } from './Badge'

describe('Badge', () => {
  it('le style de l’appelant l’emporte sur la variante', () => {
    render(
      <Badge variant="info" size="md" title="Sélection" style={{ color: 'rgb(255, 0, 0)' }}>
        3 nœuds
      </Badge>,
    )
    const badge = screen.getByTitle('Sélection')
    expect(badge).toHaveTextContent('3 nœuds')
    expect(badge).toHaveStyle({ display: 'inline-flex', color: 'rgb(255, 0, 0)' })
  })
})
