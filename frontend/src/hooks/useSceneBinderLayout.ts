/**
 * Disposition du classeur d'une scène (story 20.5, lot D ; README § 12) : ouvert (252 px) à
 * partir de 1280 px, rail (48 px) entre 1024 et 1280, tiroir en dessous. Le repli à la main
 * se mémorise au-dessus de 1280 ; en dessous, ouvrir le rail ne vaut que pour la session et se
 * perd au changement de palier. Le tiroir est une sorte de plus de `drawerStore` : il en remplace un
 * autre ou est remplacé, et élargir la fenêtre lui retire son droit. En mode Focus (`useSceneFocus`,
 * story 20.16), le classeur est masqué, tiroir compris, sans toucher au repli mémorisé.
 */
import { useCallback, useEffect, useState } from 'react'
import { useDrawerStore } from '../store/drawerStore'
import { useDrawerHost } from './useDrawerHost'
import { useMediaQuery } from './useMediaQuery'

export const SCENE_BINDER_COLLAPSED_STORAGE_KEY = 'ui.sceneBinderCollapsed'

export const SCENE_WIDE_QUERY = '(min-width: 1280px)'
export const SCENE_MEDIUM_QUERY = '(min-width: 1024px)'
export const SCENE_TABLET_QUERY = '(min-width: 768px)'

/**
 * Téléphone (< 768 px, README § 12, story 20.18 lot A) : la même requête que `compact`, pour les
 * composants profonds (Script, emplacement, cartes) sans passage de prop.
 */
/** Lecture ponctuelle du même seuil, hors rendu (gestes servis par une fonction). */
export function isScenePhoneNow(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return !window.matchMedia(SCENE_TABLET_QUERY).matches
}

export function useScenePhone(): boolean {
  const tablet = useMediaQuery(SCENE_TABLET_QUERY)
  // Sans `matchMedia` (jsdom nu, vieux moteur), rien ne dit qu'on est au téléphone : rendu de bureau.
  return !tablet && typeof window !== 'undefined' && typeof window.matchMedia === 'function'
}

/** `wide` ≥ 1280 · `medium` 1024–1280 · `narrow` < 1024. */
export type SceneTier = 'wide' | 'medium' | 'narrow'
export type SceneBinderMode = 'open' | 'rail' | 'drawer' | 'hidden'

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SCENE_BINDER_COLLAPSED_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

function writeCollapsed(collapsed: boolean): void {
  try {
    if (collapsed) window.localStorage.setItem(SCENE_BINDER_COLLAPSED_STORAGE_KEY, '1')
    else window.localStorage.removeItem(SCENE_BINDER_COLLAPSED_STORAGE_KEY)
  } catch {
    // Stockage indisponible : le repli ne vaut que pour la session.
  }
}

export interface SceneBinderLayout {
  tier: SceneTier
  /** < 768 px : en-tête, barre d'état et barre de vue réduites. */
  compact: boolean
  binderMode: SceneBinderMode
  /** Tiroir (< 1024) ouvert. */
  drawerOpen: boolean
  openBinder: () => void
  collapseBinder: () => void
  closeDrawer: () => void
}

const closeDrawer = () => useDrawerStore.getState().closeDrawer('binder')

export function useSceneBinderLayout(focusActive = false): SceneBinderLayout {
  const wide = useMediaQuery(SCENE_WIDE_QUERY)
  const medium = useMediaQuery(SCENE_MEDIUM_QUERY)
  const phone = useScenePhone()
  const tier: SceneTier = wide ? 'wide' : medium ? 'medium' : 'narrow'

  const [wideCollapsed, setWideCollapsed] = useState(readCollapsed)
  const [mediumOpen, setMediumOpen] = useState(false)
  const drawer = useDrawerHost('binder', tier === 'narrow')

  // Le rail ouvert à la main ne vaut que pour le palier où on l'a ouvert.
  useEffect(() => setMediumOpen(false), [tier])

  const openBinder = useCallback(() => {
    if (tier === 'wide') {
      setWideCollapsed(false)
      writeCollapsed(false)
    } else if (tier === 'medium') {
      setMediumOpen(true)
    } else {
      useDrawerStore.getState().openDrawer({ kind: 'binder' })
    }
  }, [tier])

  const collapseBinder = useCallback(() => {
    if (tier === 'wide') {
      setWideCollapsed(true)
      writeCollapsed(true)
    } else if (tier === 'medium') {
      setMediumOpen(false)
    } else {
      closeDrawer()
    }
  }, [tier])

  let binderMode: SceneBinderMode
  if (focusActive) binderMode = 'hidden'
  else if (tier === 'narrow') binderMode = 'drawer'
  else if (tier === 'wide') binderMode = wideCollapsed ? 'rail' : 'open'
  else binderMode = mediumOpen ? 'open' : 'rail'

  return {
    tier,
    compact: phone,
    binderMode,
    drawerOpen: drawer !== null && !focusActive,
    openBinder,
    collapseBinder,
    closeDrawer,
  }
}
