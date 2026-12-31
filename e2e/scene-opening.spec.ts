/**
 * Première réplique d'une scène vide, sur le **vrai serveur** et son client LLM factice : job créé, texte
 * posé en `START` ; interruption, reprise après un rechargement ; rejet pendant une panne ; refus quand
 * le quota ne couvre pas son vrai prompt.
 */
import { test, expect, type Locator, type Page } from '@playwright/test'

import { gotoSceneGraphAndWaitForDocument, seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const OPENING_JOBS = '/api/v1/unity-dialogues/graph/opening/jobs'

test.describe('Première réplique', () => {
  test.skip(process.env.E2E_DUMMY_LLM !== '1', 'Vrai serveur au client factice seulement : npm run test:e2e:scene')
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let id = ''

  test.beforeEach(async ({ request }, testInfo) => {
    id = `${uniqueE2EDocumentId('e2e-opening', testInfo)}-${Date.now().toString(36)}`
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.2.0',
      title: id,
      scene: {
        npcs: [{ name: "Grish T'vok", entryId: null }],
        pc: { name: 'Uresaïr', entryId: null },
        place: { name: 'Caravane-atelier', entryId: null },
        brief: 'Deux mains pour une fissure.',
        linkedEntries: [],
      },
      nodes: [],
    })
  })
  test.afterEach(async ({ request }) => {
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  })

  const slotOf = (page: Page) => page.getByRole('region', { name: 'Première réplique à écrire' })
  const start = (page: Page) => page.locator('.react-flow__node[data-id="START"]')

  /** Lance l'ouverture et rend le corps de sa demande. */
  async function generate(page: Page): Promise<Record<string, unknown>> {
    const field = slotOf(page).getByTestId('write-slot-instructions')
    await field.fill('Il attend devant la forge.')
    const sent = page.waitForRequest((req) => req.method() === 'POST' && req.url().endsWith(OPENING_JOBS))
    await field.press('Control+Enter')
    return (await sent).postDataJSON() as Record<string, unknown>
  }
  /** Le texte arrive par morceaux : l'emplacement écrit, sa réplique n'est pas encore posée. */
  const expectWriting = async (slot: Locator) => {
    await expect(slot).toHaveAttribute('data-slot-status', 'streaming', { timeout: E2E_MS.ui })
    await expect(slot.getByTestId('write-slot-draft')).toContainText(/\S/, { timeout: E2E_MS.ui })
  }

  test('interrompue : le texte reçu reste, « Garder ce qui est écrit » le pose en START', async ({ page }) => {
    await gotoSceneGraphAndWaitForDocument(page, id)
    await generate(page)
    const slot = slotOf(page)
    await expectWriting(slot)
    await slot.getByTestId('write-slot-interrupt').click()
    await expect(slot).toHaveAttribute('data-slot-status', 'interrupted', { timeout: E2E_MS.ui })
    await expect(start(page)).toHaveCount(0)
    await slot.getByTestId('write-slot-keep').click()
    await expect(start(page)).toBeVisible({ timeout: E2E_MS.graphField })
  })

  test('page rechargée pendant l’écriture : le même job reprend et pose START', async ({ page }) => {
    const created: string[] = []
    page.on('request', (req) => {
      if (req.method() === 'POST' && req.url().endsWith(OPENING_JOBS)) created.push(req.url())
    })
    await gotoSceneGraphAndWaitForDocument(page, id)
    await generate(page)
    await expectWriting(slotOf(page))
    const reopened = page.waitForRequest((req) => /\/generate-node\/jobs\/[^/]+\/stream/.test(req.url()))
    await page.reload()
    await reopened
    await expect(start(page)).toBeVisible({ timeout: E2E_MS.documentLoad })
    await expect(slotOf(page)).toHaveCount(0)
    expect(created).toHaveLength(1)
  })

  test('rejetée pendant une panne du serveur : la scène vidée s’enregistre à la relance', async ({ page, request }) => {
    const documentUrl = `${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`
    const savedNodes = async () => {
      const { document } = (await (await request.get(documentUrl)).json()) as { document: { nodes: unknown[] } }
      return document.nodes.length
    }
    await gotoSceneGraphAndWaitForDocument(page, id)
    await generate(page)
    await expect(start(page)).toBeVisible({ timeout: E2E_MS.graphField })
    await expect.poll(savedNodes, { timeout: E2E_MS.savePut }).toBe(1)

    let refused = 0
    await page.route(`**/api/v1/documents/${encodeURIComponent(id)}`, (route) => {
      if (route.request().method() !== 'PUT' || refused > 0) return route.fallback()
      refused += 1
      return route.fulfill({ status: 500, json: { detail: 'panne' } })
    })
    await start(page).hover({ force: true })
    await start(page).getByRole('button', { name: /Rejeter/ }).click()
    await expect(slotOf(page)).toBeVisible({ timeout: E2E_MS.ui })
    await expect.poll(savedNodes, { timeout: E2E_MS.savePut }).toBe(0)
    expect(refused).toBe(1)

    await page.reload()
    await expect(slotOf(page)).toBeVisible({ timeout: E2E_MS.documentLoad })
    await expect(start(page)).toHaveCount(0)
  })

  test('coût annoncé au-delà du budget restant : l’alerte s’affiche avant tout appel', async ({ page, request }) => {
    const budgetUrl = `${API_BASE}/api/v1/costs/budget`
    const { quota, own_quota, amount } = (await (await request.get(budgetUrl)).json()) as {
      quota: number
      own_quota: boolean
      amount: number
    }
    try {
      // Ajouté à la dépense du mois : au-dessous, l'écran dirait « Budget mensuel atteint ».
      await request.put(budgetUrl, { data: { quota: amount + 0.0001 } })
      await gotoSceneGraphAndWaitForDocument(page, id)
      const slot = slotOf(page)
      await expect(slot.getByTestId('write-slot-estimate')).toContainText(/TOKENS · ≈ .*€/, { timeout: E2E_MS.ui })
      await expect(slot.getByTestId('write-slot-blocked')).toContainText('Le coût estimé dépasse le budget restant')
      await expect(slot.getByTestId('write-slot-generate')).toBeDisabled()
    } finally {
      await request.put(budgetUrl, { data: { quota: own_quota ? quota : null } })
    }
  })

  test('écrite par le job d’ouverture, refusée sans job quand le quota ne la couvre pas', async ({ page, request }) => {
    const budgetUrl = `${API_BASE}/api/v1/costs/budget`
    const { quota, own_quota, amount } = (await (await request.get(budgetUrl)).json()) as {
      quota: number
      own_quota: boolean
      amount: number
    }
    try {
      await gotoSceneGraphAndWaitForDocument(page, id)
      const body = await generate(page)

      await expect(start(page)).toBeVisible({ timeout: E2E_MS.graphField })
      await expect(slotOf(page)).toHaveCount(0)

      await request.put(budgetUrl, { data: { quota: amount + 0.0001 } })
      const refused = await request.post(`${API_BASE}${OPENING_JOBS}`, { data: body })
      expect(refused.status()).toBe(429)
      const { error } = (await refused.json()) as { error: { code: string; details: { estimated_cost: number } } }
      expect(error.code).toBe('QUOTA_EXCEEDED')
      expect(error.details.estimated_cost).toBeGreaterThan(0.0001)
    } finally {
      await request.put(budgetUrl, { data: { quota: own_quota ? quota : null } })
    }
  })
})
