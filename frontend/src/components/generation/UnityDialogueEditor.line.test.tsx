import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { UnityDialogueEditor } from './UnityDialogueEditor'

const minimalJson = JSON.stringify([{ id: 'START', speaker: 'A', line: 'Première ligne' }])

describe('UnityDialogueEditor — dialogue line editing', () => {
  it('conserve un retour à la ligne ajouté après la dernière ligne', async () => {
    const user = userEvent.setup()
    render(<UnityDialogueEditor json_content={minimalJson} />)

    const textarea = screen.getByPlaceholderText('Texte du dialogue...')
    await user.click(textarea)
    await user.keyboard('{End}{Enter}')

    expect(textarea).toHaveValue('Première ligne\n')
  })

  it('conserve les retours à la ligne internes', async () => {
    const user = userEvent.setup()
    render(<UnityDialogueEditor json_content={minimalJson} />)

    const textarea = screen.getByPlaceholderText('Texte du dialogue...')
    await user.clear(textarea)
    await user.type(textarea, 'Ligne 1{Enter}Ligne 2')

    expect(textarea).toHaveValue('Ligne 1\nLigne 2')
  })

  it('sans scène, la réplique reste éditable ici, sans lien « Écrire dans la scène » (story 18.5b)', () => {
    render(<UnityDialogueEditor json_content={minimalJson} />)
    expect(screen.getByPlaceholderText('Texte du dialogue...')).not.toHaveAttribute('readonly')
    expect(screen.queryByTestId('edition-write-in-scene')).not.toBeInTheDocument()
    expect(screen.queryByTestId('edition-line-readonly')).not.toBeInTheDocument()
  })

  it('avec une scène, la réplique se lit seulement et renvoie vers le Script (story 18.5b)', () => {
    render(
      <MemoryRouter>
        <UnityDialogueEditor json_content={minimalJson} openInSceneFilename="forgeron.json" />
      </MemoryRouter>
    )
    expect(screen.queryByPlaceholderText('Texte du dialogue...')).not.toBeInTheDocument()
    expect(screen.getByTestId('edition-line-readonly')).toHaveTextContent('Première ligne')
    expect(screen.getByTestId('edition-write-in-scene')).toHaveAttribute('href', '/scene?scene=forgeron&vue=script')
  })
})
