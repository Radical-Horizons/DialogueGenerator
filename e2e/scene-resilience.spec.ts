/**
 * Pannes : une coupure pendant une frappe ne perd rien et ne fait pas passer l'auteur en lecture
 * seule ; une vue qui casse laisse la scène ouverte ; une nouvelle version s'annonce sans recharger.
 * Aucun appel LLM.
 */
import { test, expect, type Page } from '@playwright/test'
import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
/** Preuve UI : dossier où poser des captures (absent : aucune capture). */
const CAPTURES_DIR = process.env.RESILIENCE_CAPTURES_DIR

const capture = async (page: Page, name: string) => {
  if (CAPTURES_DIR) await page.screenshot({ path: `${CAPTURES_DIR}/${name}.png` })
}

test.describe('Pannes', () => {
  let id = ''
  test.beforeEach(async ({ page, request }, testInfo) => {
    id = uniqueE2EDocumentId('e2e-scene-resilience', testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.2.0',
      title: `Panne ${id}`,
      nodes: [{ id: 'START', title: 'Ouverture', speaker: 'Forgeron', line: 'Bienvenue à la forge.', choices: [] }],
    })
    await page.setViewportSize({ width: 1280, height: 800 })
  })
  test.afterEach(async ({ request }) => {
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  })

  const opening = (page: Page) => page.getByRole('article', { name: 'Réplique Ouverture de Forgeron' })
  const openScript = async (page: Page) => {
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=script`)
    await expect(opening(page)).toBeVisible({ timeout: E2E_MS.graphLoad })
  }

  test('session expirée et serveur en panne pendant une frappe : le texte reste, puis s’enregistre', async ({ page, request }) => {
    await openScript(page)
    let refreshes = 0
    await page.route('**/api/v1/auth/refresh', (route) => {
      refreshes += 1
      return route.fulfill({ status: 503, body: 'Service Unavailable' })
    })
    await page.route(`**/api/v1/documents/${id}*`, (route) =>
      route.request().method() === 'PUT' ? route.fulfill({ status: 401, json: {} }) : route.fallback(),
    )

    await opening(page).getByText('Bienvenue à la forge.').click()
    await page.keyboard.press('End')
    await page.keyboard.type(' Entre donc.')
    await expect.poll(() => refreshes, { timeout: E2E_MS.documentLoad }).toBeGreaterThan(0)
    await page.keyboard.type(' Chauffe-toi.')
    await expect(opening(page)).toContainText('Entre donc. Chauffe-toi.')
    expect(await page.evaluate(() => localStorage.getItem('access_token'))).toBeTruthy()

    await page.unrouteAll()
    const saved = async () => {
      const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
      return ((await res.json()) as { document: { nodes: Array<{ line: string }> } }).document.nodes[0].line
    }
    await expect.poll(saved, { timeout: E2E_MS.graphLoad }).toBe('Bienvenue à la forge. Entre donc. Chauffe-toi.')
  })

  test('le Script casse : message, scène toujours ouverte, Graphe utilisable', async ({ page }) => {
    await page.route(/\/components\/scene\/.*ScriptView\.tsx/, (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: "export function ScriptView() { throw new Error('panne simulée') }",
      }),
    )
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=script`)
    const alert = page.getByRole('alert').filter({ hasText: "Le Script s'est arrêté" })
    await expect(alert).toBeVisible({ timeout: E2E_MS.graphLoad })
    await expect(alert).not.toContainText('panne simulée')
    await capture(page, 'script-arrete')
    await page.keyboard.press('Alt+2')
    await expect(page.locator('.react-flow__node[data-id="START"]')).toBeVisible({ timeout: E2E_MS.graphLoad })
  })

  test('nouvelle version : annoncée, jamais rechargée d’elle-même', async ({ page }) => {
    // Le serveur de développement n'a pas de service worker : l'onglet croit être servi par un ancien.
    await page.addInitScript(() => {
      const worker = Object.assign(new EventTarget(), { controller: {}, getRegistration: async () => undefined })
      Object.defineProperty(navigator, 'serviceWorker', { value: worker, configurable: true })
    })
    await openScript(page)
    await page.evaluate(() => {
      ;(window as unknown as { sameTab: boolean }).sameTab = true
      navigator.serviceWorker.dispatchEvent(new Event('controllerchange'))
    })
    const reload = page.getByRole('button', { name: 'Recharger', exact: true })
    await expect(page.getByText('Nouvelle version disponible.')).toBeVisible()
    await capture(page, 'nouvelle-version')
    expect(await page.evaluate(() => (window as unknown as { sameTab?: boolean }).sameTab)).toBe(true)
    await reload.click()
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { sameTab?: boolean }).sameTab).catch(() => true), {
        timeout: E2E_MS.graphLoad,
      })
      .toBeUndefined()
    await expect(opening(page)).toBeVisible({ timeout: E2E_MS.graphLoad })
  })
})
