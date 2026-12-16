/**
 * E2E Story 6.2 — éditer puis supprimer un template (repris en 20.11 lot D : Profils › Templates).
 */
import { test, expect } from '@playwright/test'

import {
  createTemplateViaApi,
  deleteOrphanE2eTemplateFiles,
  deleteTemplateFilesByName,
  deleteTemplateViaApi,
  openTemplatesSection,
  templateRow,
} from './helpers/templates'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

test.describe('Templates — édition / suppression [6.2]', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  const created: string[] = []

  test.beforeEach(() => {
    deleteOrphanE2eTemplateFiles()
  })

  test.afterEach(async ({ request }) => {
    for (const id of created.splice(0)) await deleteTemplateViaApi(request, id)
  })

  test('édite le nom sans dupliquer le fichier, puis supprime', async ({ page, request }) => {
    const uniqueName = `Template E2E ${Date.now()}`
    const renamed = `${uniqueName} v2`
    created.push(await createTemplateViaApi(request, uniqueName))
    try {
      await openTemplatesSection(page)
      const createdItem = templateRow(page, uniqueName)
      await expect(createdItem).toBeVisible({ timeout: E2E_MS.graphField })
      await createdItem.getByTestId('template-item-edit-btn').click()
      await expect(page.getByTestId('template-editor-modal')).toBeVisible({ timeout: E2E_MS.short })
      await expect(page.getByTestId('template-edit-name')).toHaveValue(uniqueName)
      await expect(page.getByTestId('template-editor-history')).toContainText(/Créé le/i)

      await page.getByTestId('template-edit-name').fill(renamed)
      // L'éditeur s'enregistre seul (story 20.27 lot B) : « Fermer » envoie ce qui reste.
      await page.getByTestId('template-editor-close-btn').click()
      await expect(page.getByTestId('template-editor-modal')).not.toBeVisible({ timeout: E2E_MS.modalLong })

      const renamedItem = templateRow(page, renamed)
      await expect(renamedItem).toBeVisible({ timeout: E2E_MS.graphField })
      await expect(renamedItem.getByTestId('template-item-modified')).toContainText(/Modifié le/i)
      await expect(templateRow(page, uniqueName)).toHaveCount(0)

      await renamedItem.getByTestId('template-item-edit-btn').click()
      await expect(page.getByTestId('template-editor-modal')).toBeVisible({ timeout: E2E_MS.short })
      await expect(page.getByTestId('template-editor-history')).toContainText(/Modifié le/i)
      await page.getByTestId('template-editor-close-btn').click()
      await expect(page.getByTestId('template-editor-modal')).not.toBeVisible({ timeout: E2E_MS.short })

      await renamedItem.getByTestId('template-item-delete-btn').click()
      await expect(page.getByTestId('confirm-dialog')).toBeVisible()
      await page.getByTestId('confirm-dialog-confirm').click()
      await expect(renamedItem).not.toBeVisible({ timeout: E2E_MS.graphField })
    } finally {
      deleteTemplateFilesByName(uniqueName)
      deleteTemplateFilesByName(renamed)
    }
  })

  test('annuler la confirmation de suppression conserve l’item', async ({ page, request }) => {
    const uniqueName = `Template E2E ${Date.now()}`
    created.push(await createTemplateViaApi(request, uniqueName))
    try {
      await openTemplatesSection(page)
      const createdItem = templateRow(page, uniqueName)
      await expect(createdItem).toBeVisible({ timeout: E2E_MS.graphField })
      await createdItem.getByTestId('template-item-delete-btn').click()
      await page.getByTestId('confirm-dialog-cancel').click()
      await expect(createdItem).toBeVisible()
    } finally {
      deleteTemplateFilesByName(uniqueName)
    }
  })
})
