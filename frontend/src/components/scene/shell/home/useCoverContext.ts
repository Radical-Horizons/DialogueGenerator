import { useMemo } from 'react'
import { useAmbianceLevel } from '../../../../hooks/useSceneAmbiance'
import { effectiveTheme, useAppearanceStore } from '../../../../store/appearanceStore'
import { useGddImageIndex } from '../../../../store/gddImageStore'
import { redesignSurface } from '../../../../theme/redesignTokens'
import type { UnityDialogueMetadata } from '../../../../types/api'
import { homeWashes, type HomeWashes } from '../../../../utils/sceneAmbiance'
import { sceneCoverWantsIndex } from '../sceneCoverModel'
import type { CoverContext } from './homeTypes'

/** Ce que les couvertures ont en commun : ambiance, index des images, lavis par teinte. */
export function useCoverContext(
  scenes: UnityDialogueMetadata[] | null,
  couvertures: boolean,
  canWrite: boolean,
): CoverContext {
  const { level } = useAmbianceLevel()
  const theme = useAppearanceStore((s) => effectiveTheme(s))
  // Index des images : en Pleine seulement (le hook ne demande rien sinon), et s'il y a une fiche.
  const wantsIndex = useMemo(() => couvertures && sceneCoverWantsIndex(scenes ?? []), [couvertures, scenes])
  const index = useGddImageIndex(wantsIndex)
  return useMemo<CoverContext>(() => {
    const cache = new Map<string, HomeWashes>()
    return {
      level,
      index,
      canWrite,
      washesOf: (tint) => {
        if (!tint || level === 'aucune') return null
        let washes = cache.get(tint)
        if (!washes) {
          washes = homeWashes(tint, theme, redesignSurface.base)
          cache.set(tint, washes)
        }
        return washes
      },
    }
  }, [level, index, canWrite, theme])
}
