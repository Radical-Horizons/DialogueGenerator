/** Nouvelle scène : le curseur va au titre, texte sélectionné, une seule fois et chargement fini. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { AppProviders } from '../testFixtures/AppProviders'
import { SceneTitleField } from '../components/scene/SceneTitleField'
import { putDocument } from '../api/documents'
import { useAuthStore } from '../store/authStore'
import { useGraphStore } from '../store/graphStore'
import { useOpenSceneEntry } from '../components/scene/shell/useSceneList'
import { listUnityDialogues } from '../api/unityDialogues'
import type { UnityDialogueListResponse } from '../types/api'
import type { NewSceneSource } from '../utils/createScene'
import { useNewScene, useNewSceneStore } from './useNewScene'

vi.mock('../api/unityDialogues', () => ({ listUnityDialogues: vi.fn() }))
vi.mock('../api/documents', () => ({ putDocument: vi.fn().mockResolvedValue({ revision: 1 }) }))

const field = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Titre de la scène' })
const requested = () => useNewSceneStore.getState().titleToWrite

async function create(source?: NewSceneSource) {
  const { result } = renderHook(() => useNewScene(), { wrapper: AppProviders })
  await act(() => result.current.createNewScene(source))
}

beforeEach(() => {
  useAuthStore.setState({ isAuthenticated: true, user: { id: 'w', username: 'marc', role: 'writer', is_active: true } })
  useGraphStore.getState().resetGraph()
  useNewSceneStore.setState({ creating: false, error: null, titleToWrite: null })
})

describe('titre d’une nouvelle scène', () => {
  it('la scène chargée prend le curseur, titre sélectionné ; remontée, elle ne le reprend pas', async () => {
    await create()
    const id = requested()
    expect(id).toMatch(/^scene_[0-9a-f]{8}$/)

    // L'ancienne scène, encore affichée pendant le chargement, ne le prend pas.
    useGraphStore.setState({ documentId: 'forgeron' })
    const { unmount } = render(<SceneTitleField title="Forgeron" readOnly={false} />)
    expect(field()).not.toHaveFocus()
    unmount()

    useGraphStore.setState({ documentId: id })
    const opened = render(<SceneTitleField title="Nouvelle scène" readOnly={false} />)
    expect(field()).toHaveFocus()
    expect([field().selectionStart, field().selectionEnd]).toEqual([0, 'Nouvelle scène'.length])
    fireEvent.blur(field())
    opened.unmount()

    render(<SceneTitleField title="Nouvelle scène" readOnly={false} />)
    expect(field()).not.toHaveFocus()
  })

  it('scène gardée d’un essai A/B : déjà titrée, le curseur n’y va pas', async () => {
    await create({ title: 'Marchandage #1', document: { nodes: [] } })
    expect(requested()).toBeNull()
  })
})

describe('créée pendant le premier chargement de l’Accueil', () => {
  it('la liste demandée avant la création est abandonnée : la scène neuve s’y trouve, sans passer par « introuvable »', async () => {
    const list = (filenames: string[]) =>
      ({ dialogues: filenames.map((filename) => ({ filename })), total: filenames.length }) as UnityDialogueListResponse
    let answerFirst: (answer: UnityDialogueListResponse) => void = () => {}
    vi.mocked(listUnityDialogues)
      .mockImplementationOnce(() => new Promise((resolve) => (answerFirst = resolve)))
      .mockImplementation(async () => list(['forgeron.json', `${requestedId}.json`]))
    let requestedId = ''
    vi.mocked(putDocument).mockImplementationOnce(async (documentId) => {
      requestedId = documentId
      return { revision: 1 } as Awaited<ReturnType<typeof putDocument>>
    })
    const seen: string[] = []
    const { result } = renderHook(
      () => {
        const scene = useNewScene()
        const open = useOpenSceneEntry(requestedId || null)
        seen.push(open.entry ? 'ouverte' : open.isLoading ? 'chargement' : 'introuvable')
        return { scene, open }
      },
      { wrapper: AppProviders },
    )

    let created: Promise<void> = Promise.resolve()
    act(() => {
      created = result.current.scene.createNewScene()
    })
    await waitFor(() => expect(requestedId).not.toBe(''))
    await act(async () => {
      answerFirst(list(['forgeron.json']))
      await created
    })

    await waitFor(() => expect(result.current.open.entry?.filename).toBe(`${requestedId}.json`))
    expect(seen).not.toContain('introuvable')
  })
})
