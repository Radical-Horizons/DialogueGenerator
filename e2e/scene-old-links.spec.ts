/**
 * Anciens favoris : `/`, ses sections Éditer et Graphe, `/unity-dialogues` et `/graph-editor/{id}`
 * mènent à la scène, sans entrée d'historique. Aucun appel LLM.
 */
import { test, expect } from '@playwright/test'

import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const PREFIX = 'e2e-old-links'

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

test.describe('Anciens favoris', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)
  test.use({ viewport: { width: 1440, height: 900 } })

  test.afterEach(async ({ request }, testInfo) => {
    await request.delete(`${API_BASE}/api/v1/documents/${uniqueE2EDocumentId(PREFIX, testInfo)}`)
  })

  test('sections de `/`, liste et ancien éditeur de graphe mènent à la scène', async ({ page, request }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId(PREFIX, testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, FIXTURE_DOC)
    const dialogue = encodeURIComponent(`${fixtureId}.json`)
    const start = page.locator('.react-flow__node[data-id="START"]')

    // Sans scène chargée ni dialogue nommé : l'Accueil des scènes.
    for (const link of ['/', '/?section=graph', '/unity-dialogues']) {
      await page.goto(link)
      await expect(page).toHaveURL(/\/scene(\?vue=graphe)?$/, { timeout: E2E_MS.ui })
      await expect(page.getByTestId('scene-home')).toBeVisible({ timeout: E2E_MS.ui })
    }

    // Réglage retiré : sa clé s'efface au démarrage et ne change plus rien.
    await page.evaluate(() => window.localStorage.setItem('ui.legacyInspector', '1'))

    await page.goto(`/?section=edition&dialogue=${dialogue}`)
    await expect(page).toHaveURL(new RegExp(`/scene\\?scene=${fixtureId}&vue=script$`), { timeout: E2E_MS.ui })
    await expect(page.locator('[data-block="START"]')).toBeVisible({ timeout: E2E_MS.graphLoad })
    expect(await page.evaluate(() => window.localStorage.getItem('ui.legacyInspector'))).toBeNull()

    for (const link of [`/?section=graph&dialogue=${dialogue}`, `/graph-editor/${fixtureId}`]) {
      await page.goto(link)
      await expect(page).toHaveURL(new RegExp(`/scene\\?scene=${fixtureId}&vue=graphe$`), { timeout: E2E_MS.ui })
      await expect(start).toBeVisible({ timeout: E2E_MS.graphLoad })
    }
  })
})
