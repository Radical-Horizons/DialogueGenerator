import { expect, it } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { SkipLink } from './SkipLink'

it('« Aller au contenu » porte le focus dans <main>, sans l’ajouter à l’ordre de TAB', () => {
  render(
    <MemoryRouter>
      <SkipLink />
      <main>Texte</main>
    </MemoryRouter>,
  )
  const link = screen.getByRole('link', { name: 'Aller au contenu' })
  act(() => link.focus())
  expect(fireEvent.click(link)).toBe(false)
  expect(screen.getByRole('main')).toHaveFocus()
  expect(screen.getByRole('main')).toHaveAttribute('tabindex', '-1')
})
