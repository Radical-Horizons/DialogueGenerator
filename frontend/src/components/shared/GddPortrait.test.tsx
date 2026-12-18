/**
 * Portrait d'une fiche (story 20.20 lot B) : la pastille garde la place tant que l'image manque.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import apiClient from '../../api/client'
import { useAppearanceStore } from '../../store/appearanceStore'
import { useGddImageStore } from '../../store/gddImageStore'
import { DEFAULT_APPEARANCE, type AppearanceAmbiance } from '../../utils/appearance'
import { GddPortrait } from './GddPortrait'

const KEY = '1c36e4d21b4580f28124e9ddf8d9359e'

function setAmbiance(ambiance: AppearanceAmbiance) {
  useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE, ambiance }, systemDark: true })
}

const fallback = <span data-testid="pastille">GT</span>

beforeEach(() => {
  useGddImageStore.getState().reset()
  vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) =>
    url === '/api/v1/gdd-images'
      ? { data: { images: { [KEY]: { version: 'v1', source: 'notion' } } } }
      : { data: new Blob(['webp']) },
  )
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:portrait')
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('GddPortrait', () => {
  it('Pleine : portrait rond à la taille demandée, à la place de la pastille', async () => {
    setAmbiance('pleine')
    render(<GddPortrait entryId={KEY} size={44} fallback={fallback} alt="Grish T'vok" />)
    expect(screen.getByTestId('pastille')).toBeInTheDocument()
    const img = await screen.findByRole('img', { name: "Grish T'vok" })
    expect(img).toHaveAttribute('src', 'blob:portrait')
    expect(img).toHaveStyle({ width: '44px', height: '44px', objectFit: 'cover' })
    expect(screen.queryByTestId('pastille')).not.toBeInTheDocument()
  })

  it('Réduite : la pastille reste, aucune requête', () => {
    setAmbiance('reduite')
    render(<GddPortrait entryId={KEY} size={28} fallback={fallback} />)
    expect(screen.getByTestId('pastille')).toBeInTheDocument()
    expect(apiClient.get).not.toHaveBeenCalled()
  })

  it('sans image dans l’index : la pastille', async () => {
    setAmbiance('pleine')
    render(<GddPortrait entryId="2c36e4d21b4580f28124e9ddf8d9359e" size={28} fallback={fallback} />)
    await waitFor(() => expect(useGddImageStore.getState().status).toBe('ready'))
    expect(screen.getByTestId('pastille')).toBeInTheDocument()
  })
})
