/**
 * Éditeur d'une voix (story 20.27 lot B) : enregistrement seul (800 ms, blur), nom vide dit en
 * place, échec qui garde la saisie, statut, suppression confirmée, invité en lecture.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { AuthorProfile } from '../../api/authorProfiles'
import type { SettingsSaveState } from '../settings/settingsModel'
import { useSceneProfileStore } from '../../store/sceneProfileStore'

vi.mock('../../api/authorProfiles', () => ({
  updateAuthorProfileApi: vi.fn(),
  deleteAuthorProfileApi: vi.fn(),
  listAuthorProfilesApi: vi.fn().mockResolvedValue([]),
  listPrebuiltAuthorProfilesApi: vi.fn().mockResolvedValue([]),
}))

import { deleteAuthorProfileApi, updateAuthorProfileApi } from '../../api/authorProfiles'
import { VoiceEditor } from './VoiceEditor'
import { VOICE_CONTENT_MAX_LENGTH, VOICE_NAME_REQUIRED, VOICE_SAVE_DELAY_MS } from './profilesModel'

const VOICE: AuthorProfile = {
  id: 'v1',
  name: 'Sobre',
  description: '',
  content: 'Phrases courtes.',
  metadata: { created: '2026-12-01T10:00:00Z', modified: '2026-12-01T10:00:00Z' },
  visibility: 'shared',
  relation: 'owned',
}

const sceneLoad = vi.fn().mockResolvedValue(undefined)

function renderEditor(overrides: Partial<Parameters<typeof VoiceEditor>[0]> = {}) {
  const states: SettingsSaveState[] = []
  const onChanged = vi.fn()
  const onDeleted = vi.fn()
  render(
    <VoiceEditor
      profile={VOICE}
      readOnly={false}
      onChanged={onChanged}
      onDeleted={onDeleted}
      onSaveStateChange={(s) => states.push(s)}
      {...overrides}
    />,
  )
  return { states, onChanged, onDeleted, last: () => states.at(-1) }
}

beforeEach(() => {
  vi.mocked(updateAuthorProfileApi).mockImplementation(async (_id, body) => ({ ...VOICE, ...body }))
  vi.mocked(deleteAuthorProfileApi).mockResolvedValue(undefined)
  sceneLoad.mockClear()
  useSceneProfileStore.setState({ load: sceneLoad })
})

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('VoiceEditor', () => {
  it('texte : un seul PUT 800 ms après la dernière frappe, puis ENREGISTRÉ et relecture des voix de la scène', async () => {
    vi.useFakeTimers()
    const { onChanged, last } = renderEditor()
    const field = screen.getByTestId('voice-editor-content')
    fireEvent.change(field, { target: { value: 'Phrases' } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400)
    })
    fireEvent.change(field, { target: { value: 'Phrases longues.' } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(VOICE_SAVE_DELAY_MS - 10)
    })
    expect(updateAuthorProfileApi).not.toHaveBeenCalled()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20)
    })
    expect(updateAuthorProfileApi).toHaveBeenCalledTimes(1)
    expect(updateAuthorProfileApi).toHaveBeenCalledWith('v1', { content: 'Phrases longues.' })
    expect(last()).toMatchObject({ status: 'saved' })
    expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ content: 'Phrases longues.' }))
    expect(sceneLoad).toHaveBeenCalled()
  })

  it('blur : part aussitôt ; rien de changé, rien n’est envoyé', async () => {
    renderEditor()
    fireEvent.blur(screen.getByTestId('voice-editor-name'))
    expect(updateAuthorProfileApi).not.toHaveBeenCalled()

    fireEvent.change(screen.getByTestId('voice-editor-name'), { target: { value: '  Sèche ' } })
    fireEvent.blur(screen.getByTestId('voice-editor-name'))
    await waitFor(() => expect(updateAuthorProfileApi).toHaveBeenCalledWith('v1', { name: 'Sèche' }))
  })

  it('nom vide : dit en place, aucun envoi', async () => {
    const { last } = renderEditor()
    fireEvent.change(screen.getByTestId('voice-editor-name'), { target: { value: '  ' } })
    fireEvent.blur(screen.getByTestId('voice-editor-name'))
    expect(screen.getByTestId('voice-editor-name-error')).toHaveTextContent(VOICE_NAME_REQUIRED)
    expect(last()).toEqual({ status: 'error', reason: 'NOM VIDE' })
    await act(async () => {
      await Promise.resolve()
    })
    expect(updateAuthorProfileApi).not.toHaveBeenCalled()
  })

  it('échec : NON ENREGISTRÉ avec la raison, saisie gardée, renvoi au blur', async () => {
    vi.mocked(updateAuthorProfileApi).mockRejectedValueOnce(new Error('Serveur indisponible'))
    const { last } = renderEditor()
    const field = screen.getByTestId('voice-editor-content')
    fireEvent.change(field, { target: { value: 'Autre texte' } })
    fireEvent.blur(field)
    await waitFor(() => expect(last()).toEqual({ status: 'error', reason: 'Serveur indisponible' }))
    expect(field).toHaveValue('Autre texte')

    fireEvent.blur(field)
    await waitFor(() => expect(updateAuthorProfileApi).toHaveBeenCalledTimes(2))
    expect(updateAuthorProfileApi).toHaveBeenLastCalledWith('v1', { content: 'Autre texte' })
    await waitFor(() => expect(last()).toMatchObject({ status: 'saved' }))
  })

  it('Privée : le statut part au clic', async () => {
    renderEditor()
    expect(screen.getByTestId('voice-editor-visibility-shared')).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByTestId('voice-editor-visibility-private'))
    await waitFor(() => expect(updateAuthorProfileApi).toHaveBeenCalledWith('v1', { visibility: 'private' }))
    expect(screen.getByTestId('voice-editor-visibility-private')).toHaveAttribute('aria-checked', 'true')
  })

  it('Supprimer : confirmé, puis retiré de la liste', async () => {
    const { onDeleted } = renderEditor()
    fireEvent.click(screen.getByTestId('voice-editor-delete'))
    expect(deleteAuthorProfileApi).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'))
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith('v1'))
    expect(deleteAuthorProfileApi).toHaveBeenCalledWith('v1')
    expect(sceneLoad).toHaveBeenCalled()
  })

  it('Supprimer en échec : la raison reste dans la confirmation', async () => {
    vi.mocked(deleteAuthorProfileApi).mockRejectedValueOnce(new Error('Interdit'))
    const { onDeleted } = renderEditor()
    fireEvent.click(screen.getByTestId('voice-editor-delete'))
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'))
    expect(await screen.findByTestId('voice-editor-delete-error')).toHaveTextContent('Interdit')
    expect(onDeleted).not.toHaveBeenCalled()
  })

  it('invité : texte lisible, aucun champ ni bouton d’écriture', () => {
    renderEditor({ readOnly: true })
    expect(screen.getByTestId('voice-editor')).toHaveAttribute('data-readonly', 'true')
    expect(screen.getByText('Phrases courtes.')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByTestId('voice-editor-delete')).toBeNull()
    expect(screen.queryByTestId('voice-editor-visibility-private')).toBeNull()
  })

  it('changer de voix avant les 800 ms n’abandonne pas la frappe', async () => {
    vi.useFakeTimers()
    const { unmount } = render(
      <VoiceEditor profile={VOICE} readOnly={false} onChanged={vi.fn()} onDeleted={vi.fn()} />,
    )
    fireEvent.change(screen.getByTestId('voice-editor-content'), { target: { value: 'Frappe en cours' } })
    unmount()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(updateAuthorProfileApi).toHaveBeenCalledWith('v1', { content: 'Frappe en cours' })
  })

  it('Supprimer pendant un PUT en vol : la file est vidée, le PUT fini d’abord, un seul DELETE', async () => {
    let resolveUpdate: ((value: AuthorProfile) => void) | undefined
    vi.mocked(updateAuthorProfileApi).mockImplementationOnce(
      () =>
        new Promise<AuthorProfile>((resolve) => {
          resolveUpdate = resolve
        }),
    )
    const { onDeleted } = renderEditor()
    const field = screen.getByTestId('voice-editor-content')
    fireEvent.change(field, { target: { value: 'Un' } })
    fireEvent.blur(field)
    fireEvent.change(field, { target: { value: 'Deux' } })
    fireEvent.blur(field)
    expect(updateAuthorProfileApi).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByTestId('voice-editor-delete'))
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'))
    expect(screen.getByTestId('confirm-dialog-confirm')).toBeDisabled()
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'))
    await act(async () => {
      await Promise.resolve()
    })
    expect(deleteAuthorProfileApi).not.toHaveBeenCalled()

    await act(async () => {
      resolveUpdate?.({ ...VOICE, content: 'Un' })
    })
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith('v1'))
    expect(deleteAuthorProfileApi).toHaveBeenCalledTimes(1)
    // La frappe en file ne part pas vers la voix supprimée.
    expect(updateAuthorProfileApi).toHaveBeenCalledTimes(1)
  })

  it('Privée refusée par le serveur : le statut revient à Partagée', async () => {
    vi.mocked(updateAuthorProfileApi).mockRejectedValueOnce(new Error('Interdit'))
    const { last } = renderEditor()
    fireEvent.click(screen.getByTestId('voice-editor-visibility-private'))
    await waitFor(() => expect(last()).toEqual({ status: 'error', reason: 'Interdit' }))
    expect(screen.getByTestId('voice-editor-visibility-shared')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('voice-editor-visibility-private')).toHaveAttribute('aria-checked', 'false')
  })

  it('échec puis changement de voix : le texte non enregistré repart au démontage', async () => {
    vi.mocked(updateAuthorProfileApi).mockRejectedValueOnce(new Error('Serveur indisponible'))
    const { unmount } = render(
      <VoiceEditor profile={VOICE} readOnly={false} onChanged={vi.fn()} onDeleted={vi.fn()} />,
    )
    const field = screen.getByTestId('voice-editor-content')
    fireEvent.change(field, { target: { value: 'Texte à garder' } })
    fireEvent.blur(field)
    await waitFor(() => expect(updateAuthorProfileApi).toHaveBeenCalledTimes(1))
    await act(async () => {
      await Promise.resolve()
    })
    unmount()
    await waitFor(() => expect(updateAuthorProfileApi).toHaveBeenCalledTimes(2))
    expect(updateAuthorProfileApi).toHaveBeenLastCalledWith('v1', { content: 'Texte à garder' })
  })

  it('texte borné à la limite du serveur', () => {
    renderEditor()
    expect(screen.getByTestId('voice-editor-content')).toHaveAttribute('maxLength', String(VOICE_CONTENT_MAX_LENGTH))
  })

  it('voix qu’on vient de créer : le nom s’ouvre une fois, la demande est rendue', () => {
    const onNameAutoFocused = vi.fn()
    renderEditor({ autoFocusName: true, onNameAutoFocused })
    expect(screen.getByTestId('voice-editor-name')).toHaveFocus()
    expect(onNameAutoFocused).toHaveBeenCalledTimes(1)
  })
})
