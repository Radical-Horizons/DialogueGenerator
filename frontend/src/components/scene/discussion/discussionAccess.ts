/**
 * Qui ouvre la Discussion (story 20.21) et si « Pourquoi ? » se montre : invité, lecteur ou écrivain,
 * tiroir possible (scène chargée, hors téléphone), génération rattachée à la réplique.
 */
import {
  useDiscussionAvailability,
  type DiscussionAvailability,
} from '../../../hooks/useDiscussionAvailability'
import { useAskStore } from '../../../store/askStore'
import { useAuthStore } from '../../../store/authStore'
import { useDiscussionStore, type DiscussionAccess } from '../../../store/discussionStore'
import { useGraphStore } from '../../../store/graphStore'
import { useVersionsDrawerStore } from '../../../store/versionsDrawerStore'

/** Même règle que la scène : sans session écrivain, invité ; sans droit d'écriture, lecteur. */
export function useDiscussionAccess(): DiscussionAccess {
  const guest = useAuthStore((s) => !(s.isAuthenticated && s.user && s.user.role !== 'guest'))
  const canEditDocument = useGraphStore((s) => s.canEditDocument)
  if (guest) return 'guest'
  return canEditDocument === false ? 'reader' : 'writer'
}

/** « Pourquoi ? » se montre-t-il, et dans quel état, pour cette réplique ? */
export function useWhyState(nodeId: string): { shown: boolean; access: DiscussionAccess; availability: DiscussionAvailability } {
  const allowed = useDiscussionStore((s) => s.drawerAllowed)
  const access = useDiscussionAccess()
  const availability = useDiscussionAvailability(nodeId)
  return { shown: allowed, access, availability: access === 'writer' ? availability : 'available' }
}

/** Ouvre le tiroir sur la réplique (tiroir Contexte et Lot fermés par la scène). */
export function openDiscussion(nodeId: string, access: DiscussionAccess, conversationId?: string): void {
  useAskStore.getState().close()
  useVersionsDrawerStore.getState().close()
  void useDiscussionStore.getState().open(nodeId, access, conversationId)
}
