import { useLayoutEffect, useRef } from 'react'
import type { VoiceDetailHost } from './useVoiceDetailHost'

/** Place du conteneur dans la page ; il y arrive avec le focus qu'il avait à la place d'avant. */
export function VoiceDetailSlot({ host: { element, focused } }: { host: VoiceDetailHost }) {
  const place = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    place.current?.append(element)
    focused.current?.focus({ preventScroll: true })
    focused.current = null
    return () => {
      const active = document.activeElement
      focused.current = active instanceof HTMLElement && element.contains(active) ? active : null
    }
  }, [element, focused])
  return <div ref={place} />
}
