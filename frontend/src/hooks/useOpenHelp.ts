/**
 * Ouvrir l'aide en retenant l'écran quitté (story 11.2) : `useHelpLinkState` pour un lien,
 * `useOpenHelp` pour une commande. Dans l'aide, l'écran d'origine est recopié tel quel.
 */
import { useCallback, useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useGraphStore } from '../store/graphStore'
import { normalizeDialogueFilenameKey } from '../utils/formatDialogueTitle'
import { HELP_PATH, helpHref, helpOriginAt, readHelpOrigin, type HelpLinkState } from '../utils/helpRoute'
import { readSceneLocation, SCENE_PATH } from '../utils/sceneRoute'

export function useHelpLinkState(): HelpLinkState {
  const { pathname, search, state } = useLocation()
  // Seulement sur l'écran de la scène, et seulement si le store tient bien celle de l'adresse.
  const sceneTitle = useGraphStore((s) => {
    if (pathname !== SCENE_PATH || !s.documentId) return null
    const { sceneId } = readSceneLocation(new URLSearchParams(search))
    if (!sceneId || normalizeDialogueFilenameKey(s.documentId) !== normalizeDialogueFilenameKey(sceneId)) return null
    return typeof s.document?.title === 'string' ? s.document.title : null
  })
  return useMemo(
    () => ({ from: pathname === HELP_PATH ? readHelpOrigin(state) : helpOriginAt(pathname, search, sceneTitle) }),
    [pathname, search, state, sceneTitle],
  )
}

export function useOpenHelp() {
  const navigate = useNavigate()
  const state = useHelpLinkState()
  const openHelp = useCallback(
    (guideId?: string | null, sectionId?: string | null) => navigate(helpHref(guideId, sectionId), { state }),
    [navigate, state],
  )
  return { openHelp }
}
