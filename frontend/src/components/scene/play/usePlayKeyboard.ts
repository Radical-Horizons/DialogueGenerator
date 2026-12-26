/**
 * Touches de la partie (hors champ, rien d'ouvert par-dessus) : 1–9 choisissent (position de la
 * touche : la rangée du haut d'un clavier AZERTY compte), RETOUR ARRIÈRE revient, R rejoue, D replie
 * le rail, J va à une réplique, G l'ouvre dans le graphe, ENTRÉE continue une réplique sans réponse.
 */
import { useEffect, useRef } from 'react'
import { useCommandPaletteStore } from '../../../store/commandPaletteStore'
import { isTextEntryElement } from '../../../utils/keyboardTargets'
import { isModalOpen } from '../script/scriptKeyboard'
import type { PlayActions } from './usePlayActions'
import type { PlaySession } from './usePlaySession'

/** Chiffre 1–9 par position de touche (AZERTY sans Maj), sinon par caractère. */
function digitOf(event: KeyboardEvent): number | null {
  const byCode = /^(?:Digit|Numpad)([1-9])$/.exec(event.code ?? '')
  if (byCode) return Number(byCode[1])
  return /^[1-9]$/.test(event.key) ? Number(event.key) : null
}

export function usePlayKeyboard(
  tail: PlaySession['replay']['tail'],
  { back, restart, toggleRail, choose, continueLinear, openInScript, canOpenGraph, openInGraph, openJump }: PlayActions,
  compact: boolean,
): void {
  const keyRef = useRef<(event: KeyboardEvent) => void>(() => {})
  keyRef.current = (event) => {
    if (tail.kind === 'empty') return
    const digit = digitOf(event)
    if (digit !== null) {
      // Touche tenue : un seul choix, pas une réponse par répétition.
      if (event.repeat) {
        event.preventDefault()
        return
      }
      if (tail.kind !== 'choices') return
      const choice = tail.choices[digit - 1]
      if (!choice) return
      if (choice.status === 'empty') {
        event.preventDefault()
        openInScript(tail.node.id)
        return
      }
      if (choice.status !== 'playable') return
      event.preventDefault()
      choose(choice)
      return
    }
    if (event.key === 'Backspace') {
      event.preventDefault()
      back()
      return
    }
    const letter = event.key.toLowerCase()
    if (letter === 'r' && !event.repeat) {
      event.preventDefault()
      restart()
      return
    }
    if (letter === 'd' && !event.repeat && !compact) {
      event.preventDefault()
      toggleRail()
      return
    }
    if ((event.code === 'KeyJ' || letter === 'j') && !event.repeat) {
      event.preventDefault()
      openJump()
      return
    }
    if ((event.code === 'KeyG' || letter === 'g') && !event.repeat && canOpenGraph) {
      event.preventDefault()
      openInGraph()
      return
    }
    if (event.key === 'Enter' && tail.kind === 'continue') {
      // ENTRÉE sur un bouton garde son sens natif.
      const active = document.activeElement
      if (active && active !== document.body && active.closest('button, a[href], [role="button"]')) return
      event.preventDefault()
      continueLinear()
    }
  }
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return
      if (useCommandPaletteStore.getState().isOpen || isModalOpen()) return
      if (isTextEntryElement(document.activeElement) || isTextEntryElement(event.target as Element | null)) return
      keyRef.current(event)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])
}
