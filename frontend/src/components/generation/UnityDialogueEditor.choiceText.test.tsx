/**
 * Story 18.6 (A14) : avec une scène, le texte des réponses se lit seulement et renvoie vers le
 * Script ; sans scène (génération non enregistrée), il reste éditable ici.
 */
import { describe, it, expect } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { UnityDialogueEditor } from './UnityDialogueEditor'

const json = JSON.stringify([
  {
    id: 'START',
    speaker: 'A',
    line: 'Bonjour',
    choices: [
      { choiceId: 'c0', text: '*Il hésite.* Oui', targetNode: 'END' },
      { choiceId: 'c1', text: '', targetNode: 'END' },
    ],
  },
])

describe('UnityDialogueEditor — texte des réponses (story 18.6)', () => {
  it('sans scène, le texte d’une réponse reste éditable ici, sans lien', () => {
    render(<UnityDialogueEditor json_content={json} />)
    const fields = screen.getAllByPlaceholderText('Texte du choix...')
    expect(fields).toHaveLength(2)
    fireEvent.change(fields[0], { target: { value: 'Oui, bien sûr' } })
    expect(screen.getAllByPlaceholderText('Texte du choix...')[0]).toHaveValue('Oui, bien sûr')
    expect(screen.queryByTestId('edition-choice-readonly')).not.toBeInTheDocument()
    expect(screen.queryByTestId('edition-choice-write-in-scene-0')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '+ Ajouter un choix' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Supprimer ce choix' })).toHaveLength(2)
  })

  it('avec une scène, le texte des réponses se lit seulement et renvoie vers le Script', () => {
    render(
      <MemoryRouter>
        <UnityDialogueEditor json_content={json} openInSceneFilename="forgeron.json" />
      </MemoryRouter>
    )
    expect(screen.queryByPlaceholderText('Texte du choix...')).not.toBeInTheDocument()
    const views = screen.getAllByTestId('edition-choice-readonly')
    expect(views).toHaveLength(2)
    expect(views[0]).toHaveAttribute('aria-readonly', 'true')
    expect(views[0]).toHaveTextContent('Il hésite.Oui')
    expect(views[0].textContent).not.toContain('*')
    expect(views[1]).toHaveTextContent('Réponse vide')
    expect(screen.getByTestId('edition-choice-write-in-scene-1')).toHaveAttribute(
      'href',
      '/scene?scene=forgeron&vue=script',
    )
    // 18.6 lot B : les réponses s'ajoutent et se suppriment dans la scène.
    expect(screen.queryByRole('button', { name: '+ Ajouter un choix' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Supprimer ce choix' })).not.toBeInTheDocument()
  })
})
