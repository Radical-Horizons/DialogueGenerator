/**
 * « Aller au contenu » : premier arrêt de TAB d'une page, visible seulement quand il a le focus. Dans le
 * Script, TAB mène à la suite à écrire (`useScriptJumps`) : le lien y reste atteignable au lecteur d'écran.
 */
import { useEffect, useRef, type MouseEvent } from 'react'
import { useLocation } from 'react-router-dom'
import { layer } from '../../theme/layers'
import { readSceneLocation } from '../../utils/sceneRoute'

export function SkipLink() {
  const { pathname, search } = useLocation()
  const page = `${pathname} ${readSceneLocation(new URLSearchParams(search)).sceneId ?? ''}`
  const topRef = useRef<HTMLSpanElement>(null)

  // Le navigateur repart de l'endroit où était le lien cliqué, disparu avec l'écran quitté : poser puis
  // retirer le focus en haut de page y ramène le prochain TAB.
  useEffect(() => {
    const active = document.activeElement
    if (active && active !== document.body) return
    topRef.current?.focus({ preventScroll: true })
    topRef.current?.blur()
  }, [page])

  const skip = (event: MouseEvent) => {
    event.preventDefault()
    const main = document.querySelector<HTMLElement>('main')
    if (!main) return
    if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1')
    main.focus({ preventScroll: true })
  }

  return (
    <>
      <span ref={topRef} tabIndex={-1} />
      <a href="#contenu" className="dg-skip-link" onClick={skip} style={{ zIndex: layer.reason }}>
        Aller au contenu
      </a>
    </>
  )
}
