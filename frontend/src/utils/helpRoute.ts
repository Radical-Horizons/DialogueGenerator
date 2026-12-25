/**
 * Adresse de la page d'aide et écran d'où l'on vient (story 11.2). Hors de `components/help` : les
 * accès (classeur, colonnes, palette, en-tête) lisent ceci sans charger la page d'aide.
 */
import { readSceneLocation, SCENE_PATH, type SceneView } from './sceneRoute'

export const HELP_PATH = '/aide'
export const HELP_GUIDE_PARAM = 'guide'
export const HELP_QUERY_PARAM = 'q'
/** Guide ouvert sans `?guide=`. */
export const HELP_DEFAULT_GUIDE = 'premiers-pas'

export function helpHref(guideId?: string | null, sectionId?: string | null): string {
  const base = guideId ? `${HELP_PATH}?${new URLSearchParams({ [HELP_GUIDE_PARAM]: guideId }).toString()}` : HELP_PATH
  return sectionId ? `${base}#${encodeURIComponent(sectionId)}` : base
}

/**
 * Section visée par le hash de l'adresse. Un hash mal encodé (lien tronqué, collé) ne se décode
 * pas : il est gardé brut, ne désigne aucune section, et la page s'ouvre en haut.
 */
export function helpAnchorFromHash(hash: string): string {
  const raw = hash.replace(/^#/, '')
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

/** Écran quitté pour l'aide, gardé dans `location.state` : l'historique du navigateur le rend après F5. */
export interface HelpOrigin {
  path: string
  /** « Retour à la scène ». */
  label: string
  /** « Le passeur du lac · Graphe ». */
  detail?: string
}

export interface HelpLinkState {
  from: HelpOrigin | null
}

export const HELP_HOME_RETURN: HelpOrigin = { path: SCENE_PATH, label: 'Toutes les scènes' }

const VIEW_LABELS: Record<SceneView, string> = { script: 'Script', graphe: 'Graphe', jouer: 'Jouer' }

const RETURN_LABELS: Record<string, string> = {
  '/reglages': 'Retour aux réglages',
  '/fiches': 'Retour aux fiches',
  '/profils': 'Retour aux profils',
  '/usage': "Retour à l'usage",
  '/admin': "Retour à l'administration",
  '/login': 'Retour à la connexion',
}

/** Chemin de l'app seulement : `//hôte` et `/\hôte` mèneraient ailleurs. */
function isAppPath(path: string): boolean {
  return /^\/(?![/\\])/.test(path) && path !== HELP_PATH && !path.startsWith(`${HELP_PATH}?`)
}

export function helpOriginAt(pathname: string, search: string, sceneTitle: string | null): HelpOrigin | null {
  const path = `${pathname}${search}`
  if (!isAppPath(path)) return null
  if (pathname !== SCENE_PATH) return { path, label: RETURN_LABELS[pathname] ?? 'Retour' }
  const { sceneId, view } = readSceneLocation(new URLSearchParams(search))
  if (!sceneId) return { ...HELP_HOME_RETURN, path }
  return {
    path,
    label: 'Retour à la scène',
    detail: [sceneTitle?.trim(), VIEW_LABELS[view]].filter(Boolean).join(' · '),
  }
}

/** Écran d'origine lu dans `location.state` ; `null` s'il manque ou ne désigne pas un écran de l'app. */
export function readHelpOrigin(state: unknown): HelpOrigin | null {
  const from = (state as { from?: unknown } | null)?.from as Partial<HelpOrigin> | null | undefined
  if (!from || typeof from.path !== 'string' || typeof from.label !== 'string' || !isAppPath(from.path)) return null
  return { path: from.path, label: from.label, ...(typeof from.detail === 'string' ? { detail: from.detail } : {}) }
}
