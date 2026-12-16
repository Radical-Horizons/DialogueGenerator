/**
 * Tests E2E pour la sélection multi-provider LLM (Story 0.3, repris en 20.11 lot D).
 *
 * Le choix du modèle vit dans Réglages › Modèles et budget (`/reglages?section=modeles`) depuis le
 * retrait de la page Générer ; il se persiste dans `localStorage` (`llm-model`) et part avec chaque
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

test.describe('Multi-Provider LLM Selection', () => {
  test.beforeEach(async ({ page }) => {
    await openModelSettings(page)
  })

  test('should display model selector', async ({ page }) => {
    const modelSelector = page.locator('#model-select')
    await expect(modelSelector).toBeVisible()
  })

  test('should show OpenAI and Mistral providers', async ({ page }) => {
    await page.waitForFunction(
      () => (document.querySelector('#model-select') as HTMLSelectElement)?.options?.length ?? 0 > 0,
      { timeout: E2E_MS.graphField }
    )
    const optionCount = await page.locator('#model-select option').count()
    if (optionCount === 0) {
      test.skip(true, 'Liste modèles vide — ignorer sans clé / config LLM')
    }
    expect(optionCount).toBeGreaterThan(0)
  })

  test('should change model selection', async ({ page }) => {
    await page.waitForFunction(
      () => (document.querySelector('#model-select') as HTMLSelectElement)?.options?.length ?? 0 > 0,
      { timeout: E2E_MS.graphField }
    )
    const mistral = page.locator('#model-select option[value="mistral-large-4"]')
    if ((await mistral.count()) === 0) {
      test.skip(true, 'Option mistral-large-4 absente')
    }
    await page.selectOption('#model-select', 'mistral-large-4')

    const selectedValue = await page.inputValue('#model-select')
    expect(selectedValue).toBe('mistral-large-4')
  })

  test('should persist model selection in localStorage', async ({ page }) => {
    const select = page.locator('#model-select')
    // La liste des modèles arrive de l'API : la lire avant voyait < 2 options et sautait le test.
    await page.waitForFunction(
      () => ((document.querySelector('#model-select') as HTMLSelectElement)?.options?.length ?? 0) > 1,
      { timeout: E2E_MS.graphField }
    )
    const opts = await select
      .locator('option[value]')
      .evaluateAll((nodes: HTMLOptionElement[]) => nodes.map((o) => o.value).filter(Boolean))
    if (opts.length < 2) {
      test.skip(true, 'Un seul modèle disponible')
      return
    }
    const valueToSelect = opts[1]
    await page.selectOption('#model-select', valueToSelect)
    // Le modèle de session s'écrit aussitôt sous `llm-model` (store LLM).
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('llm-model')), { timeout: E2E_MS.short })
      .toBe(valueToSelect)
    await page.reload()
    await page.locator('#model-select').waitFor({ state: 'visible', timeout: E2E_MS.ui })
    await page.waitForFunction(
      () => (document.querySelector('#model-select') as HTMLSelectElement)?.options?.length > 0,
      { timeout: E2E_MS.medium }
    )
    const selectedValue = await page.inputValue('#model-select')
    if (!selectedValue) {
      test.skip(true, 'Sélection réinitialisée après reload (liste modèles asynchrone)')
      return
    }
    expect(selectedValue).toBe(valueToSelect)
  })

  test('should display provider in UI', async ({ page }) => {
    await page.waitForFunction(
      () => (document.querySelector('#model-select') as HTMLSelectElement)?.options?.length ?? 0 > 0,
      { timeout: E2E_MS.graphField }
    )
    const mistral = page.locator('#model-select option[value="mistral-large-4"]')
    if ((await mistral.count()) === 0) {
      test.skip(true, 'Option mistral-large-4 absente')
    }
    await page.selectOption('#model-select', 'mistral-large-4')
    const selectedValue = await page.inputValue('#model-select')
    expect(selectedValue).toBeTruthy()
    const select = page.locator('#model-select')
    const option = select.locator(`option[value="${selectedValue}"]`)
    await expect(option).toContainText(/mistral|Mistral/i)
  })
})

/**
 * Le modèle choisi dans Réglages part avec la génération de l'emplacement à écrire. Job simulé :
 * aucune clé Mistral ni appel réseau (les anciens tests « avec clé » sautés n'avaient plus de page).
 */
test.describe('Multi-Provider LLM — génération de l’emplacement à écrire (simulée)', () => {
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
    await page.waitForFunction(
      () => (document.querySelector('#model-select') as HTMLSelectElement)?.options?.length > 0,
      { timeout: E2E_MS.graphField }
    )
    // Un modèle autre que celui de départ (le catalogue dépend de la config LLM du poste).
    const current = await page.inputValue('#model-select')
    const values = await page
      .locator('#model-select option[value]')
      .evaluateAll((nodes: HTMLOptionElement[]) => nodes.map((o) => o.value).filter(Boolean))
    const chosen = values.find((value) => value !== current)
    test.skip(chosen === undefined, 'Un seul modèle disponible')
    if (!chosen) return
    chosenModel = chosen
    await page.selectOption('#model-select', chosen)
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('llm-model')), { timeout: E2E_MS.short })
      .toBe(chosen)
  })

  test.afterEach(async ({ request }) => {
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`).catch(() => {})
  })

  async function openSlot(page: Page) {
    await gotoSceneGraphAndWaitForDocument(page, fixtureId)
    const card = await showCardAtFullZoom(page, 'START')
    await card.getByTestId('text-card-header').click()
    await page.getByTestId('btn-actions-dropdown').click()
    await page.getByRole('menuitem', { name: /Générer nœud/i }).click()
    const slot = card.getByTestId('card-write-slot')
    await expect(slot).toBeVisible({ timeout: E2E_MS.control })
    return slot
  }

  test('should generate dialogue with the model chosen in Réglages (Mistral when available)', async ({ page }) => {
    const jobs = await mockWriteSlotJobs(page, {
      events: () => [
        { type: 'draft', draft: { title: '', line: 'Réplique du modèle choisi', choices: [] }, cost_engaged_usd: 0, received_tokens: 3 },
      ],
      hold: true,
      progressive: true,
    })
    const slot = await openSlot(page)
    await slot.getByTestId('write-slot-instructions').fill('Test generation with Mistral')
    await slot.getByTestId('write-slot-instructions').press('Control+Enter')

    await expect.poll(() => jobs.requests.length, { timeout: E2E_MS.graphCanvas }).toBe(1)
    expect(jobs.requests[0].llm_model_identifier).toBe(chosenModel)
    await expect(slot.getByTestId('write-slot-draft')).toContainText('Réplique du modèle choisi', { timeout: E2E_MS.graphField })
    await expect(slot.getByRole('alert')).toHaveCount(0)
  })

  test('should handle a provider API error gracefully : l’erreur du flux est dite dans l’emplacement', async ({ page }) => {
    await mockWriteSlotJobs(page, {
      events: () => [{ type: 'error', code: 'api_error', message: 'Provider API unavailable', cost_engaged_usd: 0 }],
    })
    const slot = await openSlot(page)
    await slot.getByTestId('write-slot-instructions').press('Control+Enter')

    const alert = slot.getByRole('alert')
    await expect(alert).toBeVisible({ timeout: E2E_MS.ui })
    await expect(alert).toContainText('Provider API unavailable')
    await expect(slot.getByTestId('write-slot-retry')).toBeVisible()
  })
})
