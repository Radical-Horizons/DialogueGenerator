/**
 * Story 20.25 lot C : la palette CTRL+K d'une scène trouve une réplique (nœud sélectionné),
 * liste les seules commandes avec `>`, et ouvre une fiche du GDD sur l'écran Fiches.
 * Aucun appel LLM.
 */
import { test, expect, type Page } from '@playwright/test'
import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'

interface FichesList {
  categories: { key: string; fiches: { id: string; name: string }[] }[]
}

interface SearchResponse {
  results: { id: string; category: string; name: string }[]
}

async function selectedNodeId(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const api = (window as unknown as {
      __graphStoreE2E?: { getState: () => { selectedNodeId: string | null } }
    }).__graphStoreE2E
    return api ? api.getState().selectedNodeId : null
  })
}

test.describe('Palette CTRL+K (story 20.25)', () => {
  test.afterEach(async ({ request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-scene-palette', testInfo)
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  })

  test('réplique trouvée → nœud sélectionné ; « > » ; fiche → écran Fiches @smoke', async ({
    page,
    request,
  }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-scene-palette', testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.2.0',
      title: `Palette e2e ${id}`,
      nodes: [
        { id: 'START', speaker: 'Forgeron', line: 'Bienvenue à la forge.', nextNode: 'node-2' },
        { id: 'node-2', speaker: 'Forgeron', line: 'Cette Zéphyrite chante encore sous le marteau.', nextNode: 'END' },
      ],
    })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=graphe`)
    const search = page.getByTestId('scene-header-search')
    await expect(search).toHaveText(/Rechercher, aller à, demander…\s*CTRL\+K/, { timeout: E2E_MS.graphLoad })
    await expect(page.getByTestId('scene-context-count')).toBeVisible({ timeout: E2E_MS.graphLoad })

    // Réplique : sans accents ni casse, ↵ sélectionne et centre le nœud.
    await page.keyboard.press('Control+K')
    const palette = page.getByRole('dialog', { name: 'Chercher, aller à, demander' })
    await expect(palette).toBeVisible()
    const input = palette.getByTestId('scene-palette-input')
    await expect(input).toBeFocused()
    await input.fill('zephyrite')
    const lines = palette.getByRole('group', { name: 'RÉPLIQUES DE CETTE SCÈNE' })
    await expect(lines.getByRole('option')).toHaveCount(1)
    await expect(lines.locator('mark')).toHaveText('Zéphyrite')
    await lines.getByRole('option').click()
    await expect(palette).toBeHidden()
    await expect.poll(() => selectedNodeId(page)).toBe('node-2')

    // « > » : seules les commandes, filtrées.
    await page.keyboard.press('Control+K')
    await input.fill('>vue')
    await expect(palette.getByRole('group')).toHaveCount(1)
    const commands = palette.getByRole('group', { name: 'COMMANDES' })
    await expect(commands.getByRole('option')).toHaveText([/Vue Script\s*ALT\+1/, /Vue Graphe\s*ALT\+2/, /Vue Jouer\s*ALT\+3/])
    await page.keyboard.press('Escape')
    await expect(palette).toBeHidden()

    // Fiche du GDD : la première trouvée par la recherche s'ouvre sur l'écran Fiches.
    const listResponse = await request.get(`${API_BASE}/api/v1/gdd-fiches`)
    expect(listResponse.ok()).toBeTruthy()
    const list = (await listResponse.json()) as FichesList
    const term = list.categories.find((c) => c.fiches.length > 0)?.fiches[0]?.name
    test.skip(!term, 'Aucune fiche du GDD sur disque')
    const searchResponse = await request.get(`${API_BASE}/api/v1/gdd-fiches/search`, {
      params: { q: term!, limit: 3 },
    })
    expect(searchResponse.ok()).toBeTruthy()
    const fiche = ((await searchResponse.json()) as SearchResponse).results[0]!

    await page.keyboard.press('Control+K')
    await input.fill(term!)
    const fiches = palette.getByRole('group', { name: 'FICHES DU GDD' })
    await expect(fiches.getByRole('option').first()).toContainText(fiche.name, { timeout: E2E_MS.ui })
    await fiches.getByRole('option').first().click()
    await expect(page).toHaveURL(new RegExp(`/fiches\\?cat=${fiche.category}&fiche=${fiche.id}`))
    await expect(page.getByTestId('fiches-breadcrumb-name')).toHaveText(fiche.name, { timeout: E2E_MS.ui })
  })

  test('pages hors scène : la même palette sur Usage et Administration', async ({ page }) => {
    for (const url of ['/usage', '/admin']) {
      await page.goto(url)
      await expect(page.getByRole('button', { name: 'Rechercher une action, un personnage, un lieu' })).toBeVisible({
        timeout: E2E_MS.graphLoad,
      })
      await page.keyboard.press('Control+K')
      const palette = page.getByRole('dialog', { name: 'Chercher, aller à, demander' })
      await expect(palette.getByTestId('scene-palette-input')).toBeFocused()
      await expect(palette.getByRole('group', { name: 'COMMANDES' }).getByRole('option').first()).toHaveText(/Toutes les scènes/)
      await page.keyboard.press('Enter')
      await expect(page).toHaveURL(/\/scene(\?vue=graphe)?$/)
    }
  })
})
