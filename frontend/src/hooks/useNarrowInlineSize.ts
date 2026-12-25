import {
  useCallback,
  useLayoutEffect,
  useState,
  type RefCallback,
} from 'react'

/**
 * Largeur approximative pour le chrome quand jsdom ne remplit pas offsetWidth (flex / %).
 * Parcourt style.width en px ou % jusqu’à un ancêtre dimensionné.
 */
function readLayoutWidthPx(el: HTMLElement | null): number {
  if (!el) return 0
  if (el.offsetWidth > 0) return el.offsetWidth
  if (el.clientWidth > 0) return el.clientWidth
  const sw = el.style.width
  if (typeof sw === 'string' && sw.endsWith('px')) {
    const px = parseInt(sw, 10)
    if (!Number.isNaN(px) && px > 0) return px
  }
  if (typeof sw === 'string' && sw.endsWith('%')) {
    const pw = readLayoutWidthPx(el.parentElement)
    if (pw > 0) return Math.max(0, Math.round((parseFloat(sw) / 100) * pw))
  }
  return readLayoutWidthPx(el.parentElement)
}

/**
 * Détecte si l’élément référencé est plus étroit qu’un seuil (largeur utile colonne / rail).
 * Utilisé pour le chrome segmenté et les titres de panneau (story 17.6).
 *
 * **Ref callback (Story 17.8)** : la ref retournée est une *callback ref* pour que
 * `ResizeObserver` s’attache dès que le nœud DOM existe — y compris s’il est rendu
 * conditionnellement après le premier paint (onglet inactif, drawer, modale). Un
 * `useRef` + `useEffect` seul ne se ré-exécute pas quand `ref.current` passe de `null`
 * à un élément sans changement de dépendances du hook.
 */
export function useNarrowInlineSize(thresholdPx: number): {
  ref: RefCallback<HTMLDivElement>
  isNarrow: boolean
} {
  // Nœud en state (pas en ref) : le cycle de vie du ResizeObserver vit dans un effet.
  // Sous React.StrictMode, le démontage simulé exécute le cleanup (disconnect) puis
  // RE-JOUE l'effet — un RO créé dans la callback ref, lui, ne serait jamais recréé
  // (les callback refs ne sont pas ré-invoquées) et le hook resterait aveugle après
  // le premier paint. Bug observé en dev : toolbar figée en narrow après resize.
  const [observedNode, setObservedNode] = useState<HTMLDivElement | null>(null)
  const [isNarrow, setIsNarrow] = useState(false)

  const attachToNode = useCallback((node: HTMLDivElement | null) => {
    setObservedNode(node)
  }, [])

  useLayoutEffect(() => {
    if (!observedNode) {
      setIsNarrow(false)
      return
    }

    // Garde anti-course : le rAF imbriqué ne peut pas être annulé par son id parent —
    // sans ce flag, une mesure périmée peut réécrire isNarrow après démontage.
    let cancelled = false
    const measure = () => {
      if (cancelled) return
      setIsNarrow(readLayoutWidthPx(observedNode) < thresholdPx)
    }

    measure()
    // ~2 frames : laisser le layout se stabiliser après attache ref (AC Story 17.8).
    const raf1 = requestAnimationFrame(() => {
      measure()
      requestAnimationFrame(() => {
        measure()
      })
    })

    const ro = new ResizeObserver(() => {
      measure()
    })
    ro.observe(observedNode)

    return () => {
      cancelled = true
      cancelAnimationFrame(raf1)
      ro.disconnect()
    }
  }, [observedNode, thresholdPx])

  return { ref: attachToNode, isNarrow }
}
