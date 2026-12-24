/**
 * Section Templates de `/profils` (story 20.27 lot B).
 */
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('../generation/PresetSelector', () => ({
  PresetSelector: (props: { mode?: string }) => <div data-testid="catalog" data-mode={props.mode} />,
}))

import { TemplatesSection } from './TemplatesSection'

describe('TemplatesSection', () => {
  it('catalogue en mode gestion', () => {
    render(<TemplatesSection narrow={false} />)
    expect(screen.getByTestId('catalog')).toHaveAttribute('data-mode', 'manage')
  })
})
