/**
 * Disposition du classeur d'une scène (story 20.5, lot D ; README § 12) : ouvert (252 px) à
 * partir de 1280 px, rail (48 px) entre 1024 et 1280, tiroir en dessous. Le repli à la main
 * se mémorise au-dessus de 1280 ; en dessous, ouvrir le rail ne vaut que pour la session et se
 * perd au changement de palier. CTRL+\ replie classeur et fiche jusqu'au second appui (mode
 * Focus provisoire, jusqu'à 20.16).
 */
import { useCallback, useEffect, useState } from 'react'
import { useMediaQuery } from '../../../hooks/useMediaQuery'

export const SCENE_BINDER_COLLAPSED_STORAGE_KEY = 'ui.sceneBinderCollapsed'

export const SCENE_WIDE_QUERY = '(min-width: 1280px)'
export const SCENE_MEDIUM_QUERY = '(min-width: 1024px)'
export const SCENE_TABLET_QUERY = '(min-width: 768px)'

/** `wide` ≥ 1280 · `medium` 1024–1280 · `narrow` < 1024. */
export type SceneTier = 'wide' | 'medium' | 'narrow'
export type SceneBinderMode = 'open' | 'rail' | 'drawer'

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

/**
 * CTRL+\ sur la touche physique (sur AZERTY le caractère `\` demande ALTGR) ; le caractère
 * suffit quand l'événement ne porte pas de code (clavier virtuel, événement synthétique).
 */
export function isFocusShortcut(event: KeyboardEvent): boolean {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return false
  return event.code === 'Backslash' || (!event.code && event.key === '\\')
}

export interface SceneBinderLayout {
  tier: SceneTier
  /** < 768 px : en-tête, barre d'état et barre de vue réduites. */
  compact: boolean
  binderMode: SceneBinderMode
  /** Tiroir (< 1024) ouvert. */
  drawerOpen: boolean
  sheetHidden: boolean
  openBinder: () => void
  collapseBinder: () => void
  closeDrawer: () => void
  toggleFocus: () => void
}

export function useSceneBinderLayout(): SceneBinderLayout {
  const wide = useMediaQuery(SCENE_WIDE_QUERY)
  const medium = useMediaQuery(SCENE_MEDIUM_QUERY)
  const tablet = useMediaQuery(SCENE_TABLET_QUERY)
  const tier: SceneTier = wide ? 'wide' : medium ? 'medium' : 'narrow'

  const [wideCollapsed, setWideCollapsed] = useState(readCollapsed)
  const [mediumOpen, setMediumOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [focusBinder, setFocusBinder] = useState(false)
  const [sheetHidden, setSheetHidden] = useState(false)

  // Ce qui s'ouvre sous 1280 px ne vaut que pour le palier où on l'a ouvert.
  useEffect(() => {
    setMediumOpen(false)
    setDrawerOpen(false)
  }, [tier])

  // Rouvrir le classeur sort entièrement du mode Focus : la fiche n'a pas d'autre bouton pour revenir.
  const openBinder = useCallback(() => {
    setFocusBinder(false)
    setSheetHidden(false)
    if (tier === 'wide') {
      setWideCollapsed(false)
      writeCollapsed(false)
    } else if (tier === 'medium') {
      setMediumOpen(true)
    } else {
      setDrawerOpen(true)
    }
  }, [tier])

  const collapseBinder = useCallback(() => {
    if (tier === 'wide') {
      setWideCollapsed(true)
      writeCollapsed(true)
    } else if (tier === 'medium') {
      setMediumOpen(false)
    } else {
      setDrawerOpen(false)
    }
  }, [tier])

  const closeDrawer = useCallback(() => setDrawerOpen(false), [])

  const focusActive = focusBinder || sheetHidden
  const toggleFocus = useCallback(() => {
    const next = !focusActive
    setFocusBinder(next)
    setSheetHidden(next)
  }, [focusActive])

  let binderMode: SceneBinderMode
  if (tier === 'narrow') binderMode = 'drawer'
  else if (focusBinder) binderMode = 'rail'
  else if (tier === 'wide') binderMode = wideCollapsed ? 'rail' : 'open'
  else binderMode = mediumOpen ? 'open' : 'rail'

  return {
    tier,
    compact: !tablet,
    binderMode,
    drawerOpen: tier === 'narrow' && drawerOpen && !focusBinder,
    sheetHidden,
    openBinder,
    collapseBinder,
    closeDrawer,
    toggleFocus,
  }
}
