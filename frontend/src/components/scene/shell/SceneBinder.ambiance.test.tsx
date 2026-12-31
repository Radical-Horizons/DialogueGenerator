/**
 * Classeur et teinte de lieu (story 20.20 lot A, board `Ambiance`) : un point par scène, à la teinte
 * de son lieu (listing), la scène ouverte suit sa fiche en direct ; en Aucune, le classeur du board `Main`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { SceneBinder } from './SceneBinder'
import { useAppearanceStore } from '../../../store/appearanceStore'
import { useGraphStore } from '../../../store/graphStore'
import { DEFAULT_APPEARANCE } from '../../../utils/appearance'
import { defaultPlaceTint } from '../../../utils/sceneAmbiance'
import type { UnityDialogueMetadata } from '../../../types/api'

const scene = (filename: string, extra: Partial<UnityDialogueMetadata> = {}): UnityDialogueMetadata =>
  ({
    filename,
    file_path: `/d/${filename}`,
    size_bytes: 1,
    modified_time: '2026-12-18T10:00:00',
    title: filename.replace('.json', ''),
    ...extra,
  }) as UnityDialogueMetadata

const SCENES = [
  scene('forgeron.json', { place_name: 'Caravane-atelier', place_tint: 'braise', modified_time: '2026-12-18T12:00:00' }),
  scene('cartographe.json', { place_name: 'Atelier du cartographe', place_tint: null, modified_time: '2026-12-18T11:00:00' }),
  scene('sans-lieu.json', { modified_time: '2026-12-18T10:00:00' }),
]

function renderBinder(currentSceneId: string | null = null) {
  return render(
    <MemoryRouter>
      <SceneBinder scenes={SCENES} isLoading={false} loadFailure={null} onRetryLoad={vi.fn()} currentSceneId={currentSceneId} onOpenScene={vi.fn()} />
    </MemoryRouter>,
  )
}

const dotOf = (title: string) =>
  screen
    .getAllByTestId('scene-binder-item')
    .find((item) => item.textContent?.includes(title))!
    .querySelector<HTMLElement>('[data-testid="scene-binder-tint"]')

describe('SceneBinder — teinte de lieu', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE, ambiance: 'pleine' }, systemDark: true })
  })

  afterEach(() => {
    useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE } })
  })

  it('un point par scène : teinte choisie, teinte du nom, pointillé sans lieu', () => {
    renderBinder()
    expect(dotOf('forgeron')?.style.background).toBe('var(--dg-ambiance-braise-accent)')
    const fallback = defaultPlaceTint('Atelier du cartographe')
    expect(dotOf('cartographe')).toHaveAttribute('data-tint', fallback)
    const empty = dotOf('sans-lieu')!
    expect(empty).not.toHaveAttribute('data-tint')
    expect(empty.style.border).toContain('dashed')
    expect(empty).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getAllByTestId('scene-binder-item')[0]).toHaveStyle({ display: 'grid', gridTemplateColumns: '8px minmax(0, 1fr)' })
  })

  it('la scène ouverte suit sa fiche, sans attendre le listing', () => {
    useGraphStore.setState({
      documentId: 'forgeron',
      scene: { npcs: [], pc: null, place: { name: 'Caravane-atelier', entryId: null, tint: 'mousse' }, brief: '', linkedEntries: [] } as never,
    })
    renderBinder('forgeron')
    expect(dotOf('forgeron')).toHaveAttribute('data-tint', 'mousse')
    expect(dotOf('cartographe')).toHaveAttribute('data-tint', defaultPlaceTint('Atelier du cartographe'))
  })

  it('Aucune : pas de colonne de points (board `Main`)', () => {
    useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE, ambiance: 'aucune' } })
    renderBinder()
    expect(screen.queryAllByTestId('scene-binder-tint')).toHaveLength(0)
    expect(screen.getAllByTestId('scene-binder-item')[0]).toHaveStyle({ display: 'flex', padding: '9px 20px' })
  })
})

describe('SceneBinder — répliques de la scène ouverte', () => {
  beforeEach(() => useGraphStore.getState().resetGraph())
  const rowOf = (title: string) => screen.getAllByTestId('scene-binder-item').find((item) => item.textContent?.includes(title))!
  const write = (lines: string[]) =>
    act(() =>
      useGraphStore.setState({
        nodes: lines.map((line, i) => ({ id: `n${i}`, type: 'dialogueNode', position: { x: 0, y: 0 }, data: { line } })),
      }),
    )

  it('suit le texte sans attendre la relecture de la liste ; les autres scènes gardent celui de la liste', () => {
    const scenes = [scene('forgeron.json', { reply_count: 0 }), scene('cartographe.json', { reply_count: 7 })]
    render(
      <MemoryRouter>
        <SceneBinder scenes={scenes} isLoading={false} loadFailure={null} onRetryLoad={vi.fn()} currentSceneId="forgeron" onOpenScene={vi.fn()} />
      </MemoryRouter>,
    )
    expect(rowOf('forgeron')).toHaveTextContent('0 RÉPLIQUE')
    act(() => useGraphStore.setState({ documentId: 'forgeron', isLoading: false }))
    write(['Approchez.', 'Encore.', ''])
    expect(rowOf('forgeron')).toHaveTextContent('2 RÉPLIQUES')
    expect(rowOf('cartographe')).toHaveTextContent('7 RÉPLIQUES')
  })
})
