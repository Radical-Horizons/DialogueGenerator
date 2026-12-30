/** Nouvelle scène : le curseur va au titre, texte sélectionné, une seule fois et chargement fini. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { AppProviders } from '../testFixtures/AppProviders'
import { SceneTitleField } from '../components/scene/SceneTitleField'
import { useAuthStore } from '../store/authStore'
import { useGraphStore } from '../store/graphStore'
import type { NewSceneSource } from '../utils/createScene'
import { useNewScene, useNewSceneStore } from './useNewScene'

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
