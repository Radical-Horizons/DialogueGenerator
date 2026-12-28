import type { ReactNode } from 'react'
import { useNarrowInlineSize } from '../../../../hooks/useNarrowInlineSize'
import type { SceneHomeView } from '../../../../store/sceneHomeStore'

/** Vue Couvertures : trois cartes par rangée, deux sous cette largeur, une au téléphone. */
const TWO_COLUMNS_BELOW = 1100

/** Liste des scènes : une grille de cartes en Couvertures, des lignes sinon. */
export function SceneGrid({
  view,
  compact,
  label = 'Toutes les scènes',
  children,
}: {
  view: SceneHomeView
  compact: boolean
  label?: string
  children: ReactNode
}) {
  const { ref, isNarrow } = useNarrowInlineSize(TWO_COLUMNS_BELOW)
  return (
    <div ref={ref}>
      <ol
        aria-label={label}
        data-view={view}
        style={
          view === 'couvertures'
            ? {
                listStyle: 'none',
                margin: 0,
                padding: '20px 0',
                display: 'grid',
                gridTemplateColumns: `repeat(${compact ? 1 : isNarrow ? 2 : 3}, minmax(0, 1fr))`,
                gap: 18,
                alignItems: 'start',
              }
            : { listStyle: 'none', margin: 0, padding: 0 }
        }
      >
        {children}
      </ol>
    </div>
  )
}
