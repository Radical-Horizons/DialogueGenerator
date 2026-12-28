import { graphToolbarChrome } from '../../theme/responsiveChrome'
import { InactiveAction } from '../shared/InactiveAction'

/** Une entrée d'« Actions ▾ » ou de « Qualités ▾ ». */
export interface GraphMenuItem {
  id: string
  label: string
  /** Pourquoi elle ne sert pas maintenant ; `null` : utilisable. Une entrée ne se grise pas sans le dire. */
  disabledReason: string | null
  testId?: string
  title?: string
  ariaLabel?: string
  run: () => void
}

/** Entrées d'un menu de la barre du graphe : choisir ferme le menu, puis agit. */
export function GraphMenuItems({ items, closeMenu }: { items: readonly GraphMenuItem[]; closeMenu: () => void }) {
  return (
    <>
      {items.map((item) => (
        <InactiveAction key={item.id} reason={item.disabledReason}>
          <button
            data-testid={item.testId}
            type="button"
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              closeMenu()
              item.run()
            }}
            className="dg-menu-item"
            style={{
              padding: graphToolbarChrome.dropdownItemPadding,
              fontSize: `${graphToolbarChrome.dropdownItemFontSizeRem}rem`,
            }}
            title={item.title}
            aria-label={item.ariaLabel}
          >
            {item.label}
          </button>
        </InactiveAction>
      ))}
    </>
  )
}
