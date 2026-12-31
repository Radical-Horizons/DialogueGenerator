/**
 * « Actions ▾ » de la scène ouvre Vérifier les chemins, Systèmes de jeu et Règles de contexte. Aucun
 * appel LLM.
 */
import { test, expect } from '@playwright/test'

import { gotoSceneGraphAndWaitForDocument, seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const PREFIX = 'e2e-scene-actions'

const FIXTURE_DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      title: 'Ouverture',
      speaker: 'Grish',
      line: 'Je répare toute la caravane. *Il essuie ses mains.*',
      choices: [{ choiceId: 'e2e_a', text: 'Et la lame ?', targetNode: 'END' }],
    },
  ],
}

test.describe('Menu Actions de la scène', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)
  test.use({ viewport: { width: 1440, height: 900 } })

  test.afterEach(async ({ request }, testInfo) => {
    await request.delete(`${API_BASE}/api/v1/documents/${uniqueE2EDocumentId(PREFIX, testInfo)}`)
  })

  test('Vérifier les chemins, Systèmes de jeu et Règles de contexte s’ouvrent et se ferment', async ({
    page,
    request,
  }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId(PREFIX, testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, FIXTURE_DOC)
    await gotoSceneGraphAndWaitForDocument(page, fixtureId)
    await expect(page.locator('.react-flow__node[data-id="START"]')).toBeVisible({ timeout: E2E_MS.graphLoad })
    const actions = page.getByTestId('btn-actions-dropdown')

    await actions.click()
    await page.getByRole('menuitem', { name: 'Vérifier les chemins' }).click()
    const flow = page.getByTestId('flow-simulation-panel')
    await expect(flow.getByTestId('flow-simulation-run')).toBeVisible({ timeout: E2E_MS.ui })
    // Fenêtre flottante posée sous la barre de vue : on la ferme avant de rouvrir le menu.
    await flow.getByTestId('flow-simulation-close').click()
    await expect(flow).toHaveCount(0)

    await actions.click()
    await page.getByRole('menuitem', { name: 'Systèmes de jeu' }).click()
    const systems = page.getByTestId('game-systems-integration-panel')
    await expect(systems).toBeVisible({ timeout: E2E_MS.ui })
    await systems.getByTestId('game-systems-integration-close').click()
    await expect(systems).toHaveCount(0)

    await actions.click()
    await page.getByRole('menuitem', { name: 'Règles de contexte' }).click()
    const rules = page.getByTestId('context-rules-modal')
    await expect(rules).toBeVisible({ timeout: E2E_MS.ui })
    await expect(rules).toContainText('RÈGLES DE CONTEXTE')
    await page.keyboard.press('Escape')
    await expect(rules).toHaveCount(0)
  })
})
