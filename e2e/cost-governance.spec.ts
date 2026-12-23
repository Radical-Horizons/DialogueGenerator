/**
 * Tests E2E pour le cost governance (Story 0.7, repris en 20.11 lot D).
 *
 * Scénarios testés :
 * - AC#1 (UI) : budget entre 90 et 100 % — l'emplacement reste ouvert, le job part et le toast
 *   « Budget atteint à N % » le dit (repris de la page Générer, retirée en 20.11 lot D)
 * - AC#2 (UI) : budget à 100 % — « budget atteint » dans l'emplacement, « Générer » grisé, aucun appel
 * - AC#2 (API) : 429 `QUOTA_EXCEEDED` du serveur au POST du job — la raison est dite dans l'emplacement
 * - AC#3 : Dashboard affiche budget et graphique
 * - AC#1 : Configuration budget fonctionne (API)
 *
 * Les tests UI simulent `GET /costs/budget` ; ceux qui écrivent le quota réel du compte admin local
 * (API) le rétablissent à l'identique dans leur `finally`.
 */
import { test, expect, type Page } from '@playwright/test'

import {
  gotoSceneGraphAndWaitForDocument,
  openApp,
  seedDocumentWithRetry,
  showCardAtFullZoom,
  uniqueE2EDocumentId,
} from './helpers'
import { mockWriteSlotJobs } from './helpers/writeSlotJob'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'

/** Tests API purs : pas de beforeEach UI (évite de saturer le timeout et de disposer le request context). */
test.describe('Cost Governance — API', () => {
  test('AC#1: Configuration budget fonctionne', async ({ request }) => {
    // Le budget e2e est celui du compte admin local : le quota d'origine est rétabli.
    const baseline = (await (await request.get(`${API_BASE}/api/v1/costs/budget`)).json()) as {
      quota: number
    }
    try {
      const response = await request.put(`${API_BASE}/api/v1/costs/budget`, {
        data: { quota: 150.0 },
      })
      if (!response.ok()) {
        const text = await response.text().catch(() => '')
        throw new Error(`PUT budget failed: ${response.status()} ${text}`)
      }
      const data = await response.json()
      expect(Number(data.quota)).toBeGreaterThanOrEqual(149)
      expect(Number(data.quota)).toBeLessThanOrEqual(151)
      expect(Number(data.amount)).toBeGreaterThanOrEqual(0)
      expect(Number(data.percentage)).toBeGreaterThanOrEqual(0)
      expect(Number(data.remaining)).toBeGreaterThanOrEqual(0)

      const getResponse = await request.get(`${API_BASE}/api/v1/costs/budget`)
      expect(getResponse.status()).toBe(200)
      const budgetData = await getResponse.json()
      expect(Number(budgetData.quota)).toBeGreaterThanOrEqual(149)
      expect(Number(budgetData.quota)).toBeLessThanOrEqual(151)
    } finally {
      await request.put(`${API_BASE}/api/v1/costs/budget`, { data: { quota: baseline.quota } })
    }
  })
})

test.describe('Cost Governance — UI (Story 0.7)', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.cost)
  test.describe.configure({ mode: 'serial' })

  const login = async (page: Page) => {
    // Les sections de `/` mènent à la scène sans l'ancien éditeur (story 20.15) : on y va droit.
    await page.goto('/scene')
    const loginHeading = page.getByRole('heading', { name: /connexion/i })
    const isLoginPage = await loginHeading.isVisible({ timeout: E2E_MS.graphField }).catch(() => false)
    if (isLoginPage) {
      await page.getByLabel(/nom d'utilisateur/i).fill('admin')
      await page.getByLabel(/mot de passe/i).fill('admin123')
      await page.getByRole('button', { name: /se connecter/i }).click()
      await expect(page).toHaveURL(/\/scene(\?|$)/, { timeout: E2E_MS.ui })
    }
  }

  test.beforeEach(async ({ page }) => {
    await login(page)
    await openApp(page)
  })

  test('AC#3: Dashboard affiche budget et graphique', async ({ page }) => {
    // L'ancien bouton « Usage » de la barre a disparu avec la refonte : le test se sautait.
    // Le tableau de bord reste servi par la route `/usage`.
    await page.goto('/usage')
    await expect(page.getByRole('heading', { name: /Suivi d'utilisation/i })).toBeVisible({
      timeout: E2E_MS.short,
    })

    await expect(page.getByRole('heading', { name: /Budget LLM/i })).toBeVisible()
    await expect(page.getByText(/Quota mensuel/i).first()).toBeVisible()
    await expect(page.getByText(/Montant dépensé/i).first()).toBeVisible()
    await expect(page.getByText(/Montant restant/i).first()).toBeVisible()
    await expect(page.getByText(/Pourcentage utilisé/i).first()).toBeVisible()
    // Le graphique n'existe que si le mois compte au moins un jour de dépense : sur un poste neuf
    // (usage vide), seul le budget se lit.
    const usage = (await (await page.request.get(`${API_BASE}/api/v1/costs/usage`)).json()) as {
      daily_costs?: unknown[]
    }
    if ((usage.daily_costs?.length ?? 0) > 0) {
      await expect(page.getByRole('heading', { name: /Évolution des coûts/i })).toBeVisible({
        timeout: E2E_MS.short,
      })
    }
  })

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

  /**
   * Budget lu par le front (`GET /costs/budget`) : simulé, le quota réel du compte admin local
   * n'est pas touché (et le test ne dépend pas d'une dépense déjà enregistrée).
   */
  async function mockBudget(page: Page, percentage: number): Promise<void> {
    const quota = 10
    const amount = (quota * percentage) / 100
    await page.route('**/api/v1/costs/budget', async (route) => {
      if (route.request().method() !== 'GET') return route.fallback()
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ quota, amount, remaining: Math.max(quota - amount, 0), percentage }),
      })
    })
  }

  /** Scène du dialogue semé, vue Graphe, emplacement de START ouvert sur sa réponse libre. */
  async function openSlotOnStart(page: Page, fixtureId: string) {
    await gotoSceneGraphAndWaitForDocument(page, fixtureId)
    const card = await showCardAtFullZoom(page, 'START')
    await card.getByTestId('text-card-header').click()
    await page.getByTestId('btn-actions-dropdown').click()
    await page.getByRole('menuitem', { name: /Générer nœud/i }).click()
    const slot = card.getByTestId('card-write-slot')
    await expect(slot).toBeVisible({ timeout: E2E_MS.control })
    return slot
  }

  test('AC#1 (UI): à 92 %, le job part et « Budget atteint à 92 % » le dit', async ({
    page,
    request,
  }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId('e2e-cost-warn', testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, FIXTURE_DOC)
    const jobs = await mockWriteSlotJobs(page, { events: () => [] })
    try {
      await mockBudget(page, 92)
      const slot = await openSlotOnStart(page, fixtureId)
      await expect(slot.getByTestId('write-slot-generate')).toBeEnabled({ timeout: E2E_MS.graphField })
      await expect(slot.getByTestId('budget-reached')).toHaveCount(0)

      await slot.getByTestId('write-slot-instructions').press('Control+Enter')
      await expect(page.getByText(/Budget atteint à 92/)).toBeVisible({ timeout: E2E_MS.graphField })
      expect(jobs.requests).toHaveLength(1)
    } finally {
      await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`).catch(() => {})
    }
  })

  test('AC#2 (UI): budget à 100 % — « budget atteint » dans l’emplacement, « Générer » grisé, aucun appel', async ({
    page,
    request,
  }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId('e2e-cost-reached', testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, FIXTURE_DOC)
    const jobs = await mockWriteSlotJobs(page, { events: () => [] })
    try {
      await mockBudget(page, 100)
      const slot = await openSlotOnStart(page, fixtureId)
      await expect(slot.getByTestId('budget-reached')).toBeVisible({ timeout: E2E_MS.graphField })
      await expect(slot.getByTestId('budget-reached')).toContainText('BUDGET MENSUEL ATTEINT')
      await expect(slot.getByTestId('write-slot-generate')).toBeDisabled()
      // « taper » reste possible : seule la génération est bloquée, l'écriture à la main continue.
      await expect(slot.getByTestId('write-slot-type')).toBeVisible()

      await slot.getByTestId('write-slot-instructions').press('Control+Enter')
      await page.waitForTimeout(E2E_MS.viewSettle)
      expect(jobs.requests).toHaveLength(0)
    } finally {
      await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`).catch(() => {})
    }
  })

  test('AC#2 (API): 429 QUOTA_EXCEEDED au POST du job — la raison est dite dans l’emplacement', async ({
    page,
    request,
  }, testInfo) => {
    const reason = 'Quota mensuel dépassé (simulé E2E).'
    const fixtureId = uniqueE2EDocumentId('e2e-cost-429', testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, FIXTURE_DOC)
    // Budget lu sous le plafond, mais le serveur refuse le job : c'est le POST qui tranche.
    const jobs = await mockWriteSlotJobs(page, {
      events: () => [],
      reject: { status: 429, body: { error: { code: 'QUOTA_EXCEEDED', message: reason } } },
    })
    try {
      const slot = await openSlotOnStart(page, fixtureId)
      await slot.getByTestId('write-slot-instructions').fill('Budget governance E2E')
      await slot.getByTestId('write-slot-instructions').press('Control+Enter')
      await expect(slot.getByTestId('write-slot-blocked')).toContainText(reason, { timeout: E2E_MS.graphField })
      expect(jobs.requests).toHaveLength(1)
      await expect(slot).toHaveAttribute('data-slot-status', 'rest')
    } finally {
      await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`).catch(() => {})
    }
  })

  test('AC#2 (API): le serveur refuse la génération à 100 % (429 QUOTA_EXCEEDED)', async ({ page }) => {
    const baseline = (await (await page.request.get(`${API_BASE}/api/v1/costs/budget`)).json()) as {
      quota: number
    }
    // Sans restauration, le quota admin local restait à 0,001 $ : toute génération
    // suivante (autres specs, usage réel du poste) tombait en QUOTA_EXCEEDED.
    try {
      await page.request.put(`${API_BASE}/api/v1/costs/budget`, {
        data: { quota: 0.001 },
      })

      const budgetResponse = await page.request.get(`${API_BASE}/api/v1/costs/budget`)
      const budget = await budgetResponse.json()

      if (budget.percentage >= 100) {
        const generateResponse = await page.request.post(`${API_BASE}/api/v1/dialogues/generate/unity-dialogue`, {
          data: {
            user_instructions: 'Test generation',
            context_selections: {
              characters_full: ['TEST_CHAR'],
            },
          },
          failOnStatusCode: false,
        })

        expect(generateResponse.status()).toBe(429)
        const errorData = await generateResponse.json()
        expect(errorData.error.code).toBe('QUOTA_EXCEEDED')
      } else {
        test.skip(true, 'Budget n\'est pas à 100% - nécessite setup manuel du budget à 100%')
      }
    } finally {
      await page.request.put(`${API_BASE}/api/v1/costs/budget`, { data: { quota: baseline.quota } })
    }
  })
})
