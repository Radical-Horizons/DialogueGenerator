import { groupThousands } from '../../../utils/scriptPath'

/** « CHARGEMENT · 19 RÉPLIQUES » ; sans compte connu, « CHARGEMENT » seul. */
export function sceneLoadingLabel(replyCount: number | null | undefined): string {
  if (typeof replyCount !== 'number') return 'CHARGEMENT'
  return `CHARGEMENT · ${groupThousands(replyCount)} ${replyCount > 1 ? 'RÉPLIQUES' : 'RÉPLIQUE'}`
}
