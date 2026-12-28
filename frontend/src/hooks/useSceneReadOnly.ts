import { useAuthStore } from '../store/authStore'
import { useGraphStore } from '../store/graphStore'
import { READ_ONLY_REASON, SAMPLE_READ_ONLY_REASON } from '../utils/inactiveReasons'
import { isSampleScene } from '../utils/sampleScene'

/** La scène ouverte se lit sans s'écrire : invité, ou compte sans droit d'écriture. */
export function useSceneReadOnly(): boolean {
  const canEditDocument = useGraphStore((state) => state.canEditDocument)
  const isGuest = useAuthStore((state) => state.user?.role === 'guest')
  return isGuest || canEditDocument === false
}

/** Pourquoi la scène ouverte ne s'écrit pas ; `null` : elle s'écrit. L'invité ne copie pas l'exemple. */
export function useReadOnlyReason(): string | null {
  const readOnly = useSceneReadOnly()
  const sampleReason = useSampleSceneReason()
  return readOnly ? (sampleReason ?? READ_ONLY_REASON) : null
}

/** Raison des gestes que le serveur refuse sur la seule scène d'exemple (export, évaluation payante). */
export function useSampleSceneReason(): string | null {
  const sample = useGraphStore((state) => isSampleScene(state.documentId))
  const isGuest = useAuthStore((state) => state.user?.role === 'guest')
  if (!sample) return null
  return isGuest ? READ_ONLY_REASON : SAMPLE_READ_ONLY_REASON
}
