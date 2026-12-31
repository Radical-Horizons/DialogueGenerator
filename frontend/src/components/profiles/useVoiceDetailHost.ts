import { useRef, useState } from 'react'

export interface VoiceDetailHost {
  element: HTMLDivElement
  /** Champ qui avait le focus quand le conteneur a quitté la page. */
  focused: { current: HTMLElement | null }
}

/**
 * Conteneur stable du détail d'une voix. Rendu tantôt sous sa ligne, tantôt dans la colonne de droite,
 * l'éditeur serait recréé au passage de 1024 px (tablette pivotée) et perdrait la frappe en cours : il
 * reste monté dans ce conteneur (portail), et c'est le conteneur qui se déplace.
 */
export function useVoiceDetailHost(): VoiceDetailHost {
  const [element] = useState(() => document.createElement('div'))
  const focused = useRef<HTMLElement | null>(null)
  return { element, focused }
}
