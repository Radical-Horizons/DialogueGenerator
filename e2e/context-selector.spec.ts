import { test, expect } from '@playwright/test'

import { enableLegacyEditor } from './helpers'
import { E2E_MS } from './timeouts'

// Colonne Contexte de la section Éditer : surface historique, derrière le réglage « Ancien
// éditeur » depuis la story 20.15.
test.describe('Sélecteur de contexte', () => {
  test.beforeEach(async ({ page }) => {
    await enableLegacyEditor(page)
    await page.goto('/?section=edition')
  })

  test('le résumé des sélections doit être entièrement visible en bas du panneau', async ({ page }) => {
    await expect(page.getByRole('button', { name: /personnages/i })).toBeVisible({ timeout: E2E_MS.graphField })
    const contextPanel = page.getByTestId('context-selector')
    const checkboxes = contextPanel.locator('input[type="checkbox"]')
    // La liste du GDD arrive de l'API après le bouton « Personnages » : compter tout de suite voyait 0.
    await checkboxes.first().waitFor({ state: 'attached', timeout: E2E_MS.graphField }).catch(() => {})
    const count = await checkboxes.count()
    if (count === 0) {
      test.skip(true, 'Aucun personnage dans le GDD - test ignoré')
    }
    const firstCharacter = checkboxes.first()
    await expect(firstCharacter).toBeVisible({ timeout: E2E_MS.short })
    const label = (await firstCharacter.getAttribute('aria-label')) ?? ''
    const selectedCharacterName = label.replace(/^Sélectionner\s+/i, '').trim()
    await firstCharacter.click()

    // 1c : l'en-tête « CONTEXTE — N FICHE » remplace l'ancien résumé repliable ; « vider » et la
    // pastille du personnage sélectionné y sont lisibles, sans coupe.
    const header = contextPanel.getByText(/Contexte — 1 fiche/i)
    await expect(header).toBeVisible({ timeout: E2E_MS.ui })
    await expect(contextPanel.getByRole('button', { name: 'vider', exact: true })).toBeVisible()
    if (selectedCharacterName) {
      await expect(contextPanel.getByText(selectedCharacterName, { exact: true }).first()).toBeVisible()
    }

    // L'en-tête (libellé, « vider », pastilles) est entièrement dans la fenêtre : rien n'est coupé.
    const headerBounds = await header.boundingBox()
    const viewportHeight = page.viewportSize()?.height || 0
    expect(headerBounds).not.toBeNull()
    if (headerBounds) {
      expect(headerBounds.y).toBeGreaterThanOrEqual(0)
      expect(headerBounds.y + headerBounds.height).toBeLessThanOrEqual(viewportHeight)
    }
  })

  test('clic sur une ligne personnage ouvre le panneau Détails (Sections GDD)', async ({ page }) => {
    const contextPanel = page.getByTestId('context-selector')
    await expect(page.getByRole('button', { name: /personnages/i })).toBeVisible({
      timeout: E2E_MS.graphField,
    })
    const scroll = contextPanel.getByTestId('context-list-scroll')
    const checkboxes = scroll.locator('input[type="checkbox"]')
    await checkboxes.first().waitFor({ state: 'attached', timeout: E2E_MS.graphField }).catch(() => {})
    const n = await checkboxes.count()
    if (n === 0) {
      test.skip(true, 'Aucun personnage dans le GDD - test ignoré')
    }
    const row = checkboxes.first().locator('xpath=..')
    // Section « Éditer » : le panneau Détails est celui de la colonne de droite, ouvert d'office.
    await row.click({ position: { x: 220, y: 14 } })
    await expect(page.getByRole('heading', { name: 'Sections GDD' })).toBeVisible({ timeout: E2E_MS.ui })
  })
})



