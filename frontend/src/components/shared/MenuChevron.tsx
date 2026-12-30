import { redesignDisclosureArrow, redesignText } from '../../theme/redesignTokens'

/** Flèche d'un bouton qui ouvre un menu, une liste ou un volet : même taille et même couleur partout. */
export function MenuChevron({ up = false }: { up?: boolean }) {
  return (
    <span
      aria-hidden="true"
      style={{
        flex: 'none',
        fontSize: redesignDisclosureArrow.small,
        lineHeight: 1,
        color: redesignText.label,
        userSelect: 'none',
      }}
    >
      {up ? '▴' : '▾'}
    </span>
  )
}
