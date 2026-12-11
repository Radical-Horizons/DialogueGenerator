/**
 * Tests E2E pour les opérations CRUD des dialogues Unity (P0).
 *
 * Story 20.26 lot C : la liste des dialogues vit dans l'Accueil des scènes (`/scene`). Un
 * document unique est seedé par l'API, retrouvé par la recherche de l'Accueil, ouvert dans sa
 * scène, puis supprimé par le menu de la scène (clic droit sur la ligne).
 */
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test'

import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const FIXTURE_PREFIX = 'e2e-unity-crud'
const NODE = 'node-c3d4e5f6789012345678901abcdef123'
const LINE = 'Ligne témoin du CRUD e2e.'

function fixtureDoc(fixtureId: string) {
  return {
    schemaVersion: '1.1.0',
    title: `CRUD ${fixtureId}`,
    nodes: [{ id: NODE, stableId: NODE, displayName: 'Témoin', speaker: 'E2E', line: LINE }],
  }
}

async function deleteFixture(request: APIRequestContext, fixtureId: string): Promise<void> {
  const res = await request.delete(`${API_BASE}/api/v1/documents/${fixtureId}`)
  if (!res.ok() && res.status() !== 404) {
    throw new Error(`Cleanup DELETE failed ${res.status()}: ${await res.text().catch(() => '')}`)
  }
}

/** Accueil des scènes → liste filtrée sur l'id unique du document seedé. */
async function findOnSceneHome(page: Page, fixtureId: string): Promise<{ home: Locator; item: Locator }> {
  await page.goto('/scene')
  const home = page.getByTestId('scene-home')
  const search = home.getByTestId('scene-home-search')
  await expect(search).toBeVisible({ timeout: E2E_MS.dashboardList })
  await search.fill(fixtureId)
  return { home, item: home.getByTestId('scene-home-item') }
}

test.describe('Unity Dialogues CRUD Operations [P0]', { tag: '@smoke' }, () => {
  test.afterEach(async ({ request }, testInfo) => {
    await deleteFixture(request, uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo))
  })

  test('[P0] should list Unity dialogues', async ({ page, request }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, fixtureDoc(fixtureId))

    const { item } = await findOnSceneHome(page, fixtureId)

    await expect(item).toHaveCount(1, { timeout: E2E_MS.dashboardList })
    await expect(item).toContainText(`CRUD ${fixtureId}`)
  })

  test('[P0] should read a Unity dialogue', async ({ page, request }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, fixtureDoc(fixtureId))

    const { item } = await findOnSceneHome(page, fixtureId)
    await expect(item).toHaveCount(1, { timeout: E2E_MS.dashboardList })
    await item.click()

    await expect(page).toHaveURL(new RegExp(`scene=${fixtureId}&vue=graphe`))
    await expect(page.getByText(LINE, { exact: false }).first()).toBeVisible({ timeout: E2E_MS.graphPanel })
  })

  test('[P0] should delete a Unity dialogue', async ({ page, request }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, fixtureDoc(fixtureId))

    const { item } = await findOnSceneHome(page, fixtureId)
    await expect(item).toHaveCount(1, { timeout: E2E_MS.dashboardList })

    await item.click({ button: 'right' })
    const deleteEntry = page.getByTestId('dialogue-list-context-delete')
    await expect(deleteEntry).toBeVisible({ timeout: E2E_MS.control })
    page.once('dialog', (dialog) => void dialog.accept())
    await deleteEntry.click()

    await expect(item).toHaveCount(0, { timeout: E2E_MS.dashboardList })
    const gone = await request.get(`${API_BASE}/api/v1/documents/${fixtureId}`)
    expect(gone.status()).toBe(404)
  })
})
