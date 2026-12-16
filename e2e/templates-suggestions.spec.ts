/**
 * E2E Story 6.9 — suggestions de templates (UI + mocks réseau).
 */
import { test, expect } from '@playwright/test'

import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

test.describe('Templates — suggestions [6.9]', { tag: '@smoke' }, () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  test('ouvre le modal Suggestions (consultation, rien ne s’applique)', async ({ page }) => {
    let usedPosted = false
    await page.route('**/api/v1/templates/suggestions**', async (route) => {
      const request = route.request()
      const url = request.url()
      const method = request.method()
      if (method === 'POST' && url.includes('/suggestions/used')) {
        usedPosted = true
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ source: 'prebuilt', id: 'confrontation', useCount: 1 }),
        })
        return
      }
      if (method === 'POST' && url.includes('/suggestions')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([
            {
              source: 'prebuilt',
              id: 'confrontation',
              name: 'Confrontation',
              description: 'Desc',
              category: 'Confrontation',
              icon: '⚔️',
              score: 40,
              reasons: ['Correspond aux mots-clés du brief'],
              configuration: {
                characters: [],
                locations: [],
                region: '',
                sceneType: 'Generic',
                instructions: 'Brief e2e confrontation',
              },
              sceneTypeHint: 'confrontation',
              gddSystem: 'Skill check',
            },
          ]),
        })
        return
      }
      await route.continue()
    })

    // Les templates se gèrent dans Profils › Templates (le catalogue de `PresetSelector` en mode gestion).
    await page.goto('/profils?section=templates')
    await expect(page.getByTestId('templates-section')).toBeVisible({ timeout: E2E_MS.ui })


    await expect(page.getByTestId('suggestions-open-btn')).toBeVisible({
      timeout: E2E_MS.short,
    })
    await page.getByTestId('suggestions-open-btn').click()
    await expect(page.getByTestId('template-suggestions-modal')).toBeVisible()
    await expect(page.getByTestId('suggestion-item')).toBeVisible()
    await expect(page.getByTestId('suggestion-badge')).toHaveText(/Suggéré pour votre contexte/)
    // Mode gestion (Profils › Templates) : on consulte, rien ne s'applique — ni bouton « charger »,
    // ni comptage d'usage. L'application d'un template se joue dans la scène (templates-apply).
    await expect(page.getByTestId('suggestion-load-btn')).toHaveCount(0)
    await page.getByRole('button', { name: /fermer/i }).first().click()
    await expect(page.getByTestId('template-suggestions-modal')).toBeHidden({
      timeout: E2E_MS.short,
    })
    expect(usedPosted).toBe(false)
  })
})
