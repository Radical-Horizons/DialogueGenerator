/**
 * Qui ouvre la Discussion (story 20.21) et si « Pourquoi ? » se montre : lecteur ou écrivain, tiroir
 * possible (compte, scène chargée, hors téléphone), génération rattachée à la réplique.
 */
import {
  useDiscussionAvailability,
  type DiscussionAvailability,
} from '../../../hooks/useDiscussionAvailability'
import { useSceneReadOnly } from '../../../hooks/useSceneReadOnly'
import type { DiscussionAccess } from '../../../store/discussionStore'
import { useDrawerStore } from '../../../store/drawerStore'

export function useDiscussionAccess(): DiscussionAccess {
  return useSceneReadOnly() ? 'reader' : 'writer'
}

/** « Pourquoi ? » se montre-t-il, et dans quel état, pour cette réplique ? */
export function useWhyState(nodeId: string): { shown: boolean; access: DiscussionAccess; availability: DiscussionAvailability } {
  const allowed = useDrawerStore((s) => s.allowed.discussion)
  const access = useDiscussionAccess()
  const availability = useDiscussionAvailability(nodeId)
  return { shown: allowed, access, availability: access === 'writer' ? availability : 'available' }
}
