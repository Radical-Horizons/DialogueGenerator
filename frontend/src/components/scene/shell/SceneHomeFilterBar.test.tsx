/**
 * Barre « Filtrer et trier » de l'Accueil (story 20.26 lot B, board `Bibliotheque`).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { resetSceneHomeStore, useSceneHomeStore } from '../../../store/sceneHomeStore'
import { SceneHomeFilterBar, type SceneHomeFilterBarProps } from './SceneHomeFilterBar'

function renderBar(props: Partial<SceneHomeFilterBarProps> = {}) {
  return render(
    <SceneHomeFilterBar
      collections={[]}
      characters={[{ value: 'korga', label: 'Korga' }]}
      authors={[
        { value: 'u1', label: 'marc' },
        { value: 'u2', label: 'zoe' },
      ]}
      counts={{ pending: 2, openSlots: 3 }}
      collectionActions={{ create: vi.fn(), update: vi.fn(), delete: vi.fn() }}
      {...props}
    />,
  )
}

describe('SceneHomeFilterBar', () => {
  const initialWidth = window.innerWidth
  beforeEach(() => {
    localStorage.clear()
    resetSceneHomeStore()
  })
  afterEach(() => {
    window.innerWidth = initialWidth
    vi.restoreAllMocks()
  })

  it('valeurs du board : barre de 48 px, recherche de 210 px, menus de 30 px, puces de 26 px', () => {
    renderBar()
    const bar = screen.getByRole('group', { name: 'Filtrer et trier' })
    expect(bar).toHaveStyle({ minHeight: '48px', flexWrap: 'wrap' })
    expect(screen.getByLabelText('Filtrer les scènes').closest('label')).toHaveStyle({ width: '210px' })
    expect(screen.getByTestId('scene-home-search')).toHaveStyle({ height: '30px' })
    expect(screen.getByTestId('scene-home-collection-skin')).toHaveStyle({ height: '30px' })
    expect(screen.getByTestId('scene-home-chip-pending')).toHaveStyle({ height: '26px' })
    // Chiffres en mono : la puce entière est en mono.
    expect(screen.getByTestId('scene-home-chip-open-slots').style.fontFamily).toContain('IBM Plex Mono')
  })

  it('téléphone : cibles de 44 px, recherche sur toute la largeur', () => {
    renderBar({ compact: true })
    expect(screen.getByTestId('scene-home-search')).toHaveStyle({ height: '44px' })
    expect(screen.getByLabelText('Filtrer les scènes').closest('label')).toHaveStyle({ width: '100%' })
    expect(screen.getByTestId('scene-home-character-skin')).toHaveStyle({ height: '44px' })
    expect(screen.getByTestId('scene-home-chip-pending')).toHaveStyle({ height: '44px' })
    expect(screen.getByRole('button', { name: /^Plus/ })).toHaveStyle({ height: '44px' })
  })

  it('puces : aria-pressed, compte, nom accessible séparé (singulier pour 1)', () => {
    renderBar({ counts: { pending: 2, openSlots: 1 } })
    const chip = screen.getByRole('button', { name: 'À VALIDER, 2 scènes' })
    expect(chip).toHaveTextContent('À VALIDER 2')
    expect(screen.getByRole('button', { name: 'SUITES À ÉCRIRE, 1 scène' })).toBeInTheDocument()
    fireEvent.click(chip)
    expect(chip).toHaveAttribute('aria-pressed', 'true')
    expect(useSceneHomeStore.getState().filters.pending).toBe(true)
  })

  it('« Plus ▾ » : Date et Auteur dans un panneau ; « Plus · n » ; ÉCHAP le referme', () => {
    renderBar()
    const more = screen.getByRole('button', { name: 'Plus de filtres' })
    fireEvent.click(more)
    expect(more).toHaveAttribute('aria-expanded', 'true')
    const panel = screen.getByRole('group', { name: 'Plus de filtres' })
    // Le menu filtre sur la date de création, pas sur la modification que montrent les lignes.
    expect(within(panel).getByText('CRÉÉE')).toBeInTheDocument()
    fireEvent.change(within(panel).getByRole('combobox', { name: 'Créée' }), { target: { value: 'week' } })
    fireEvent.change(within(panel).getByRole('combobox', { name: 'Auteur' }), { target: { value: 'u2' } })
    expect(useSceneHomeStore.getState().filters).toMatchObject({ datePeriod: 'week', authorId: 'u2' })
    expect(more).toHaveTextContent('Plus· 2')
    expect(more).toHaveAccessibleName('Plus de filtres, 2 actifs')

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('group', { name: 'Plus de filtres' })).toBeNull()
    expect(more).toHaveFocus()
  })

  it('« Plus ▾ » : un clic dehors referme', () => {
    renderBar()
    fireEvent.click(screen.getByRole('button', { name: /^Plus/ }))
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('group', { name: 'Plus de filtres' })).toBeNull()
  })

  it('« Plus ▾ » : panneau ancré à gauche, à droite si le bouton est près du bord ; jamais plus large que l’écran', () => {
    renderBar({ compact: true })
    const more = screen.getByRole('button', { name: 'Plus de filtres' })
    fireEvent.click(more)
    const left = screen.getByTestId('scene-home-more-panel')
    expect(left).toHaveStyle({ left: '0px', maxWidth: 'calc(100vw - 28px)' })
    expect(left.style.right).toBe('')
    fireEvent.click(more)

    window.innerWidth = 375
    vi.spyOn(more, 'getBoundingClientRect').mockReturnValue({ left: 300 } as DOMRect)
    fireEvent.click(more)
    const right = screen.getByTestId('scene-home-more-panel')
    expect(right).toHaveStyle({ right: '0px' })
    expect(right.style.left).toBe('')
  })

  it('Tri : six choix dans l’ordre, la valeur choisie s’affiche', () => {
    renderBar()
    const sort = screen.getByRole('combobox', { name: 'Tri' })
    expect(within(sort).getAllByRole('option').map((o) => o.textContent)).toEqual([
      "récentes d'abord",
      "anciennes d'abord",
      'titre A → Z',
      'titre Z → A',
      'plus longues',
      'plus courtes',
    ])
    fireEvent.change(sort, { target: { value: 'size-asc' } })
    expect(screen.getByTestId('scene-home-sort-skin')).toHaveTextContent('Triplus courtes')
  })

  it('Personnage choisi absent des options : « tous »', () => {
    useSceneHomeStore.getState().setFilters({ character: 'inconnu' })
    renderBar()
    expect(screen.getByTestId('scene-home-character-skin')).toHaveTextContent('Personnagetous')
  })

  it('invité, sans action de collection : recherche, Personnage et Tri seulement', () => {
    renderBar({ collectionActions: undefined })
    expect(screen.getAllByRole('combobox').map((select) => select.getAttribute('aria-label'))).toEqual([
      'Personnage',
      'Tri',
    ])
    expect(screen.getByTestId('scene-home-search')).toBeInTheDocument()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })
})
