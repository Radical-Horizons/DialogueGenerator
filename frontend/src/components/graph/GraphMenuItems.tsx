import { graphToolbarChrome } from '../../theme/responsiveChrome'

/** Une entrée d'« Actions ▾ » ou de « Qualités ▾ ». */
export interface GraphMenuItem {
  id: string
  label: string
  /** Utilisable maintenant ; sinon grisée. */
  enabled: boolean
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
        <button
          key={item.id}
          data-testid={item.testId}
          type="button"
          role="menuitem"
          onClick={() => {
            closeMenu()
            item.run()
          }}
          disabled={!item.enabled}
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
      ))}
    </>
  )
}
