/**
 * Story 20.27 lot A : l'écran Réglages remplace la modale Options. CTRL+, depuis une scène l'ouvre
 * sur Modèles et budget ; les quatre sections se lisent dans l'URL ; le quota s'enregistre seul
 * (relu par GET, restauré dans `finally` : le budget e2e est celui du compte admin local) ; le
 * modèle par défaut est celui de MODÈLE dans la barre d'état de la scène.
 * « réglages du budget » (budget atteint) est couvert par Vitest, pas joué ici.
 * Lot C : les règles du jeu des scènes s'enregistrent seules dans la préférence du compte
 * (relue par GET, restaurée dans `finally`).
 */
import { test, expect } from '@playwright/test'
import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'

test.describe('Réglages (story 20.27)', () => {
  test.afterEach(async ({ request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-settings', testInfo)
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  })

  test('CTRL+, depuis une scène, quatre sections, quota enregistré seul, modèle repris par la scène @smoke', async ({
    page,
    request,
  }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-settings', testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.2.0',
      title: `Réglages e2e ${id}`,
      nodes: [{ id: 'START', speaker: 'Grish', line: 'Approchez.', nextNode: 'END' }],
    })
    await page.setViewportSize({ width: 1440, height: 900 })

    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=graphe`)
    await expect(page.getByTestId('scene-binder-settings')).toBeVisible({ timeout: E2E_MS.graphLoad })
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.keyboard.press('Control+Comma')

    await expect(page).toHaveURL(/\/reglages\?section=modeles$/)
    await expect(page.getByTestId('settings-breadcrumb-section')).toHaveText('Modèles et budget', { timeout: E2E_MS.ui })
    await expect(page.getByRole('button', { name: /^(Appliquer|Enregistrer)$/ })).toHaveCount(0)

    for (const [slug, label] of [
      ['notion', 'Notion et GDD'],
      ['raccourcis', 'Raccourcis'],
      ['compte', 'Compte'],
      ['modeles', 'Modèles et budget'],
    ] as const) {
      await page.getByTestId(`settings-nav-${slug}`).click()
      await expect(page).toHaveURL(new RegExp(`section=${slug}$`))
      await expect(page.getByTestId('settings-breadcrumb-section')).toHaveText(label)
    }

    const baseline = (await (await request.get(`${API_BASE}/api/v1/costs/budget`)).json()) as { quota: number; own_quota: boolean }
    const target = Math.round((baseline.quota + 1.37) * 100) / 100
    try {
      const quota = page.getByLabel(/Quota mensuel/i)
      await expect(quota).toHaveValue(String(baseline.quota), { timeout: E2E_MS.ui })
      await quota.fill(String(target))
      await expect(page.getByTestId('settings-save-state')).toHaveText(/ENREGISTRÉ · \d{2}:\d{2}/, {
        timeout: E2E_MS.ui,
      })
      const saved = (await (await request.get(`${API_BASE}/api/v1/costs/budget`)).json()) as { quota: number }
      expect(saved.quota).toBeCloseTo(target, 2)
    } finally {
      const restored = await request.put(`${API_BASE}/api/v1/costs/budget`, { data: { quota: baseline.own_quota ? baseline.quota : null } })
      expect(restored.ok()).toBe(true)
    }

    const modelSelect = page.locator('#model-select')
    const options = modelSelect.locator('option')
    await expect.poll(() => options.count(), { timeout: E2E_MS.ui }).toBeGreaterThan(1)
    const current = await modelSelect.inputValue()
    const next = await options.evaluateAll((els, value) => {
      const option = (els as HTMLOptionElement[]).find((o) => o.value !== value)
      return option ? { value: option.value, label: option.textContent ?? '' } : null
    }, current)
    test.skip(next === null, 'Un seul modèle au catalogue')
    if (!next) return
    await modelSelect.selectOption(next.value)
    await expect(page.getByTestId('settings-nav-modeles-sub')).toHaveText(next.label.toUpperCase())

    await page.getByRole('link', { name: '‹ Toutes les scènes' }).click()
    // L'enveloppe complète l'adresse de l'Accueil avec la vue par défaut (`SceneShell`).
    await expect(page).toHaveURL(/\/scene(\?vue=graphe)?$/)
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=graphe`)
    await expect(page.getByTestId('scene-model-button')).toContainText(next.label.toUpperCase(), {
      timeout: E2E_MS.graphLoad,
    })
  })

  test('génération des scènes : règles du jeu enregistrées seules dans la préférence du compte', async ({
    page,
    request,
  }) => {
    const url = `${API_BASE}/api/v1/users/me/settings/generation`
    const before = (await (await request.get(url)).json()) as Record<string, unknown>
    const marker = `Règle e2e ${Date.now()}`
    try {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto('/reglages?section=modeles')
      const rules = page.getByLabel('Règles du jeu')
      await expect(rules).toBeVisible({ timeout: E2E_MS.ui })
      await rules.fill(marker)
      await expect(page.getByTestId('settings-save-state')).toHaveText(/ENREGISTRÉ · \d{2}:\d{2}/, {
        timeout: E2E_MS.ui,
      })
      const saved = (await (await request.get(url)).json()) as {
        scene_generation?: { game_rules?: string }
      }
      expect(saved.scene_generation?.game_rules).toBe(marker)
    } finally {
      const previous = before.scene_generation ?? {
        game_rules: null,
        system_prompt: null,
        choices: { mode: 'free' },
        max_completion_tokens: null,
      }
      const restored = await request.put(url, { data: { scene_generation: previous } })
      expect(restored.ok()).toBe(true)
    }
  })

  test('notes d’intention : case coupée par défaut, cochée = enregistrée au compte, relue après rechargement', async ({
    page,
    request,
  }) => {
    const url = `${API_BASE}/api/v1/users/me/settings/generation`
    const before = (await (await request.get(url)).json()) as Record<string, unknown>
    try {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto('/reglages?section=modeles')
      const box = page.getByRole('checkbox', { name: "Notes d'intention" })
      await expect(box).toBeVisible({ timeout: E2E_MS.ui })
      if (await box.isChecked()) {
        await box.uncheck()
        await expect(page.getByTestId('settings-save-state')).toHaveText(/ENREGISTRÉ · \d{2}:\d{2}/, {
          timeout: E2E_MS.ui,
        })
      }
      await box.check()
      await expect(page.getByTestId('settings-save-state')).toHaveText(/ENREGISTRÉ · \d{2}:\d{2}/, {
        timeout: E2E_MS.ui,
      })
      const saved = (await (await request.get(url)).json()) as {
        scene_generation?: { intent_notes?: boolean }
      }
      expect(saved.scene_generation?.intent_notes).toBe(true)
      if (process.env.E2E_CAPTURE_DIR) {
        await box.locator('xpath=ancestor::div[1]').screenshot({
          path: `${process.env.E2E_CAPTURE_DIR}/reglages-notes-intention.png`,
        })
      }
      await page.reload()
      await expect(page.getByRole('checkbox', { name: "Notes d'intention" })).toBeChecked({ timeout: E2E_MS.ui })
    } finally {
      const previous = before.scene_generation ?? {
        game_rules: null,
        system_prompt: null,
        choices: { mode: 'free' },
        max_completion_tokens: null,
        intent_notes: false,
      }
      const restored = await request.put(url, { data: { scene_generation: previous } })
      expect(restored.ok()).toBe(true)
    }
  })

  test('sync Notion : l’échec vient à l’écran ; sans token, la raison est à côté des boutons inactifs', async ({
    page,
  }) => {
    let tokenConfigured = true
    await page.route('**/api/v1/gdd-notion-sync/config', async (route) => {
      const response = await route.fetch()
      const body = (await response.json()) as { config: Record<string, unknown> }
      await route.fulfill({ response, json: { config: { ...body.config, token_configured: tokenConfigured } } })
    })
    await page.route('**/api/v1/gdd-notion-sync/sync?*', (route) =>
      route.fulfill({
        json: { success: false, message: 'Synchronisation échouée : Notion ne répond pas. Réessayer.', updated_entities: 0, partial_errors: [] },
      }),
    )
    await page.setViewportSize({ width: 1440, height: 860 })
    await page.goto('/reglages?section=notion')
    const full = page.getByRole('button', { name: 'Synchronisation complète', exact: true })
    await expect(full).toBeEnabled({ timeout: E2E_MS.graphLoad })
    await full.click()
    await expect(page.getByText('Synchronisation échouée : Notion ne répond pas. Réessayer.')).toBeInViewport({ timeout: E2E_MS.ui })
    if (process.env.E2E_CAPTURE_DIR) {
      await page.screenshot({ path: `${process.env.E2E_CAPTURE_DIR}/sync-echec.png` })
    }

    tokenConfigured = false
    await page.reload()
    const reason = page.getByText('Synchronisation impossible : aucun token Notion sur ce serveur.')
    await expect(reason).toBeVisible({ timeout: E2E_MS.graphLoad })
    await expect(full).toBeDisabled()
    await reason.scrollIntoViewIfNeeded()
    await expect(full).toBeInViewport()
    if (process.env.E2E_CAPTURE_DIR) {
      await page.screenshot({ path: `${process.env.E2E_CAPTURE_DIR}/sync-sans-token.png` })
    }
  })
})
