import type { GddImageEntry } from '../../../../api/gddImages'
import type { UnityDialogueMetadata } from '../../../../types/api'
import type { AppearanceAmbiance } from '../../../../utils/appearance'
import type { HomeWashes } from '../../../../utils/sceneAmbiance'
import type { sceneCover } from '../sceneCoverModel'

export interface SceneMenuRequest {
  scene: UnityDialogueMetadata
  clientX: number
  clientY: number
  /** Ouvert par « ⋯ » ou au clavier : le focus entre dans le menu et revient là à la fermeture. */
  returnFocus: HTMLElement | null
}

/** Ambiance de la vue Couvertures, calculée une fois pour toutes les cartes. */
export interface CoverContext {
  level: AppearanceAmbiance
  index: Record<string, GddImageEntry> | null
  canWrite: boolean
  washesOf: (tint: ReturnType<typeof sceneCover>['tint']) => HomeWashes | null
}
