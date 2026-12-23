/**
 * Retrait du panneau de droite (story 20.15) : par défaut, les sections Éditer et Graphe de `/`
 * mènent à la scène et aucun inspecteur ne se montre ; le réglage « Ancien éditeur » de
 * Réglages › Apparence les rend, sur ce poste seulement (`ui.legacyInspector`). « Actions ▾ » de
 * la scène ouvre Simulation flow, Systèmes de jeu et Règles de contexte. Aucun appel LLM.
 */
import { test, expect, type Page } from '@playwright/test'

import { gotoSceneGraphAndWaitForDocument, seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const STORAGE_KEY = 'ui.legacyInspector'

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

async function storedSetting(page: Page): Promise<string | null> {
  return page.evaluate((key) => window.localStorage.getItem(key), STORAGE_KEY)
}

/** Réglages › Apparence, « Ancien éditeur » : un clic, rien d'autre (pas de bouton d'enregistrement). */
async function pickLegacyEditor(page: Page, choice: 'Masqué' | 'Affiché'): Promise<void> {
  await page.goto('/reglages?section=apparence')
  const row = page.getByRole('radiogroup', { name: 'Ancien éditeur' })
  await expect(row).toBeVisible({ timeout: E2E_MS.ui })
  await row.getByRole('radio', { name: choice }).click()
  await expect(row.getByRole('radio', { name: choice })).toHaveAttribute('aria-checked', 'true')
}

test.describe('Réglage « Ancien éditeur » (story 20.15)', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let fixtureId = ''

  test.beforeEach(async ({ page, request }, testInfo) => {
    fixtureId = uniqueE2EDocumentId('e2e-legacy-editor', testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, FIXTURE_DOC)
    await page.setViewportSize({ width: 1440, height: 900 })
  })

  test.afterEach(async ({ request }) => {
    const res = await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`)
    if (!res.ok() && res.status() !== 404) {
      throw new Error(`Cleanup DELETE failed ${res.status()}: ${await res.text().catch(() => '')}`)
    }
  })

  test('par défaut masqué : sections redirigées vers la scène ; affiché depuis Apparence, inspecteur et sections reviennent ; masqué, ils repartent', async ({
    page,
  }) => {
    const dialogue = encodeURIComponent(`${fixtureId}.json`)

    // R9-1 : l'onglet Éditer d'un dialogue ouvre son Script, sans entrée d'historique.
    await page.goto(`/?section=edition&dialogue=${dialogue}`)
    await expect(page).toHaveURL(new RegExp(`/scene\\?scene=${fixtureId}&vue=script$`), { timeout: E2E_MS.ui })
    await expect(page.getByTestId('header-section-nav')).toHaveCount(0)
    expect(await storedSetting(page)).toBeNull()

    // La section Graphe mène à la vue Graphe de la scène, sans inspecteur ni lien ÉDITER.
    await page.goto(`/?section=graph&dialogue=${dialogue}`)
    await expect(page).toHaveURL(new RegExp(`/scene\\?scene=${fixtureId}&vue=graphe$`), { timeout: E2E_MS.ui })
    await expect(page.locator('.react-flow__node[data-id="START"]')).toBeVisible({ timeout: E2E_MS.graphLoad })
    await expect(page.getByTestId('graph-inspector')).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'ÉDITER' })).toHaveCount(0)

    // R9-2 : sans dialogue nommé, l'Accueil des scènes.
    await page.goto('/?section=graph')
    await expect(page).toHaveURL(/\/scene(\?vue=graphe)?$/, { timeout: E2E_MS.ui })

    // R9-3 : « Affiché » s'écrit sur ce poste ; la section Graphe reste et garde son inspecteur.
    await pickLegacyEditor(page, 'Affiché')
    expect(await storedSetting(page)).toBe('1')
    await page.goto(`/?section=graph&dialogue=${dialogue}`)
    await expect(page.getByTestId('header-section-nav')).toBeVisible({ timeout: E2E_MS.ui })
    await expect(page).toHaveURL(/section=graph/)
    await expect(page.getByTestId('graph-editor').locator('.react-flow__node[data-id="START"]')).toBeVisible({
      timeout: E2E_MS.graphLoad,
    })
    await expect(page.getByTestId('graph-inspector')).toBeVisible()

    // Dans la scène aussi.
    await gotoSceneGraphAndWaitForDocument(page, fixtureId)
    await expect(page.getByTestId('graph-inspector')).toBeVisible({ timeout: E2E_MS.graphLoad })

    // R9-4 : « Masqué » retire la clé ; les sections redirigent de nouveau.
    await pickLegacyEditor(page, 'Masqué')
    expect(await storedSetting(page)).toBeNull()
    await page.goto(`/?section=edition&dialogue=${dialogue}`)
    await expect(page).toHaveURL(new RegExp(`/scene\\?scene=${fixtureId}&vue=script$`), { timeout: E2E_MS.ui })
    await expect(page.getByTestId('graph-inspector')).toHaveCount(0)
  })

  test('« Actions ▾ » de la scène ouvre Simulation flow, Systèmes de jeu et Règles de contexte', async ({ page }) => {
    await gotoSceneGraphAndWaitForDocument(page, fixtureId)
    await expect(page.locator('.react-flow__node[data-id="START"]')).toBeVisible({ timeout: E2E_MS.graphLoad })
    await expect(page.getByTestId('graph-inspector')).toHaveCount(0)
    const actions = page.getByTestId('btn-actions-dropdown')

    await actions.click()
    await page.getByRole('menuitem', { name: 'Simulation flow' }).click()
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
