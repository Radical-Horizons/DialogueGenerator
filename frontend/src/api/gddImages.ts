/**
 * Images des fiches du GDD (story 20.20 lot B) : index, lecture en blob, dépôt, retrait.
 *
 * Les `<img>` ne portent pas le Bearer : chaque image se lit ici en blob (l'URL versionnée
 * `?v=` est servie avec un cache long privé), puis s'affiche par une URL d'objet.
 */
import { API_TIMEOUTS } from '../constants'
import apiClient from './client'

export type GddImageVariant = 'portrait' | 'cover' | 'filigrane'

export interface GddImageEntry {
  /** Change avec l'image : clé du cache et `?v=` de l'URL. */
  version: string
  /** `manual` : déposée par un auteur, jamais écrasée par la synchro ; `notion` : copiée. */
  source: 'manual' | 'notion'
}

export interface GddImageUploadResult extends GddImageEntry {
  entry_id: string
}

const BASE = '/api/v1/gdd-images'
const ENTRY_KEY = /^[0-9a-f]{32}$/

/** Clé d'une fiche comme l'index du serveur : `notion_page_id` sans tirets, en minuscules ; `null` sinon. */
export function gddImageKey(entryId: string | null | undefined): string | null {
  const key = (entryId ?? '').replace(/-/g, '').trim().toLowerCase()
  return ENTRY_KEY.test(key) ? key : null
}

export async function getGddImageIndex(): Promise<Record<string, GddImageEntry>> {
  const { data } = await apiClient.get<{ images: Record<string, GddImageEntry> }>(BASE)
  return data.images ?? {}
}

export async function getGddImageBlob(key: string, variant: GddImageVariant, version: string): Promise<Blob> {
  const { data } = await apiClient.get<Blob>(`${BASE}/${key}/${variant}`, {
    params: { v: version },
    responseType: 'blob',
  })
  return data
}

export async function uploadGddImage(entryId: string, file: Blob, filename = 'image'): Promise<GddImageUploadResult> {
  const form = new FormData()
  form.append('file', file, filename)
  const { data } = await apiClient.put<GddImageUploadResult>(`${BASE}/${encodeURIComponent(entryId)}`, form, {
    // Sans ce type, axios convertirait le FormData en JSON (type par défaut du client).
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: API_TIMEOUTS.DOCUMENT_IO,
  })
  return data
}

export async function deleteGddImage(entryId: string): Promise<void> {
  await apiClient.delete(`${BASE}/${encodeURIComponent(entryId)}`)
}
