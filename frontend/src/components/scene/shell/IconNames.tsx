/**
 * Nom des boutons sans texte de la scène (story 11.3) : une seule bulle pour tous, au survol et au focus
 * du clavier, y compris dans les menus, tiroirs et fenêtres rendus dans `body`. Le nom est
 * l'`aria-label` du bouton, qui n'a donc pas de `title`. Rien au doigt.
 */
import { useEffect, useState } from 'react'
import { useEscapeLayer } from '../../../hooks/useEscapeLayer'
import { iconButtonAt } from '../../../utils/iconButtonName'
import { lastInteractionWasKeyboard } from '../../../utils/inputModality'
import { FloatingNote } from '../../shared/FloatingNote'

type NamedButton = NonNullable<ReturnType<typeof iconButtonAt>>

export function IconNames() {
  const [named, setNamed] = useState<NamedButton | null>(null)

  useEffect(() => {
    const show = (next: NamedButton | null) =>
      setNamed((current) => (current?.button === next?.button && current?.name === next?.name ? current : next))
    const hide = () => show(null)
    const onPointerOver = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') show(event.buttons === 0 ? iconButtonAt(event.target) : null)
    }
    const onFocusIn = (event: FocusEvent) => show(lastInteractionWasKeyboard() ? iconButtonAt(event.target) : null)
    document.addEventListener('pointerover', onPointerOver, true)
    document.addEventListener('focusin', onFocusIn, true)
    // Bouton activé, défilé ou zoomé : il a pu changer de nom, bouger ou disparaître.
    const gone = ['pointerdown', 'click', 'focusout', 'scroll', 'wheel'] as const
    for (const type of gone) document.addEventListener(type, hide, { capture: true, passive: true })
    document.documentElement.addEventListener('pointerleave', hide)
    return () => {
      document.removeEventListener('pointerover', onPointerOver, true)
      document.removeEventListener('focusin', onFocusIn, true)
      for (const type of gone) document.removeEventListener(type, hide, true)
      document.documentElement.removeEventListener('pointerleave', hide)
    }
  }, [])

  // La touche va aussi à ce qui a le focus : un nom n'est pas une étape à fermer.
  useEscapeLayer(named !== null, () => {
    setNamed(null)
    return false
  })

  return named ? (
    <FloatingNote anchor={named.button} compact testId="icon-name">
      {named.name}
    </FloatingNote>
  ) : null
}
