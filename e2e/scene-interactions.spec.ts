/**
 * États des contrôles tenus par le CSS (`src/interactions.css`) : le survol ne reste pas collé, le
 * clavier garde son repère, et le champ de recherche des fiches dit qu'il a le focus.
 */
import { test, expect, type Locator } from '@playwright/test'
import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const TRANSPARENT = 'rgba(0, 0, 0, 0)'

const style = (locator: Locator, property: 'backgroundColor' | 'borderColor' | 'outlineStyle') =>
  locator.evaluate((element, name) => getComputedStyle(element)[name], property)

test.describe('Survol et focus en CSS', () => {
  test.afterEach(async ({ request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-interactions', testInfo)
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  })

  test('menu d’une carte : la ligne survolée se teinte puis se vide, TAB y pose l’anneau', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-interactions', testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.2.0',
      title: `Interactions e2e ${id}`,
      nodes: [{ id: 'START', speaker: 'Forgeron', line: 'Bienvenue à la forge.', nextNode: 'END' }],
    })
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=graphe`)
    const header = page.locator('.react-flow__node[data-id="START"]').getByTestId('text-card-header')
    await expect(header).toBeVisible({ timeout: E2E_MS.graphLoad })
    await header.click({ button: 'right' })

    const items = page.getByRole('menu', { name: 'Actions sur le nœud' }).getByRole('menuitem')
    const [edit, generate] = [items.nth(0), items.nth(1)]
    await edit.hover()
    await expect.poll(() => style(edit, 'backgroundColor')).not.toBe(TRANSPARENT)
    await generate.hover()
    await expect.poll(() => style(edit, 'backgroundColor')).toBe(TRANSPARENT)
    await expect.poll(() => style(generate, 'backgroundColor')).not.toBe(TRANSPARENT)

    await edit.focus()
    await page.keyboard.press('Tab')
    await expect(generate).toBeFocused()
    expect(await style(generate, 'outlineStyle')).toBe('solid')
  })

  test('recherche des fiches : le cadre passe à l’accent au focus', async ({ page }) => {
    await page.goto('/fiches')
    const filter = page.getByTestId('fiches-filter')
    await expect(filter).toBeVisible({ timeout: E2E_MS.graphLoad })
    await filter.blur()
    const atRest = await style(filter, 'borderColor')
    await filter.focus()
    await expect.poll(() => style(filter, 'borderColor')).not.toBe(atRest)
  })
})
