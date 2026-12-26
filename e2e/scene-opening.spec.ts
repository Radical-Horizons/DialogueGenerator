/**
 * Première réplique d'une scène vide, sur le **vrai serveur** et son client LLM factice : job créé, texte
 * posé en `START`, puis la même demande refusée quand le quota ne couvre pas son vrai prompt.
 */
import { test, expect } from '@playwright/test'

import { gotoSceneGraphAndWaitForDocument, seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const OPENING_JOBS = '/api/v1/dialogues/generate/jobs'

test.describe('Première réplique', () => {
  test.skip(process.env.E2E_DUMMY_LLM !== '1', 'Vrai serveur au client factice seulement : npm run test:e2e:scene')
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  test('écrite par le job d’ouverture, refusée sans job quand le quota ne la couvre pas', async ({
    page,
    request,
  }, testInfo) => {
    const id = `${uniqueE2EDocumentId('e2e-opening', testInfo)}-${Date.now().toString(36)}`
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
    const budgetUrl = `${API_BASE}/api/v1/costs/budget`
    const { quota } = (await (await request.get(budgetUrl)).json()) as { quota: number }
    try {
      await gotoSceneGraphAndWaitForDocument(page, id)
      const slot = page.getByRole('region', { name: 'Première réplique à écrire' })
      await slot.getByTestId('write-slot-instructions').fill('Il attend devant la forge.')
      const sent = page.waitForRequest((req) => req.method() === 'POST' && req.url().endsWith(OPENING_JOBS))
      await slot.getByTestId('write-slot-instructions').press('Control+Enter')
      const body = (await sent).postDataJSON() as Record<string, unknown>

      await expect(page.locator('.react-flow__node[data-id="START"]')).toBeVisible({ timeout: E2E_MS.graphField })
      await expect(slot).toHaveCount(0)

      await request.put(budgetUrl, { data: { quota: 0.0001 } })
      const refused = await request.post(`${API_BASE}${OPENING_JOBS}`, { data: body })
      expect(refused.status()).toBe(429)
      const { error } = (await refused.json()) as { error: { code: string; details: { estimated_cost: number } } }
      expect(error.code).toBe('QUOTA_EXCEEDED')
      expect(error.details.estimated_cost).toBeGreaterThan(0.0001)
    } finally {
      await request.put(budgetUrl, { data: { quota } })
      await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`).catch(() => {})
    }
  })
})
