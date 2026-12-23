/**
 * Story 20.25 lot B : depuis le classeur d'une scène, l'écran « Fiches du GDD » montre les
 * catégories, la fiche liée par la scène et, sous « UTILISÉE DANS », le lien qui rouvre la scène.
 * Aucune synchronisation Notion (« Synchroniser » n'est pas cliqué).
 */
import { test, expect } from '@playwright/test'
import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'

interface FichesList {
  total: number
  categories: { key: string; count: number; fiches: { id: string; name: string }[] }[]
}

test.describe('Fiches du GDD (story 20.25)', () => {
  test.afterEach(async ({ request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-gdd-fiches', testInfo)
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  })

  test('classeur → Fiches du GDD : compte, fiche liée, UTILISÉE DANS rouvre la scène @smoke', async ({
    page,
    request,
  }, testInfo) => {
    const listResponse = await request.get(`${API_BASE}/api/v1/gdd-fiches`)
    expect(listResponse.ok()).toBeTruthy()
    const list = (await listResponse.json()) as FichesList
    const persos = list.categories.find((c) => c.key === 'personnages')
    test.skip(!persos || persos.fiches.length === 0, 'Aucune fiche personnage sur disque')
    const npc = persos!.fiches[0]!

    const id = uniqueE2EDocumentId('e2e-gdd-fiches', testInfo)
    const title = `Fiches e2e ${id}`
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.2.0',
      title,
      scene: {
        npcs: [{ name: npc.name, entryId: npc.id }],
        pc: null,
        place: null,
        brief: '',
        linkedEntries: [],
      },
      nodes: [
        { id: 'START', speaker: npc.name, line: 'Première réplique.', nextNode: 'node-2' },
        { id: 'node-2', speaker: npc.name, line: 'Deuxième réplique.', nextNode: 'END' },
      ],
    })
    await page.setViewportSize({ width: 1440, height: 900 })

    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=graphe`)
    const binderLink = page.getByTestId('scene-binder').getByRole('link', { name: 'Fiches du GDD' })
    await expect(binderLink).toBeVisible({ timeout: E2E_MS.graphLoad })
    await binderLink.click()

    await expect(page).toHaveURL(/\/fiches/)
    await expect(page.getByTestId('fiches-total')).toHaveText(`FICHES DU GDD — ${list.total}`, {
      timeout: E2E_MS.ui,
    })
    await expect(page.getByTestId('fiches-category').first()).toContainText(`Personnages${persos!.count}`)
    await expect(page.getByTestId('fiches-group-scenes')).toBeVisible()

    await page.getByTestId('fiches-filter').fill(npc.name)
    await page.getByTestId('fiches-group-scenes').getByTestId('fiches-item').filter({ hasText: npc.name }).first().click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(npc.name)

    const use = page.getByTestId('fiche-use-link').filter({ hasText: title })
    await expect(use).toBeVisible({ timeout: E2E_MS.ui })
    await expect(use).toContainText('PNJ · 2 RÉPLIQUES')

    await use.click()
    await expect(page).toHaveURL(new RegExp(`/scene\\?scene=${encodeURIComponent(id)}`))
    await expect(page.getByTestId('scene-breadcrumb-title')).toHaveText(title, { timeout: E2E_MS.graphLoad })
  })
})
