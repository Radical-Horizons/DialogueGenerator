/**
 * Images des fiches du GDD (story 20.20 lot B) : aucune requête hors Ambiance Pleine ; en Pleine,
 * l'index puis l'image en blob, gardée par version.
 */
import type { AxiosRequestConfig } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import apiClient from '../api/client'
import { useAppearanceStore } from './appearanceStore'
import { useGddImage, useGddImageStore } from './gddImageStore'
import { DEFAULT_APPEARANCE, type AppearanceAmbiance } from '../utils/appearance'

const ENTRY = '1c36e4d2-1b45-80f2-8124-e9ddf8d9359e'
const KEY = '1c36e4d21b4580f28124e9ddf8d9359e'

function setAmbiance(ambiance: AppearanceAmbiance) {
  useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE, ambiance }, systemDark: true })
}

let getSpy: ReturnType<typeof vi.spyOn>
let putSpy: ReturnType<typeof vi.spyOn>
let urlCount = 0

beforeEach(() => {
  urlCount = 0
  useGddImageStore.getState().reset()
  getSpy = vi.spyOn(apiClient, 'get').mockImplementation(async (url: string, config?: AxiosRequestConfig) => {
    if (url === '/api/v1/gdd-images') return { data: { images: { [KEY]: { version: 'v1', source: 'manual' } } } }
    return { data: new Blob([`webp-${(config?.params as { v?: string } | undefined)?.v ?? ''}`], { type: 'image/webp' }) }
  })
  putSpy = vi.spyOn(apiClient, 'put').mockResolvedValue({ data: { entry_id: KEY, version: 'v2', source: 'manual' } })
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:image-${++urlCount}`)
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useGddImage', () => {
  it.each(['reduite', 'aucune'] as const)('en Ambiance %s, aucun appel : ni index, ni image', async (level) => {
    setAmbiance(level)
    const { result } = renderHook(() => useGddImage(ENTRY, 'portrait'))
    await act(async () => {
      await Promise.resolve()
    })
    expect(result.current).toBeNull()
    expect(getSpy).not.toHaveBeenCalled()
  })

  it("en Pleine : l'index, puis l'image en blob à l'URL versionnée", async () => {
    setAmbiance('pleine')
    const { result } = renderHook(() => useGddImage(ENTRY, 'portrait'))
    await waitFor(() => expect(result.current).toBe('blob:image-1'))
    expect(getSpy).toHaveBeenCalledWith('/api/v1/gdd-images')
    expect(getSpy).toHaveBeenCalledWith(`/api/v1/gdd-images/${KEY}/portrait`, {
      params: { v: 'v1' },
      responseType: 'blob',
    })
  })

  it('une même image se lit une fois pour tous ses lecteurs', async () => {
    setAmbiance('pleine')
    const first = renderHook(() => useGddImage(ENTRY, 'portrait'))
    const second = renderHook(() => useGddImage(KEY, 'portrait'))
    await waitFor(() => expect(first.result.current).toBe('blob:image-1'))
    await waitFor(() => expect(second.result.current).toBe('blob:image-1'))
    const blobCalls = getSpy.mock.calls.filter((call: unknown[]) => String(call[0]).endsWith('/portrait'))
    expect(blobCalls).toHaveLength(1)
  })

  it("un dépôt change la version : nouvelle image, l'ancienne URL d'objet est révoquée", async () => {
    setAmbiance('pleine')
    const { result } = renderHook(() => useGddImage(ENTRY, 'portrait'))
    await waitFor(() => expect(result.current).toBe('blob:image-1'))
    getSpy.mockImplementation(async (url: string, config?: AxiosRequestConfig) => {
      if (url === '/api/v1/gdd-images') return { data: { images: { [KEY]: { version: 'v2', source: 'manual' } } } }
      return { data: new Blob([`webp-${(config?.params as { v?: string } | undefined)?.v ?? ''}`]) }
    })
    await act(async () => {
      await useGddImageStore.getState().upload(ENTRY, new Blob(['png']), 'portrait.png')
    })
    expect(putSpy).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(result.current).toBe('blob:image-2'))
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:image-1')
  })

  it("changement de lecteur : jamais l'URL révoquée, l'image se relit", async () => {
    setAmbiance('pleine')
    const { result } = renderHook(() => useGddImage(ENTRY, 'portrait'))
    await waitFor(() => expect(result.current).toBe('blob:image-1'))

    const pending = deferred<{ data: Blob }>()
    getSpy.mockImplementation(async (url: string) =>
      url === '/api/v1/gdd-images' ? { data: { images: { [KEY]: { version: 'v1', source: 'manual' } } } } : pending.promise,
    )
    act(() => useGddImageStore.getState().reset())
    await waitFor(() => expect(useGddImageStore.getState().status).toBe('ready'))
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:image-1')
    expect(result.current).toBeNull()

    await act(async () => pending.resolve({ data: new Blob(['webp-v1']) }))
    expect(result.current).toBe('blob:image-2')
  })

  it("rien pour une fiche absente de l'index ou un nom libre", async () => {
    setAmbiance('pleine')
    const absent = renderHook(() => useGddImage('2c36e4d21b4580f28124e9ddf8d9359e', 'portrait'))
    const libre = renderHook(() => useGddImage(null, 'portrait'))
    await waitFor(() => expect(useGddImageStore.getState().status).toBe('ready'))
    expect(absent.result.current).toBeNull()
    expect(libre.result.current).toBeNull()
    expect(getSpy.mock.calls.filter((call: unknown[]) => String(call[0]).endsWith('/portrait'))).toHaveLength(0)
  })
})

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

describe('réponses dans le désordre', () => {
  it("une image d'une version remplacée, arrivée après la courante, ne révoque pas la courante", async () => {
    setAmbiance('pleine')
    let indexVersion = 'v1'
    const blobs = new Map<string, ReturnType<typeof deferred<{ data: Blob }>>>()
    getSpy.mockImplementation(async (url: string, config?: AxiosRequestConfig) => {
      if (url === '/api/v1/gdd-images') return { data: { images: { [KEY]: { version: indexVersion, source: 'manual' } } } }
      const pending = deferred<{ data: Blob }>()
      blobs.set(config?.params?.v ?? '', pending)
      return pending.promise
    })
    const { result } = renderHook(() => useGddImage(ENTRY, 'portrait'))
    await waitFor(() => expect(blobs.has('v1')).toBe(true))

    indexVersion = 'v2'
    putSpy.mockResolvedValue({ data: { entry_id: KEY, version: 'v2', source: 'manual' } })
    await act(async () => {
      await useGddImageStore.getState().upload(ENTRY, new Blob(['png']), 'p.png')
    })
    await waitFor(() => expect(blobs.has('v2')).toBe(true))
    await act(async () => {
      blobs.get('v2')!.resolve({ data: new Blob(['v2']) })
    })
    await waitFor(() => expect(result.current).toBe('blob:image-1'))

    await act(async () => {
      blobs.get('v1')!.resolve({ data: new Blob(['v1']) })
    })
    expect(result.current).toBe('blob:image-1')
    expect(URL.revokeObjectURL).not.toHaveBeenCalledWith('blob:image-1')
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:image-2')
  })

  it("une lecture de l'index partie avant un dépôt ne réécrit pas l'entrée déposée", async () => {
    setAmbiance('pleine')
    const reads: Array<ReturnType<typeof deferred<{ data: unknown }>>> = []
    getSpy.mockImplementation(async (url: string) => {
      if (url !== '/api/v1/gdd-images') return { data: new Blob(['webp']) }
      const pending = deferred<{ data: unknown }>()
      reads.push(pending)
      return pending.promise
    })
    void useGddImageStore.getState().loadIndex()
    expect(reads).toHaveLength(1)

    await act(async () => {
      await useGddImageStore.getState().upload(ENTRY, new Blob(['png']), 'p.png')
    })
    expect(reads).toHaveLength(2)
    await act(async () => {
      reads[1].resolve({ data: { images: { [KEY]: { version: 'v2', source: 'manual' } } } })
      reads[0].resolve({ data: { images: {} } })
    })
    expect(useGddImageStore.getState().index[KEY]).toEqual({ version: 'v2', source: 'manual' })
    expect(useGddImageStore.getState().status).toBe('ready')
  })

  it("une lecture de l'index partie avant un retrait ne ressuscite pas l'image", async () => {
    setAmbiance('pleine')
    vi.spyOn(apiClient, 'delete').mockResolvedValue({ data: undefined })
    const reads: Array<ReturnType<typeof deferred<{ data: unknown }>>> = []
    getSpy.mockImplementation(async () => {
      const pending = deferred<{ data: unknown }>()
      reads.push(pending)
      return pending.promise
    })
    void useGddImageStore.getState().loadIndex()
    await act(async () => {
      await useGddImageStore.getState().remove(ENTRY)
    })
    expect(reads).toHaveLength(2)
    await act(async () => {
      reads[1].resolve({ data: { images: {} } })
      reads[0].resolve({ data: { images: { [KEY]: { version: 'v1', source: 'manual' } } } })
    })
    expect(useGddImageStore.getState().index[KEY]).toBeUndefined()
  })
})
