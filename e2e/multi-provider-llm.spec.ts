/**
 * Tests E2E pour la sélection multi-provider LLM (Story 0.3, repris en 20.11 lot D).
 *
 * Le choix du modèle vit dans Réglages › Modèles et budget (`/reglages?section=modeles`) ;
 * il se persiste dans `localStorage` (`llm-model`) et part avec chaque
 * génération de l'emplacement à écrire (`llm_model_identifier`).
 */
import { test, expect, type Page } from '@playwright/test'

import { gotoSceneGraphAndWaitForDocument, seedDocumentWithRetry, showCardAtFullZoom, uniqueE2EDocumentId } from './helpers'
import { mockWriteSlotJobs } from './helpers/writeSlotJob'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'

/** Sélecteur de modèle de Réglages › Modèles (`#model-select`, libellé masqué visuellement). */
async function openModelSettings(page: Page): Promise<void> {
  await page.goto('/reglages?section=modeles')
  await page.locator('#model-select').waitFor({ state: 'visible', timeout: E2E_MS.ui })
}

/** Un modèle du catalogue autre que celui de départ, une fois la liste reçue de l'API. */
async function chooseAnotherModel(page: Page): Promise<string> {
  const select = page.locator('#model-select')
  await expect.poll(() => select.locator('option[value]').count(), { timeout: E2E_MS.graphField }).toBeGreaterThan(1)
  const current = await select.inputValue()
  const values = await select
    .locator('option[value]')
    .evaluateAll((nodes: HTMLOptionElement[]) => nodes.map((o) => o.value).filter(Boolean))
  const chosen = values.find((value) => value !== current)!
  await select.selectOption(chosen)
  // Le modèle de session s'écrit aussitôt sous `llm-model` (store LLM).
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('llm-model')), { timeout: E2E_MS.short })
    .toBe(chosen)
  return chosen
}

test('Réglages › Modèles : le modèle choisi reste choisi après un rechargement', async ({ page }) => {
  await openModelSettings(page)
  const chosen = await chooseAnotherModel(page)

  await page.reload()

  await expect(page.locator('#model-select')).toHaveValue(chosen, { timeout: E2E_MS.ui })
})

/**
 * Le modèle choisi dans Réglages part avec la génération de l'emplacement à écrire. Job simulé :
 * aucune clé Mistral ni appel réseau (les anciens tests « avec clé » sautés n'avaient plus de page).
 */
test.describe('Modèle choisi — génération de l’emplacement à écrire (simulée)', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  const FIXTURE_DOC = {
    schemaVersion: '1.1.0',
    nodes: [
      {
        id: 'START',
        speaker: 'E2E',
        line: 'Racine avec une réponse libre.',
        choices: [{ choiceId: 'e2e_free', text: 'Réponse libre' }],
      },
    ],
  }
  let fixtureId = ''
  let chosenModel = ''

  test.beforeEach(async ({ page, request }, testInfo) => {
    fixtureId = uniqueE2EDocumentId('e2e-multi-provider', testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, FIXTURE_DOC)
    await openModelSettings(page)
    chosenModel = await chooseAnotherModel(page)
  })

  test.afterEach(async ({ request }) => {
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`).catch(() => {})
  })

  async function openSlot(page: Page) {
    await gotoSceneGraphAndWaitForDocument(page, fixtureId)
    const card = await showCardAtFullZoom(page, 'START')
    await card.getByTestId('text-card-header').click()
    await page.getByTestId('btn-actions-dropdown').click()
    await page.getByRole('menuitem', { name: /Générer une réplique/i }).click()
    const slot = card.getByTestId('card-write-slot')
    await expect(slot).toBeVisible({ timeout: E2E_MS.control })
    return slot
  }

  test('le modèle choisi dans Réglages part avec la génération', async ({ page }) => {
    const jobs = await mockWriteSlotJobs(page, {
      events: () => [
        { type: 'draft', draft: { title: '', line: 'Réplique du modèle choisi', choices: [] }, cost_engaged_usd: 0, received_tokens: 3 },
      ],
      hold: true,
      progressive: true,
    })
    const slot = await openSlot(page)
    await slot.getByTestId('write-slot-instructions').fill('Plus sec.')
    await slot.getByTestId('write-slot-instructions').press('Control+Enter')

    await expect.poll(() => jobs.requests.length, { timeout: E2E_MS.graphCanvas }).toBe(1)
    expect(jobs.requests[0].llm_model_identifier).toBe(chosenModel)
    await expect(slot.getByTestId('write-slot-draft')).toContainText('Réplique du modèle choisi', { timeout: E2E_MS.graphField })
    await expect(slot.getByTestId('write-slot-error')).toHaveCount(0)
  })

  test('l’erreur du fournisseur est dite dans l’emplacement', async ({ page }) => {
    await mockWriteSlotJobs(page, {
      events: () => [{ type: 'error', code: 'api_error', message: 'Provider API unavailable', cost_engaged_usd: 0 }],
    })
    const slot = await openSlot(page)
    await slot.getByTestId('write-slot-instructions').press('Control+Enter')

    const alert = slot.getByTestId('write-slot-error')
    await expect(alert).toBeVisible({ timeout: E2E_MS.ui })
    await expect(alert).toContainText('Provider API unavailable')
    await expect(page.getByTestId('announcer-urgent')).toContainText('Échec de la génération : Provider API unavailable')
    await expect(slot.getByTestId('write-slot-retry')).toBeVisible()
  })
})
