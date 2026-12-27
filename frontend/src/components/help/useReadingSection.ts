/** Section en cours de lecture d'un guide (story 11.2) : la dernière dont le haut est passé sous le bord. */
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

/** Marge sous le bord haut : une section est lue quand son titre y arrive. */
const READING_MARGIN_PX = 80

export function readingSectionAt(tops: readonly { id: string; top: number }[], atBottom: boolean): string | null {
  if (tops.length === 0) return null
  if (atBottom) return tops[tops.length - 1]!.id
  let current = tops[0]!.id
  for (const { id, top } of tops) if (top <= READING_MARGIN_PX) current = id
  return current
}

export interface ReadingSectionOptions {
  /** Zone qui défile ; `null` : la page entière. */
  scrollRef: RefObject<HTMLElement> | null
  sectionIds: readonly string[]
  /** Section visée par l'adresse. */
  anchor: string
  /** Change à chaque navigation : deux liens vers la même section y ramènent deux fois. */
  navigationKey: string
}

export function useReadingSection({ scrollRef, sectionIds, anchor, navigationKey }: ReadingSectionOptions) {
  const [readingId, setReadingId] = useState<string | null>(null)
  // Position atteinte en allant à une ancre : tant que rien ne bouge, c'est elle qu'on lit, même
  // si la fin du guide l'empêche de monter jusqu'en haut.
  const landedAtRef = useRef<number | null>(null)
  const scroller = useCallback(
    () => scrollRef?.current ?? (typeof document === 'undefined' ? null : (document.scrollingElement as HTMLElement | null)),
    [scrollRef],
  )
  const idsKey = sectionIds.join('|')

  const measure = useCallback(() => {
    const ids = idsKey ? idsKey.split('|') : []
    const box = scroller()
    if (!box || box.scrollTop <= 0) return ids[0] ?? null
    const edge = scrollRef?.current ? box.getBoundingClientRect().top : 0
    const tops = ids.flatMap((id) => {
      const element = document.getElementById(id)
      return element ? [{ id, top: element.getBoundingClientRect().top - edge }] : []
    })
    return readingSectionAt(tops, box.scrollTop + box.clientHeight >= box.scrollHeight - 2)
  }, [idsKey, scroller, scrollRef])

  useEffect(() => {
    const ids = idsKey ? idsKey.split('|') : []
    const target = anchor ? document.getElementById(anchor) : null
    if (target) {
      target.scrollIntoView?.({ block: 'start' })
      target.focus?.({ preventScroll: true })
      landedAtRef.current = scroller()?.scrollTop ?? null
      // L'introduction n'est pas au sommaire : rien n'y est marqué tant qu'elle est visée.
      setReadingId(ids.includes(anchor) ? anchor : null)
    } else {
      landedAtRef.current = null
      setReadingId(measure())
    }
  }, [anchor, navigationKey, idsKey, scroller, measure])

  useEffect(() => {
    const source: HTMLElement | Window = scrollRef?.current ?? window
    const onScroll = () => {
      const box = scroller()
      if (!box || (landedAtRef.current !== null && Math.abs(box.scrollTop - landedAtRef.current) < 1)) return
      landedAtRef.current = null
      setReadingId(measure())
    }
    source.addEventListener('scroll', onScroll, { passive: true })
    return () => source.removeEventListener('scroll', onScroll)
  }, [scrollRef, scroller, measure])

  return readingId
}
