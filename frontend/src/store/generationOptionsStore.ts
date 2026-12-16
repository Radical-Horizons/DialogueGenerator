/**
 * Option d'une génération, telle que la comparaison côte à côte (écran 2b,
 * `GenerationOptionsColumns`) la reçoit. Le lot d'options de la page Générer est parti avec elle
 * (story 20.11, lot D) : les options d'une réplique vivent dans l'emplacement à écrire
 * (`writeSlotStore.replies`), projetées sur ce type par `scene/slot/optionsModel`.
 */
import type { GenerateUnityDialogueResponse } from '../types/api'

export type GenerationOptionStatus = 'pending' | 'running' | 'completed' | 'error' | 'cancelled'

export interface GenerationOptionSlot {
  /** 0 = première option. */
  index: number
  jobId: string | null
  status: GenerationOptionStatus
  result: GenerateUnityDialogueResponse | null
  error: string | null
}
