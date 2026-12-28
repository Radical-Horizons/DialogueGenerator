/**
 * Audit axe d'un écran (story 14.4) : aucun problème grave ou critique, hors exceptions
 * ci-dessous, et un seul titre principal. Une exception ne vaut que dans l'élément qu'elle nomme.
 */
import AxeBuilder from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'

const EXCEPTIONS = [
  {
    rule: 'color-contrast',
    within: '[data-testid="settings-appearance"] [role="radio"] > [aria-hidden="true"], [data-testid="settings-appearance"] [aria-label="Aperçu"]',
    reason: 'les vignettes et l’aperçu montrent les couleurs d’un autre thème que celui de la page',
  },
]

/** « règle : élément », une ligne par défaut grave ou critique hors exceptions. */
export async function seriousFindings(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).analyze()
  const found = violations
    .filter(({ impact }) => impact === 'serious' || impact === 'critical')
    .flatMap(({ id, nodes }) => nodes.map((node) => ({ rule: id, target: String(node.target[0]), html: node.html, why: node.any[0]?.message ?? '' })))
  return page.evaluate(
    ([findings, exceptions]) =>
      findings
        .filter(({ rule, target }) => {
          const element = document.querySelector(target)
          return !exceptions.some((one) => one.rule === rule && element?.closest(one.within))
        })
        .map(({ rule, target, html, why }) => `${rule} : ${target} ${html.replace(/ style="[^"]*"/g, '').slice(0, 220)} (${why})`),
    [found, EXCEPTIONS.map(({ rule, within }) => ({ rule, within }))] as const,
  )
}

export async function auditScreen(page: Page, screen: string, { titles = 1 }: { titles?: number } = {}): Promise<void> {
  expect.soft(await seriousFindings(page), screen).toEqual([])
  const headings = await page.locator('h1').evaluateAll((all) =>
    all.filter((one) => one.getClientRects().length > 0).map((one) => one.textContent),
  )
  expect.soft(headings, `${screen} : titre principal`).toHaveLength(titles)
}
