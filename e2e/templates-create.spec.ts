/**
 * E2E Story 6.1.1 — créer un template custom et le voir groupé dans le catalogue
 * (repris en 20.11 lot D : « fiche de scène ▾ › Enregistrer comme template », puis Profils › Templates).
 */
import { test, expect } from '@playwright/test'

import { uniqueE2EDocumentId } from './helpers'
import {
  chooseSceneSheetEntry,
  deleteOrphanE2eTemplateFiles,
  deleteScene,
  deleteTemplateFilesByName,
  openTemplateScene,
  openTemplatesSection,
  seedTemplateScene,
  templateRow,
} from './helpers/templates'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

test.describe('Templates — création [6.1.1]', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let createdTemplateName: string | undefined
  let sceneId = ''

  test.beforeEach(async ({ request }, testInfo) => {
    createdTemplateName = undefined
    deleteOrphanE2eTemplateFiles()
    sceneId = uniqueE2EDocumentId('e2e-template-create', testInfo)
    await seedTemplateScene(request, sceneId)
  })

  test.afterEach(async ({ request }) => {
    if (createdTemplateName) deleteTemplateFilesByName(createdTemplateName)
    await deleteScene(request, sceneId)
  })

  test('ouvre le modal, remplit 4 champs, sauvegarde, voit l’item groupé', async ({ page }) => {
    await openTemplateScene(page, sceneId)
    await chooseSceneSheetEntry(page, 'Enregistrer comme template')
    await expect(page.getByRole('heading', { name: /sauvegarder comme template/i })).toBeVisible({
      timeout: E2E_MS.short,
    })

    const uniqueName = `Template E2E ${Date.now()}`
    createdTemplateName = uniqueName
    await page.getByTestId('template-form-name').fill(uniqueName)
    await page.getByTestId('template-form-description').fill('Description E2E')
    await page.getByTestId('template-form-category').fill('Confrontation')
    await page.getByTestId('template-form-icon').fill('⚔️')

    await expect(page.getByTestId('template-form-preview')).toBeVisible()
    await expect(page.getByTestId('template-form-preview')).toContainText(/lecture seule/i)

    await page.getByTestId('template-modal-create-btn').click()
    await expect(page.getByRole('heading', { name: /sauvegarder comme template/i })).not.toBeVisible({
      timeout: E2E_MS.modalLong,
    })

    // Le template enregistré depuis la scène apparaît, groupé par catégorie, dans Profils › Templates.
    await openTemplatesSection(page)
    const createdItem = templateRow(page, uniqueName)
    await expect(createdItem).toBeVisible({ timeout: E2E_MS.graphField })
    await expect(createdItem.getByText('Description E2E')).toBeVisible()
    const group = page.locator('[data-testid="template-category-group"][data-category="Confrontation"]')
    await expect(group).toBeVisible()
    await expect(group.getByText(uniqueName)).toBeVisible()
  })
})
