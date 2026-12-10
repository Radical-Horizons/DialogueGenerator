import { describe, it, expect, vi } from 'vitest'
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

  it('locuteur : écrit ici sans scène, en lecture avec « Écrire dans la scène » sinon (story 18.7)', async () => {
    const user = userEvent.setup()
    const onContentChange = vi.fn()
    const { unmount } = render(
      <UnityDialogueEditor json_content={minimalJson} onContentChange={onContentChange} />
    )
    const speaker = screen.getByRole('textbox', { name: 'Speaker (ID du personnage):' })
    expect(speaker).toHaveValue('A')
    await user.clear(speaker)
    await user.type(speaker, 'Korga')
    expect(speaker).toHaveValue('Korga')
    expect(JSON.parse(onContentChange.mock.lastCall![0])).toMatchObject([
      { id: 'START', speaker: 'Korga', line: 'Première ligne' },
    ])
    expect(screen.queryByTestId('edition-write-speaker-in-scene')).not.toBeInTheDocument()
    unmount()

    render(
      <MemoryRouter>
        <UnityDialogueEditor json_content={minimalJson} openInSceneFilename="forgeron.json" />
      </MemoryRouter>
    )
    expect(screen.queryByPlaceholderText('ex: NPC_1, Player, Narrator')).not.toBeInTheDocument()
    const readOnlySpeaker = screen.getByRole('textbox', { name: 'Speaker (ID du personnage):' })
    expect(readOnlySpeaker).toBe(screen.getByTestId('edition-speaker-readonly'))
    expect(readOnlySpeaker).toHaveAttribute('aria-readonly', 'true')
    expect(readOnlySpeaker).toHaveTextContent(/^A$/)
    expect(screen.getByTestId('edition-write-speaker-in-scene')).toHaveAttribute(
      'href',
      '/scene?scene=forgeron&vue=script',
    )
  })
})
