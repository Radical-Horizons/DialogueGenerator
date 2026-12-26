/**
 * Saisie jamais acquittée par le serveur, retrouvée au rechargement : la proposition se voit dans
 * la vue où la scène se rouvre. `npm run test:e2e:scene -- e2e/scene-recovery.spec.ts`.
 */
import { test, expect, type APIRequestContext } from '@playwright/test'

import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
/** Preuve UI : dossier où poser des captures (absent : aucune capture). */
const CAPTURES_DIR = process.env.RECOVERY_CAPTURES_DIR

const TYPED = 'Cent pièces, et pas une de moins.'

test.describe('Reprise après une coupure', () => {
  test.skip(process.env.E2E_DUMMY_LLM !== '1', 'Vrai serveur au client factice seulement : scripts/e2e-dummy-llm.cjs')
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let id = ''
  test.beforeEach(async ({ request }, testInfo) => {
    id = `${uniqueE2EDocumentId('e2e-recovery', testInfo)}-${Date.now().toString(36)}`
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.1.0',
      nodes: [{ id: 'START', title: 'Ouverture', speaker: 'Grish', line: 'Cent pièces.', choices: [] }],
    })
  })
  test.afterEach(async ({ request }) => {
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  })

  const url = () => `${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`
  const savedLine = async (request: APIRequestContext) =>
    ((await (await request.get(url())).json()) as { document: { nodes: Array<{ line?: string }> } }).document.nodes[0].line

  for (const view of ['script', 'graphe', 'jouer'] as const) {
    test(`rouverte en vue ${view}, la scène propose la saisie retrouvée et la reprend`, async ({ page: lost, context, request }) => {
      await lost.goto(`/scene?scene=${encodeURIComponent(id)}&vue=script`)
      const line = lost.getByText('Cent pièces.', { exact: true }).locator('visible=true').first()
      await expect(line).toBeVisible({ timeout: E2E_MS.ui })
      await context.setOffline(true)
      await line.click()
      await lost.keyboard.press('ControlOrMeta+A')
      await lost.keyboard.type(TYPED)
      await expect(lost.getByText(/HORS LIGNE/i).locator('visible=true').first()).toBeVisible({ timeout: E2E_MS.ui })

      // La fermeture tente un dernier envoi : le réseau reste coupé jusque-là.
      await lost.close()
      await context.setOffline(false)
      expect(await savedLine(request)).toBe('Cent pièces.')
      const page = await context.newPage()
      await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=${view}`)

      const banner = page.getByRole('region', { name: 'Modifications retrouvées' })
      await expect(banner).toBeVisible({ timeout: E2E_MS.ui })
      if (CAPTURES_DIR) await page.screenshot({ path: `${CAPTURES_DIR}/${view}.png` })
      await banner.getByRole('button', { name: 'Reprendre' }).click()
      await expect(banner).toBeHidden()
      await expect.poll(() => savedLine(request), { timeout: E2E_MS.ui }).toBe(TYPED)
    })
  }

  test('exportée depuis le Script, la scène montre son fichier à télécharger', async ({ page }) => {
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=script`)
    await expect(page.getByText('Cent pièces.', { exact: true }).locator('visible=true').first()).toBeVisible({ timeout: E2E_MS.ui })
    await page.getByRole('button', { name: 'Actions' }).click()
    await page.getByTestId('btn-export-unity').click()
    await expect(page.getByTestId('export-download-button')).toBeVisible({ timeout: E2E_MS.ui })
    if (CAPTURES_DIR) await page.screenshot({ path: `${CAPTURES_DIR}/export-script.png` })
  })
})
