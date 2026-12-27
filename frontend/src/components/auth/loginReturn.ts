/** Adresse où revenir une fois connecté, portée par l'état de navigation de `/login`. */
import { useLocation } from 'react-router-dom'
import { SCENE_HOME_HREF } from '../scene/shell/legacyRoutes'

export const LOGIN_PATH = '/login'

interface LoginReturn {
  from: string
}

/** État à donner à la navigation vers `/login` ; depuis `/login` même, l'adresse déjà retenue. */
export function useLoginReturn(): LoginReturn | null {
  const { pathname, search, state } = useLocation()
  return pathname === LOGIN_PATH ? (state as LoginReturn | null) : { from: pathname + search }
}

export function useLoginDestination(): string {
  return (useLocation().state as LoginReturn | null)?.from ?? SCENE_HOME_HREF
}
