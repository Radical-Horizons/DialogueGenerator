/**
 * E2E Story 6.2 — éditer puis supprimer un template (repris en 20.11 lot D : Profils › Templates).
 */
import { test, expect } from '@playwright/test'

import {
  API_BASE,
  createTemplateViaApi,
  deleteOrphanE2eTemplateFiles,
  deleteTemplateFilesByName,
  deleteTemplateViaApi,
  openTemplateDetail,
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
      await (await openTemplateDetail(page, uniqueName)).getByTestId('template-item-edit-btn').click()
      await expect(page.getByTestId('template-editor-modal')).toBeVisible({ timeout: E2E_MS.short })
      await expect(page.getByTestId('template-edit-name')).toHaveValue(uniqueName)
      await expect(page.getByTestId('template-editor-history')).toContainText(/Créé le/i)

      await page.getByTestId('template-edit-name').fill(renamed)
      // L'éditeur s'enregistre seul (story 20.27 lot B) : « Fermer » envoie ce qui reste.
      await page.getByTestId('template-editor-close-btn').click()
      await expect(page.getByTestId('template-editor-modal')).not.toBeVisible({ timeout: E2E_MS.modalLong })

      const renamedItem = templateRow(page, renamed)
      await expect(renamedItem).toBeVisible({ timeout: E2E_MS.graphField })
      // Le détail suit le template renommé : même identifiant, nouveau nom.
      const detail = page.getByTestId('template-detail')
      await expect(detail).toHaveAttribute('data-template-name', renamed)
      await expect(detail.getByTestId('template-item-modified')).toContainText(/Modifié le/i)
      await expect(templateRow(page, uniqueName)).toHaveCount(0)

      await detail.getByTestId('template-item-edit-btn').click()
      await expect(page.getByTestId('template-editor-modal')).toBeVisible({ timeout: E2E_MS.short })
      await expect(page.getByTestId('template-editor-history')).toContainText(/Modifié le/i)
      await page.getByTestId('template-editor-close-btn').click()
      await expect(page.getByTestId('template-editor-modal')).not.toBeVisible({ timeout: E2E_MS.short })

      await detail.getByTestId('template-item-delete-btn').click()
      await expect(page.getByTestId('confirm-dialog')).toBeVisible()
      await page.getByTestId('confirm-dialog-confirm').click()
      await expect(renamedItem).not.toBeVisible({ timeout: E2E_MS.graphField })
      await expect(page.getByTestId('template-empty-detail')).toBeVisible()
    } finally {
      deleteTemplateFilesByName(uniqueName)
      deleteTemplateFilesByName(renamed)
    }
  })

  test('une recherche et les puces retrouvent le template, le statut se change dans son détail', async ({ page, request }) => {
    const uniqueName = `Template E2E ${Date.now()}`
    const id = await createTemplateViaApi(request, uniqueName, { characters: ['Uresaïr'] })
    created.push(id)
    const readVisibility = async () =>
      ((await (await request.get(`${API_BASE}/api/v1/templates/${id}`)).json()) as { visibility: string }).visibility

    await openTemplatesSection(page)
    await page.getByRole('searchbox', { name: 'Filtrer les templates' }).fill(`uresair ${uniqueName.split(' ')[2]}`)
    await expect(page.getByTestId('template-item')).toHaveCount(1)
    await page.getByRole('button', { name: /^PRIVÉS/ }).click()
    await expect(page.getByTestId('template-catalog-no-match')).toContainText('Aucun template privé pour')
    await page.getByRole('button', { name: 'Tout afficher' }).click()

    // Au clavier : la ligne ouvre le détail, le statut s'y change.
    await templateRow(page, uniqueName).focus()
    await page.keyboard.press('Enter')
    const status = page.getByRole('group', { name: 'Statut du template' })
    await status.getByRole('button', { name: 'PRIVÉ' }).click()
    await expect.poll(readVisibility, { timeout: E2E_MS.ui }).toBe('private')
    await expect(templateRow(page, uniqueName)).toContainText('PRIVÉ')
    await status.getByRole('button', { name: 'PARTAGÉ' }).click()
    await expect.poll(readVisibility, { timeout: E2E_MS.ui }).toBe('shared')
  })

  test('annuler la confirmation de suppression conserve l’item', async ({ page, request }) => {
    const uniqueName = `Template E2E ${Date.now()}`
    created.push(await createTemplateViaApi(request, uniqueName))
    try {
      await openTemplatesSection(page)
      const createdItem = templateRow(page, uniqueName)
      await expect(createdItem).toBeVisible({ timeout: E2E_MS.graphField })
      await (await openTemplateDetail(page, uniqueName)).getByTestId('template-item-delete-btn').click()
      await page.getByTestId('confirm-dialog-cancel').click()
      await expect(createdItem).toBeVisible()
    } finally {
      deleteTemplateFilesByName(uniqueName)
    }
  })
})
