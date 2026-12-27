/**
 * Couverture d'une scène à l'accueil (story 20.20 lot C, board `Ambiance`, écran `accueil`) :
 * modèle pur, depuis le listing et l'index des images.
 *
 * Pleine : l'illustration de la fiche Scène liée, sinon celle du lieu, sinon le portrait du premier
 * PNJ qui en a un, sinon celui d'un PJ, sinon les initiales. Réduite : les initiales du premier PNJ sur la teinte, jamais
 * d'image. Aucune : pas de couverture.
 */
import { gddImageKey, type GddImageEntry } from '../../../api/gddImages'
import type { UnityDialogueMetadata } from '../../../types/api'
import type { AppearanceAmbiance } from '../../../utils/appearance'
import { placeTint, type TintKey } from '../../../utils/sceneAmbiance'
import { sceneCast } from './sceneHomeModel'

export type SceneCoverKind = 'illustration' | 'portrait' | 'initials' | 'none'

export const COVER_NO_PLACE_LABEL = 'LIEU ET PORTRAIT À RENSEIGNER'
export const COVER_PORTRAIT_NO_PLACE_LABEL = 'LIEU À RENSEIGNER'

export interface SceneCover {
  kind: SceneCoverKind
  /** Fiche dont l'image est montrée (illustration ou portrait) ; `null` sinon. */
  entryId: string | null
  /** Teinte du lieu ; `null` sans lieu. */
  tint: TintKey | null
  /** Bas à gauche de la couverture : lieu en capitales, sinon ce qui manque ; vide pour qui ne peut pas l'écrire. */
  label: string
  /** Initiales du premier PNJ (repli de l'image tant qu'elle n'est pas là). */
  initials: string
  /** Texte de remplacement de l'image : nom du lieu, de la scène ou du PNJ. */
  alt: string
  /** Initiales en pointillé : scène sans lieu. */
  dashed: boolean
}

export interface SceneCoverOptions {
  level: AppearanceAmbiance
  /** Index des images (Pleine seulement ; `null` sinon ou tant qu'il n'est pas chargé). */
  index: Record<string, GddImageEntry> | null
  /** Un invité ne lit pas ce qu'il reste à renseigner. */
  canWrite: boolean
}

function illustrated(entryId: string | null | undefined, index: Record<string, GddImageEntry> | null): boolean {
  const key = gddImageKey(entryId)
  return Boolean(key && index?.[key])
}

export function sceneCover(scene: UnityDialogueMetadata, { level, index, canWrite }: SceneCoverOptions): SceneCover {
  const placeName = typeof scene.place_name === 'string' && scene.place_name.trim() ? scene.place_name.trim() : null
  const tint = placeTint({ name: placeName, tint: scene.place_tint })
  const cast = sceneCast(scene)
  const npcs = cast.filter((member) => member.role === 'npc')
  const lead = npcs[0] ?? cast[0] ?? null
  const labelWithout = (missing: string) => (placeName ? placeName.toLocaleUpperCase('fr') : canWrite ? missing : '')
  const base = {
    tint,
    initials: lead?.initials || '?',
    label: labelWithout(COVER_NO_PLACE_LABEL),
    dashed: placeName === null,
  }
  if (level === 'aucune') return { ...base, kind: 'none', entryId: null, alt: '' }
  if (level === 'pleine' && index) {
    if (illustrated(scene.scene_entry_id, index)) {
      return { ...base, kind: 'illustration', entryId: scene.scene_entry_id ?? null, alt: placeName ?? '' }
    }
    if (illustrated(scene.place_entry_id, index)) {
      return { ...base, kind: 'illustration', entryId: scene.place_entry_id ?? null, alt: placeName ?? '' }
    }
    // Faute de PNJ illustré, le PJ : une scène où seul le PJ parle montre son visage, pas ses initiales.
    const portrait =
      npcs.find((member) => illustrated(member.entryId, index)) ??
      cast.find((member) => illustrated(member.entryId, index))
    if (portrait) {
      return {
        ...base,
        kind: 'portrait',
        entryId: portrait.entryId,
        initials: portrait.initials || base.initials,
        alt: portrait.name,
        label: labelWithout(COVER_PORTRAIT_NO_PLACE_LABEL),
      }
    }
  }
  return { ...base, kind: 'initials', entryId: null, alt: '' }
}

/** Fiches dont l'accueil peut montrer une image : l'index n'est demandé que s'il y en a une. */
export function sceneCoverWantsIndex(scenes: readonly UnityDialogueMetadata[]): boolean {
  return scenes.some(
    (scene) =>
      gddImageKey(scene.scene_entry_id) !== null ||
      gddImageKey(scene.place_entry_id) !== null ||
      (scene.cast ?? []).some((member) => gddImageKey(member.entry_id) !== null) ||
      Object.values(scene.speaker_entries ?? {}).some((entryId) => gddImageKey(entryId) !== null),
  )
}
