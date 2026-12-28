/**
 * Aperçu d'une fiche : le catalogue de la scène n'en a que le nom, l'id et l'alias, la fiche
 * entière se demande à l'ouverture.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { SceneEntryPreview } from './SceneEntryPreview'
import * as contextAPI from '../../api/context'
import { useSceneCatalogStore } from '../../store/sceneCatalogStore'
import type { MentionCategory } from '../../utils/sceneSheet'
import { networkFailure } from '../../testFixtures/apiErrors'

vi.mock('../../api/context', () => ({
  getCharacter: vi.fn(),
  getLocation: vi.fn(),
  getItem: vi.fn(),
  getSpecies: vi.fn(),
  getCommunity: vi.fn(),
}))
// L'historique d'une fiche n'est pas demandé ici, mais le composant l'importe.
vi.mock('../context/GddEntityHistoryViewer', () => ({ GddEntityHistoryViewer: () => null }))

const RECORD = {
  name: 'Korga',
  data: {
    Nom: 'Korga',
    notion_page_id: 'page-korga',
    values: { Occupation: 'Garde' },
    sections: { re_sume__de_la_fiche: 'Elle veille sur la porte.' },
  },
}

const indexed = [{ name: 'Korga', data: { Nom: 'Korga', notion_page_id: 'page-korga' } }]

function openPreview(category: MentionCategory = 'characters') {
  const anchor = document.createElement('button')
  document.body.appendChild(anchor)
  const onClose = vi.fn()
  const view = render(<SceneEntryPreview target={{ category, name: 'Korga', anchor }} onClose={onClose} />)
  return { ...view, onClose }
}

const card = () => screen.getByRole('dialog', { name: 'Aperçu de la fiche Korga' })

beforeEach(() => {
  vi.clearAllMocks()
  document.body.innerHTML = ''
  useSceneCatalogStore.setState({
    characters: indexed,
    places: indexed,
    items: indexed,
    species: indexed,
    communities: indexed,
  })
  for (const get of Object.values(contextAPI)) vi.mocked(get as typeof contextAPI.getCharacter).mockResolvedValue(RECORD)
})

describe('SceneEntryPreview', () => {
  it.each([
    ['characters', 'getCharacter'],
    ['locations', 'getLocation'],
    ['items', 'getItem'],
    ['species', 'getSpecies'],
    ['communities', 'getCommunity'],
  ] as const)('%s : demande la fiche entière, une fois, à l’ouverture', async (category, getter) => {
    openPreview(category)

    expect(within(card()).getByRole('status')).toHaveTextContent('Chargement de la fiche…')
    await waitFor(() => expect(card()).toHaveTextContent('Elle veille sur la porte.'))
    expect(card()).toHaveTextContent('Garde')
    expect(within(card()).queryByRole('status')).not.toBeInTheDocument()
    expect(contextAPI[getter]).toHaveBeenCalledTimes(1)
    expect(contextAPI[getter]).toHaveBeenCalledWith('Korga')
  })

  it('un échec se dit, et « Réessayer » relit la fiche sans perdre le focus', async () => {
    vi.mocked(contextAPI.getCharacter).mockRejectedValueOnce(networkFailure())
    openPreview()

    expect(await within(card()).findByRole('alert')).toHaveTextContent("La fiche n'a pas pu être chargée : serveur injoignable.")
    expect(within(card()).queryByRole('button', { name: /Ouvrir la fiche/ })).not.toBeInTheDocument()
    const retry = within(card()).getByRole('button', { name: 'Réessayer' })
    expect(retry).toHaveFocus()
    fireEvent.click(retry)

    expect(within(card()).getByRole('status')).toBeInTheDocument()
    await waitFor(() => expect(card()).toHaveTextContent('Elle veille sur la porte.'))
    expect(contextAPI.getCharacter).toHaveBeenCalledTimes(2)
    expect(within(card()).getByRole('button', { name: /Ouvrir la fiche/ })).toHaveFocus()
  })

  it('la fenêtre ouverte pendant l’attente se remplit, ou propose de réessayer', async () => {
    vi.mocked(contextAPI.getCharacter).mockRejectedValueOnce(new Error('coupure'))
    openPreview()
    fireEvent.click(within(card()).getByRole('button', { name: /Ouvrir la fiche/ }))
    const full = screen.getByRole('dialog', { name: 'Fiche Korga' })
    expect(within(full).getByRole('status')).toHaveTextContent('Chargement de la fiche…')

    fireEvent.click(await within(full).findByRole('button', { name: 'Réessayer' }))

    expect(within(full).getByRole('button', { name: 'Fermer' })).toHaveFocus()
    expect(await within(full).findByText('Sections GDD')).toBeInTheDocument()
  })

  it('une fiche sans résumé ne le dit qu’une fois chargée', async () => {
    vi.mocked(contextAPI.getCharacter).mockResolvedValue({ name: 'Korga', data: { Nom: 'Korga' } })
    openPreview()
    expect(card()).not.toHaveTextContent('Cette fiche n’a pas de résumé.')

    await waitFor(() => expect(card()).toHaveTextContent('Cette fiche n’a pas de résumé.'))
  })

  it('le GDD rechargé pendant l’aperçu fait relire la fiche', async () => {
    openPreview()
    await waitFor(() => expect(card()).toHaveTextContent('Elle veille sur la porte.'))
    vi.mocked(contextAPI.getCharacter).mockResolvedValue({
      name: 'Korga',
      data: { ...RECORD.data, sections: { re_sume__de_la_fiche: 'Elle a quitté la porte.' } },
    })

    act(() => useSceneCatalogStore.setState({ characters: [{ ...indexed[0] }] }))

    await waitFor(() => expect(card()).toHaveTextContent('Elle a quitté la porte.'))
  })
})
