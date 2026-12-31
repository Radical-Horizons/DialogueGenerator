/**
 * Garde-fou des flèches de dépliage : taille lisible, et une seule flèche de menu (`MenuChevron`).
 *
 * Chaque appelant avait improvisé sa valeur entre 7,5 et 11 px — et les glyphes
 * *small* `▴ ▾ ▸` ne posent que ~3 px d'encre à cette taille, d'où des flèches
 * illisibles (« Réglages du modèle », « Outils du contexte », sections de prompt).
 * Ces tests échouent si un composant réintroduit une taille en dur.
 */
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { MenuChevron } from './MenuChevron'
import { StyledSelect } from './StyledSelect'
import { redesignDisclosureArrow } from '../../theme/redesignTokens'

/** Le seul glyphe descendant du conteneur, quelle que soit la profondeur. */
function arrowSpan(root: HTMLElement): HTMLElement {
  const found = [...root.querySelectorAll('span')].find((s) =>
    s.childElementCount === 0 && ['▴', '▾', '▸', '▲', '▼', '▶'].includes(s.textContent?.trim() ?? '')
  )
  expect(found, 'aucune flèche trouvée dans le conteneur').toBeTruthy()
  return found as HTMLElement
}

describe('Flèches de dépliage — taille lisible (token partagé)', () => {
  it('les deux tailles du token restent au-dessus du seuil illisible', () => {
    expect(parseFloat(redesignDisclosureArrow.solid)).toBeGreaterThanOrEqual(14)
    // Les glyphes *small* ▴▾▸ ont besoin d'être plus gros que les pleins à encre égale.
    expect(parseFloat(redesignDisclosureArrow.small)).toBeGreaterThan(
      parseFloat(redesignDisclosureArrow.solid)
    )
  })

  it('StyledSelect montre la flèche des menus : même taille, même couleur, hors du nom lu', () => {
    const { container } = render(
      <StyledSelect aria-label="tri">
        <option value="a">A</option>
      </StyledSelect>
    )

    const arrow = arrowSpan(container)
    const menu = arrowSpan(render(<button>Tri <MenuChevron /></button>).container)
    expect(arrow.style.fontSize).toBe(redesignDisclosureArrow.small)
    expect(arrow.outerHTML).toBe(menu.outerHTML)
    expect(menu.closest('button')).toHaveAccessibleName('Tri')
  })

  it('StyledSelect réserve une gouttière plus large que la flèche', () => {
    const { container } = render(
      <StyledSelect aria-label="tri">
        <option value="a">A</option>
      </StyledSelect>
    )

    const select = container.querySelector('select') as HTMLSelectElement
    // Sans gouttière suffisante, la flèche se poserait sur le texte de l'option
    // (déjà vu sur le tri « RÉCENTS »).
    const gutterRem = parseFloat(select.style.paddingRight)
    expect(gutterRem * 14).toBeGreaterThan(parseFloat(redesignDisclosureArrow.small))
  })
})
