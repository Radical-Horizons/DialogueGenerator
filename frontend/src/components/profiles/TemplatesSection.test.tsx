/**
 * Section Templates de `/profils` (story 20.27 lot B).
 */
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { useTemplatesNarrow } from '../generation/TemplatesNarrowContext'

vi.mock('../generation/TemplateCatalog', () => ({
  TemplateCatalog: ({ stacked }: { stacked: boolean }) => (
    <div data-testid="catalog" data-stacked={String(stacked)} data-narrow={String(useTemplatesNarrow())} />
  ),
}))

import { TemplatesSection } from './TemplatesSection'

describe('TemplatesSection', () => {
  it.each([
    [true, true],
    [true, false],
    [false, false],
  ])('le catalogue suit la largeur de la page (empilée : %s, téléphone : %s)', (stacked, narrow) => {
    render(<TemplatesSection stacked={stacked} narrow={narrow} />)
    expect(screen.getByTestId('catalog')).toHaveAttribute('data-stacked', String(stacked))
    expect(screen.getByTestId('catalog')).toHaveAttribute('data-narrow', String(narrow))
  })

  it('le filet du haut s’arrête où s’arrêtent la barre et la liste : une seule largeur, bornée', () => {
    render(<TemplatesSection stacked={false} narrow={false} />)
    const section = screen.getByTestId('templates-section')
    expect(section).toHaveStyle({ maxWidth: '1154px' })
    expect(section).toContainElement(screen.getByTestId('catalog'))
  })
})
