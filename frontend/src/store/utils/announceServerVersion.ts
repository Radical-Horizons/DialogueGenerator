/**
 * Seule annonce d'une scène modifiée ailleurs ou récupérée d'une sauvegarde : dite par
 * l'enregistrement qui réunit ou remplace, quel que soit son appelant (autosave, sortie de scène,
 * avant un lot, un renommage ou une restauration).
 */
import { dialogueDocumentId } from '../../utils/formatDialogueTitle'
import {
  isQuietMerge,
  mergeNotice,
  recoveryNotice,
  sceneMergeNotice,
  sceneRecoveryNotice,
} from '../../utils/mergeNotice'
import { toastManager } from '../toastStore'
import type { VersionMark } from '../types/graphState'

/** Écrire à deux réunit les versions à chaque pause de frappe : sans rien à relire, une annonce suffit. */
export const QUIET_MERGE_NOTICE_MS = 60_000
let quietAnnouncedAt = -Infinity

interface SavedScene {
  documentId: string
  title: unknown
  /** Affichée : l'annonce va dans sa région. Quittée pendant l'envoi : l'annonce la nomme. */
  isOpen: boolean
}

export function announceServerVersion({ recovery, merge }: VersionMark, { documentId, title, isOpen }: SavedScene): void {
  const announce = (inScene: string, elsewhere: (name: string) => string) => {
    if (isOpen && toastManager.hasSceneRegion()) {
      toastManager.show(inScene, 'info', undefined, undefined, { placement: 'scene', mono: true })
    } else {
      toastManager.show(elsewhere(typeof title === 'string' && title ? title : dialogueDocumentId(documentId)), 'info')
    }
  }
  if (recovery) announce(sceneRecoveryNotice(recovery), (name) => recoveryNotice(recovery, name))
  if (!merge) return
  if (isQuietMerge(merge)) {
    if (Date.now() - quietAnnouncedAt < QUIET_MERGE_NOTICE_MS) return
    quietAnnouncedAt = Date.now()
  }
  announce(sceneMergeNotice(merge), (name) => mergeNotice(merge, name))
}
