/**
 * Section Templates de `/profils` (story 20.27 lot B).
 */
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { useTemplatesNarrow } from '../generation/TemplatesNarrowContext'

vi.mock('../generation/TemplateCatalog', () => ({
  TemplateCatalog: () => <div data-testid="catalog" data-narrow={String(useTemplatesNarrow())} />,
}))

import { TemplatesSection } from './TemplatesSection'

describe('TemplatesSection', () => {
  it.each([true, false])('le catalogue suit la largeur de la page (étroite : %s)', (narrow) => {
    render(<TemplatesSection narrow={narrow} />)
    expect(screen.getByTestId('catalog')).toHaveAttribute('data-narrow', String(narrow))
  })
})
