/** Groupe EXEMPLE de l'Accueil (story 11.4) : place, gestes d'un compte, invité, filtre, masqué. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import * as documentsAPI from '../../../api/documents'
import { resetSceneHomeStore, useSceneHomeStore } from '../../../store/sceneHomeStore'
import { useSampleSceneStore } from '../../../store/sampleSceneStore'
import { signInAs } from '../../../testFixtures/accounts'
import { AppProviders } from '../../../testFixtures/AppProviders'
import { SAMPLE_LISTING } from '../../../testFixtures/sampleListing'
import type { UnityDialogueMetadata } from '../../../types/api'
import { SAMPLE_SCENE_ID } from '../../../utils/sampleScene'
import { useAuthStore } from '../../../store/authStore'
import { SceneHome, type SceneHomeProps } from './SceneHome'

const putUserSettingsNamespace = vi.hoisted(() => vi.fn())
vi.mock('../../../api/userSettings', () => ({ putUserSettingsNamespace, getAllUserSettings: vi.fn() }))
vi.mock('../../../api/collections', () => ({ listCollections: vi.fn().mockResolvedValue([]) }))
vi.mock('../../../api/dialogueSearch', () => ({ searchUnityDialogues: vi.fn() }))
vi.mock('../../../api/documents', () => ({ copyDocument: vi.fn() }))

const FORGERON: UnityDialogueMetadata = {
  filename: 'forgeron.json',
  file_path: '',
  size_bytes: 0,
  modified_time: '2026-12-02T09:00:00',
  title: 'Le forgeron',
  reply_count: 19,
}

function renderHome(props: Partial<SceneHomeProps> = {}) {
  const onOpenScene = vi.fn()
  render(
    <SceneHome
      scenes={[]}
      sample={SAMPLE_LISTING}
      isLoading={false}
      loadFailure={null}
      onRetryLoad={vi.fn()}
      canWrite
      onCreateScene={vi.fn()}
      creating={false}
      createError={null}
      onOpenScene={onOpenScene}
      {...props}
    />,
    { wrapper: AppProviders },
  )
  return { onOpenScene }
}

const group = () => screen.queryByTestId('scene-home-sample')

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  resetSceneHomeStore()
  useSampleSceneStore.setState({ hidden: false })
  putUserSettingsNamespace.mockResolvedValue({})
  signInAs('writer')
})

describe('groupe EXEMPLE', () => {
  it('aucune scène : ce que contient l’exemple, Ouvrir, Copier, Masquer ; l’Accueil compte 0 scène', () => {
    const { onOpenScene } = renderHome()
    const sample = within(group() as HTMLElement)
    expect(sample.getByRole('heading', { name: 'EXEMPLE' })).toBeInTheDocument()
    expect(sample.getByRole('heading', { name: 'Le passeur du gué' })).toBeInTheDocument()
    expect(group()).toHaveTextContent(
      'Scène terminée : fiche de scène, réponses, un test à quatre issues et des fins. À ouvrir, à jouer et à copier.',
    )
    expect(group()).toHaveTextContent('11 RÉPLIQUES · 17 FINS · LECTURE SEULE')
    expect(screen.queryAllByTestId('scene-home-item')).toHaveLength(0)
    fireEvent.click(sample.getByRole('button', { name: 'Ouvrir' }))
    expect(onOpenScene).toHaveBeenCalledWith({ filename: SAMPLE_SCENE_ID })
    expect(sample.getByRole('button', { name: 'Copier la scène' })).toBeInTheDocument()
    expect(sample.getByRole('button', { name: 'Masquer' })).toBeInTheDocument()
  })

  it.each(['couvertures', 'liste'] as const)('sous des scènes, vue %s : hors du compte, ni case ni menu ⋯', (view) => {
    useSceneHomeStore.setState({ view })
    renderHome({ scenes: [FORGERON] })
    expect(screen.getByTestId('scene-home-summary')).toHaveTextContent('1 SCÈNE · 19 RÉPLIQUES')
    expect(screen.getAllByTestId('scene-home-item')).toHaveLength(1)
    expect(group()).toHaveTextContent('11 RÉPLIQUES · LECTURE SEULE')
    expect(within(group() as HTMLElement).queryByRole('checkbox')).toBeNull()
    expect(within(group() as HTMLElement).queryByTestId('scene-home-item-menu')).toBeNull()
    const items = screen.getAllByTestId('scene-home-item')
    expect(items[0].compareDocumentPosition(group() as HTMLElement)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('un filtre actif le cache : il n’en est pas un résultat', () => {
    useSceneHomeStore.getState().setFilters({ query: 'forgeron' })
    renderHome({ scenes: [FORGERON] })
    expect(group()).toBeNull()
  })

  it('« Masquer » : gardé dans le compte, et dit où le réafficher', async () => {
    renderHome()
    fireEvent.click(screen.getByRole('button', { name: 'Masquer' }))
    expect(group()).toBeNull()
    expect(screen.getByRole('button', { name: /Nouvelle scène/ })).toHaveFocus()
    await waitFor(() =>
      expect(putUserSettingsNamespace).toHaveBeenCalledWith('interface', { sample_scene: { hidden: true } }),
    )
  })

  it('« Masquer » sous des scènes : le focus passe à la scène voisine', () => {
    renderHome({ scenes: [FORGERON] })
    fireEvent.click(screen.getByRole('button', { name: 'Masquer' }))
    expect(group()).toBeNull()
    expect(screen.getByTestId('scene-home-item')).toHaveFocus()
  })

  it('invité : ouvre et joue, sans copier ni masquer ; un choix laissé sur ce poste ne le concerne pas', () => {
    useAuthStore.setState({ isAuthenticated: true, user: { id: 'g', username: 'invité', role: 'guest', is_active: true } })
    useSampleSceneStore.setState({ hidden: true })
    renderHome({ canWrite: false, onCreateScene: undefined })
    expect(screen.getByText("L'équipe n'a ouvert aucune scène aux invités.")).toBeInTheDocument()
    expect(group()).toHaveTextContent('des fins. À ouvrir et à jouer.')
    const sample = within(group() as HTMLElement)
    expect(sample.getAllByRole('button').map((button) => button.textContent)).toEqual(['Ouvrir'])
  })

  it('« Copier la scène » demande la copie de l’exemple', async () => {
    vi.mocked(documentsAPI.copyDocument).mockResolvedValue({ documentId: 'copie-1', title: 'Le passeur du gué (copie)' })
    renderHome()
    fireEvent.click(screen.getByRole('button', { name: 'Copier la scène' }))
    await waitFor(() => expect(documentsAPI.copyDocument).toHaveBeenCalledWith(SAMPLE_SCENE_ID))
  })
})
