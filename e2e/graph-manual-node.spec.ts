/**
 * Tests E2E pour création manuelle de nœuds sans LLM (Story 1.6 - FR6).
 *
 * Depuis la story 20.9 lot C, la scène n'a plus d'inspecteur : « Nouveau nœud » d'Actions ▾ crée
 * une carte, la sélectionne et pose le curseur dans sa réplique (story 18.9), qui s'écrit là.
 */
import { test, expect } from '@playwright/test'
import {
  gotoSceneGraphAndWaitForDocument,
  sceneCardOf,
  seedDocumentWithRetry,
  uniqueE2EDocumentId,
} from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const FIXTURE_PREFIX = 'e2e-manual-node'
const FIXTURE_DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    { id: 'START', speaker: 'E2E', line: 'Start', nextNode: 'node-fin', choices: [] },
    { id: 'node-fin', speaker: 'E2E', line: 'End', nextNode: null, choices: [] },
  ],
}

test.describe('Graph Manual Node (Story 1.6)', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)
  test.use({ viewport: { width: 1600, height: 950 } })

  test.afterEach(async ({ request }, testInfo) => {
    const fid = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    const res = await request.delete(`${API_BASE}/api/v1/documents/${fid}`)
    if (!res.ok() && res.status() !== 404) {
      const text = await res.text().catch(() => '')
      throw new Error(`Cleanup DELETE failed ${res.status()}: ${text}`)
    }
  })

  test('AC#1–#2 : « Nouveau nœud » en scène → curseur dans la réplique de la carte créée, aucun inspecteur', async ({
    page,
    request,
  }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, FIXTURE_DOC)
    await gotoSceneGraphAndWaitForDocument(page, fixtureId)
    await expect(sceneCardOf(page, 'START')).toBeVisible({ timeout: E2E_MS.graphCanvas })
    await expect(page.getByTestId('graph-inspector')).toHaveCount(0)

    // Le bouton est dans le menu Actions (pas sur la barre directement) ; désactivé tant que le graphe n’est pas éditable.
    await expect(page.getByTestId('btn-actions-dropdown')).toBeEnabled({ timeout: E2E_MS.graphCanvas })
    await page.getByTestId('btn-actions-dropdown').click()
    const newNodeBtn = page.getByTestId('btn-new-manual-node')
    await expect(newNodeBtn).toBeVisible({ timeout: E2E_MS.medium })
    await newNodeBtn.click()

    const selectedNewCard = () =>
      page.evaluate((fixtureIds) => {
        const api = (window as unknown as {
          __graphStoreE2E?: { getState: () => { selectedNodeId: string | null } }
        }).__graphStoreE2E
        const id = api?.getState().selectedNodeId ?? null
        return id && !fixtureIds.includes(id) ? id : null
      }, ['START', 'node-fin'])
    await expect.poll(selectedNewCard, { message: 'la carte créée est sélectionnée' }).not.toBeNull()
    const createdId = await selectedNewCard()

    const card = sceneCardOf(page, createdId as string)
    const line = card.getByRole('textbox')
    await expect(line).toBeFocused({ timeout: E2E_MS.graphField })
    await expect(card.getByTestId('text-card-writing')).toHaveText('EN ÉCRITURE')
    await expect(page.getByTestId('graph-inspector')).toHaveCount(0)

    await page.keyboard.type('Une voix dans le noir.')
    await page.keyboard.press('Escape')
    await expect(card.getByTestId('dialogue-line-read')).toHaveText('Une voix dans le noir.')
    await expect
      .poll(
        async () => {
          const res = await request.get(`${API_BASE}/api/v1/documents/${fixtureId}`)
          const body = (await res.json()) as { document?: { nodes?: Array<{ id: string; line?: string }> } }
          return body.document?.nodes?.find((n) => n.id === createdId)?.line
        },
        { timeout: E2E_MS.savePut },
      )
      .toBe('Une voix dans le noir.')
  })
})
