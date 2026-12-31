import { useLayoutEffect, useState } from 'react'

/**
 * Place de la barre de vue, qui ne passe jamais à la ligne. `medium` : 1024 px, ou 1280 avec le
 * classeur ; `small` : téléphone, tablette, ou 1024 px avec le classeur ouvert.
 */
export type BarRoom = 'wide' | 'medium' | 'small'

const WIDE_FROM_PX = 1160
const MEDIUM_FROM_PX = 940

export function useBarRoom(slot: HTMLElement | null): BarRoom {
  const [room, setRoom] = useState<BarRoom>('wide')
  useLayoutEffect(() => {
    const bar = slot?.parentElement
    if (!bar) return
    const measure = () => {
      const width = bar.clientWidth
      if (width) setRoom(width >= WIDE_FROM_PX ? 'wide' : width >= MEDIUM_FROM_PX ? 'medium' : 'small')
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(bar)
    return () => observer.disconnect()
  }, [slot])
  return room
}
