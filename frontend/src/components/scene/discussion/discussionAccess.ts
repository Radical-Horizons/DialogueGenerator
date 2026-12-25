/**
 * Qui ouvre la Discussion (story 20.21) et si « Pourquoi ? » se montre : invité, lecteur ou écrivain,
 * tiroir possible (scène chargée, hors téléphone), génération rattachée à la réplique.
 */
import {
  useDiscussionAvailability,
  type DiscussionAvailability,
} from '../../../hooks/useDiscussionAvailability'
import { useAuthStore } from '../../../store/authStore'
import type { DiscussionAccess } from '../../../store/discussionStore'
import { useDrawerStore } from '../../../store/drawerStore'
import { useGraphStore } from '../../../store/graphStore'

/** Même règle que la scène : sans session écrivain, invité ; sans droit d'écriture, lecteur. */
export function useDiscussionAccess(): DiscussionAccess {
  const guest = useAuthStore((s) => !(s.isAuthenticated && s.user && s.user.role !== 'guest'))
  const canEditDocument = useGraphStore((s) => s.canEditDocument)
  if (guest) return 'guest'
  return canEditDocument === false ? 'reader' : 'writer'
}

/** « Pourquoi ? » se montre-t-il, et dans quel état, pour cette réplique ? */
export function useWhyState(nodeId: string): { shown: boolean; access: DiscussionAccess; availability: DiscussionAvailability } {
  const allowed = useDrawerStore((s) => s.allowed.discussion)
  const access = useDiscussionAccess()
  const availability = useDiscussionAvailability(nodeId)
  return { shown: allowed, access, availability: access === 'writer' ? availability : 'available' }
}
