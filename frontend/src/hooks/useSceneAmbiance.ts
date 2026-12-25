/**
 * Ambiance de la scène ouverte (story 20.20 lot A) : réglage de l'apparence, thème affiché et
 * teinte du lieu de la fiche. Aucune, ou une scène sans lieu : ni teinte ni lavis.
 */
import { useMemo } from 'react'
import { effectiveTheme, useAppearanceStore } from '../store/appearanceStore'
import type { AppearanceAmbiance } from '../utils/appearance'
import { ambianceShown, ambianceWashes, placeTint, type AmbianceWashes, type TintKey } from '../utils/sceneAmbiance'
import { useGraphStore } from '../store/graphStore'

export interface SceneAmbiance {
  level: AppearanceAmbiance
  /** Pleine ou Réduite : pastilles d'initiales de 28 et 44 px, points du classeur. */
  shown: boolean
  /** Teinte affichée : `null` en Aucune ou sans lieu. */
  tint: TintKey | null
  washes: AmbianceWashes | null
}

export function useAmbianceLevel(): { level: AppearanceAmbiance; shown: boolean } {
  const level = useAppearanceStore((s) => s.appearance.ambiance)
  return { level, shown: ambianceShown(level) }
}

export function useSceneAmbiance(): SceneAmbiance {
  const { level, shown } = useAmbianceLevel()
  const theme = useAppearanceStore((s) => effectiveTheme(s))
  // Une fiche déduite du dialogue n'a pas de lieu : seule la fiche enregistrée compte.
  const tint = useGraphStore((s) => (shown ? placeTint(s.scene?.place ?? null) : null))
  const washes = useMemo(() => (tint ? ambianceWashes(tint, theme) : null), [tint, theme])
  return { level, shown, tint, washes }
}
