/**
 * `/unity-dialogues` sans dialogue sélectionné : passerelle « SCÈNES » vers l'Accueil (story 20.5, lot C).
 */
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { UnityDialoguesPage } from './UnityDialoguesPage'

vi.mock('./UnityDialogueList', () => ({ UnityDialogueList: () => <div>liste</div> }))

describe('UnityDialoguesPage — état vide', () => {
  it('lien « SCÈNES » vers `/scene`', () => {
    render(<UnityDialoguesPage />)
    const link = screen.getByTestId('scenes-home-link')
    expect(link).toHaveAttribute('href', '/scene')
    expect(link).toHaveTextContent('SCÈNES')
  })
})
