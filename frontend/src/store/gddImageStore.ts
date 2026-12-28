/**
 * Images des fiches du GDD (story 20.20 lot B) : index chargé une fois, images en URL d'objet.
 *
 * Seule l'Ambiance Pleine lit quoi que ce soit : en Réduite et en Aucune, ni l'index ni une
 * image ne sont demandés (R22). Un `<img>` ne porte pas le Bearer, donc chaque image est lue en
 * blob par `apiClient` (le cache HTTP privé de l'URL versionnée la garde), gardée en cache de
 * module par `clé|variante|version`, et son URL d'objet révoquée quand la version change.
 */
import { useEffect, useReducer } from 'react'
import { create } from 'zustand'
import {
  deleteGddImage,
  gddImageKey,
  getGddImageBlob,
  getGddImageIndex,
  uploadGddImage,
  type GddImageEntry,
  type GddImageVariant,
} from '../api/gddImages'
import { AuthorError } from '../types/errors'
import { useAppearanceStore } from './appearanceStore'

type IndexStatus = 'idle' | 'loading' | 'ready' | 'error'

interface GddImageState {
  /** Fiches qui ont une image, par clé (32 hex) ; vide tant que rien n'est chargé. */
  index: Record<string, GddImageEntry>
  status: IndexStatus
  /** Charge l'index s'il ne l'est pas encore (`force` : le relit). */
  loadIndex: (force?: boolean) => Promise<void>
  /** Dépose l'image d'une fiche ; l'index la connaît aussitôt, puis se relit en Pleine. */
  upload: (entryId: string, file: Blob, filename?: string) => Promise<GddImageEntry>
  remove: (entryId: string) => Promise<void>
  /** Oublie index et images : un autre lecteur n'a pas droit aux mêmes. */
  reset: () => void
}

let indexRequest: Promise<void> | null = null
/** Numéro de la dernière lecture de l'index : la réponse d'une lecture dépassée est ignorée. */
let indexGeneration = 0

function ambiancePleine(): boolean {
  return useAppearanceStore.getState().appearance.ambiance === 'pleine'
}

export const useGddImageStore = create<GddImageState>((set, get) => ({
  index: {},
  status: 'idle',
  loadIndex: async (force = false) => {
    if (!force && indexRequest) return indexRequest
    if (!force && get().status !== 'idle') return
    // `force` relit toujours : une lecture partie avant un dépôt ou un retrait ne doit pas
    // réécrire l'index après lui.
    const generation = ++indexGeneration
    set({ status: 'loading' })
    const request: Promise<void> = getGddImageIndex()
      .then((index) => {
        if (generation === indexGeneration) set({ index, status: 'ready' })
      })
      .catch(() => {
        if (generation === indexGeneration) set({ status: 'error' })
      })
      .finally(() => {
        if (indexRequest === request) indexRequest = null
      })
    indexRequest = request
    return request
  },
  upload: async (entryId, file, filename) => {
    const key = gddImageKey(entryId)
    if (!key) throw new AuthorError("Cette fiche ne peut pas recevoir d'image : la synchroniser depuis Notion d'abord.")
    const result = await uploadGddImage(key, file, filename)
    const entry: GddImageEntry = { version: result.version, source: result.source }
    set((state) => ({ index: { ...state.index, [key]: entry } }))
    if (ambiancePleine() || indexRequest) void get().loadIndex(true)
    return entry
  },
  remove: async (entryId) => {
    const key = gddImageKey(entryId)
    if (!key) return
    await deleteGddImage(key)
    set((state) => {
      const index = { ...state.index }
      delete index[key]
      return { index }
    })
    if (indexRequest) void get().loadIndex(true)
  },
  reset: () => {
    indexRequest = null
    indexGeneration += 1
    for (const url of objectUrls.values()) URL.revokeObjectURL(url)
    objectUrls.clear()
    blobRequests.clear()
    latestByVariant.clear()
    set({ index: {}, status: 'idle' })
  },
}))

/** `clé|variante|version` → URL d'objet. */
const objectUrls = new Map<string, string>()
const blobRequests = new Map<string, Promise<string | null>>()
/** `clé|variante` → dernière `clé|variante|version` chargée (révocation de l'ancienne). */
const latestByVariant = new Map<string, string>()

function loadObjectUrl(key: string, variant: GddImageVariant, version: string): Promise<string | null> {
  const cacheKey = `${key}|${variant}|${version}`
  const known = objectUrls.get(cacheKey)
  if (known) return Promise.resolve(known)
  const pending = blobRequests.get(cacheKey)
  if (pending) return pending
  const request = getGddImageBlob(key, variant, version)
    .then((blob) => {
      const url = URL.createObjectURL(blob)
      // Réponse d'une version que l'index a déjà remplacée : arrivée en retard, elle ne doit ni
      // prendre la place ni révoquer l'URL de la version courante.
      if (useGddImageStore.getState().index[key]?.version !== version) {
        URL.revokeObjectURL(url)
        return null
      }
      objectUrls.set(cacheKey, url)
      const slot = `${key}|${variant}`
      const previous = latestByVariant.get(slot)
      if (previous && previous !== cacheKey) {
        const stale = objectUrls.get(previous)
        if (stale) URL.revokeObjectURL(stale)
        objectUrls.delete(previous)
      }
      latestByVariant.set(slot, cacheKey)
      return url
    })
    .catch(() => null)
    .finally(() => {
      blobRequests.delete(cacheKey)
    })
  blobRequests.set(cacheKey, request)
  return request
}

/**
 * Index des images, chargé une fois à la première lecture en Pleine par un lecteur qui a une fiche
 * à illustrer (`wanted`) ; `null` en Réduite et en Aucune. Une scène sans fiche liée ne demande rien.
 */
export function useGddImageIndex(wanted = true): Record<string, GddImageEntry> | null {
  const pleine = useAppearanceStore((s) => s.appearance.ambiance === 'pleine')
  const index = useGddImageStore((s) => s.index)
  const status = useGddImageStore((s) => s.status)
  const loadIndex = useGddImageStore((s) => s.loadIndex)
  useEffect(() => {
    if (pleine && wanted && status === 'idle') void loadIndex()
  }, [pleine, wanted, status, loadIndex])
  return pleine ? index : null
}

/** Entrée de l'index d'une fiche (Pleine seulement), ou `null`. */
export function useGddImageEntry(entryId: string | null | undefined): GddImageEntry | null {
  const key = gddImageKey(entryId)
  const index = useGddImageIndex(key !== null)
  return (key && index?.[key]) || null
}

/**
 * URL d'objet de l'image d'une fiche, `null` tant qu'elle n'est pas chargée, sans image, sans id
 * ou hors Ambiance Pleine.
 */
export function useGddImage(entryId: string | null | undefined, variant: GddImageVariant): string | null {
  const entry = useGddImageEntry(entryId)
  const key = gddImageKey(entryId)
  const cacheKey = key && entry ? `${key}|${variant}|${entry.version}` : null
  const [, showLoaded] = useReducer((count: number) => count + 1, 0)

  useEffect(() => {
    if (!cacheKey || !key || !entry) return
    if (objectUrls.has(cacheKey)) return
    let alive = true
    void loadObjectUrl(key, variant, entry.version).then(() => {
      if (alive) showLoaded()
    })
    return () => {
      alive = false
    }
  }, [cacheKey, key, variant, entry])

  return (cacheKey && objectUrls.get(cacheKey)) || null
}
