import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import type { UnityDialogueMetadata } from '../../../../types/api'
import type { SceneMenuRequest } from './homeTypes'

/** Menu d'une scène (clic droit ou « ⋯ »), et où va le focus quand il se ferme. */
export function useSceneMenu(scenes: UnityDialogueMetadata[] | null, homeRef: RefObject<HTMLElement>) {
  const [menu, setMenu] = useState<SceneMenuRequest | null>(null)
  const menuRef = useRef(menu)
  menuRef.current = menu
  const focusFirstScene = useCallback(() => {
    homeRef.current?.querySelector<HTMLElement>('[data-testid="scene-home-item"]')?.focus()
  }, [homeRef])
  const closeMenu = useCallback(() => {
    const returnFocus = menuRef.current?.returnFocus
    setMenu(null)
    if (!returnFocus) return
    if (returnFocus.isConnected) returnFocus.focus()
    else focusFirstScene()
  }, [focusFirstScene])

  // Scène supprimée : sa ligne peut disparaître après la fermeture du menu, et le focus avec elle.
  // Le listing relu sans elle rend le focus à la liste plutôt qu'à la page (où ↵ reprendrait une
  // scène) ; le drapeau ne vit que jusqu'à cette relecture.
  const refocusAfterDeleteRef = useRef(false)
  const refocusOnNextList = useCallback(() => {
    refocusAfterDeleteRef.current = true
  }, [])
  useEffect(() => {
    if (!refocusAfterDeleteRef.current) return
    refocusAfterDeleteRef.current = false
    const el = document.activeElement
    if (el && el !== document.body && el.isConnected) return
    focusFirstScene()
  }, [scenes, focusFirstScene])

  return { menu, openMenu: setMenu, closeMenu, refocusOnNextList }
}
