/** Touches de la revue : J / K parcourent, G garde, R rejette, TAB va à la suivante À VALIDER, ÉCHAP revient. */
import { useEffect } from 'react'
import { useCommandPaletteStore } from '../../../store/commandPaletteStore'
import { useRewriteStore } from '../../../store/rewriteStore'
import { focusIsInTextEntry } from '../../../utils/keyboardTargets'
import { isControlFocused, isModalOpen } from '../script/scriptKeyboard'
import type { LotReview } from './useLotReview'

export function useLotReviewKeyboard({ move, keep, reject, jumpPending }: LotReview, onClose: () => void): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return
      if (useCommandPaletteStore.getState().isOpen || isModalOpen()) return
      // Une réécriture ouverte garde ses touches : G, R, J, K, TAB et ÉCHAP n'agissent pas ici.
      const rewriteStatus = useRewriteStore.getState().active?.status
      if (rewriteStatus === 'compose' || rewriteStatus === 'loading' || rewriteStatus === 'proposal') return
      // Un champ de texte a le focus : les lettres et TAB lui appartiennent.
      if (focusIsInTextEntry()) return
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key === 'Tab') {
        // Comme au Script : TAB ne quitte pas un bouton ou un lien focalisé.
        if (isControlFocused(document.activeElement)) return
        event.preventDefault()
        jumpPending(event.shiftKey ? -1 : 1)
        return
      }
      if (event.shiftKey) return
      const key = event.key.toLowerCase()
      if (key === 'j') {
        event.preventDefault()
        move(1)
      } else if (key === 'k') {
        event.preventDefault()
        move(-1)
      } else if (key === 'g' && !event.repeat) {
        event.preventDefault()
        void keep()
      } else if (key === 'r' && !event.repeat) {
        event.preventDefault()
        void reject()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, jumpPending, move, keep, reject])
}
