/**
 * E2E Story 6.3 — appliquer un template custom (repris en 20.11 lot D).
 *
 * Un template s'applique à la fiche de la scène ouverte
 * (« fiche de scène ▾ › Appliquer un template… », `SceneTemplateApplyWindow`) et « Éditer » se fait
 * dans Profils › Templates, sans rien appliquer.
 */
import { test, expect } from '@playwright/test'

import { uniqueE2EDocumentId } from './helpers'
import {
  SCENE_BRIEF,
  answerReplaceConfirm,
  chooseSceneSheetEntry,
  createTemplateViaApi,
  deleteOrphanE2eTemplateFiles,
  deleteScene,
  deleteTemplateFilesByName,
  deleteTemplateViaApi,
  openTemplateDetail,
  openTemplateScene,
  openTemplatesSection,
  seedTemplateScene,
  templateRow,
} from './helpers/templates'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'
import { toastText } from './helpers/toast'

test.describe('Templates — application [6.3]', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let sceneId = ''
  let templateId: string | null = null
  let templateName = ''

  test.beforeEach(async ({ request }, testInfo) => {
    deleteOrphanE2eTemplateFiles()
    sceneId = uniqueE2EDocumentId('e2e-template-apply', testInfo)
    templateName = `Template E2E ${Date.now()}`
    await seedTemplateScene(request, sceneId)
  })

  test.afterEach(async ({ request }) => {
    await deleteTemplateViaApi(request, templateId)
    templateId = null
    deleteTemplateFilesByName(templateName)
    await deleteScene(request, sceneId)
  })

  test('« Appliquer un template… » remplace le brief de la fiche de scène', async ({ page, request }) => {
    const templateBrief = `Brief apply ${Date.now()}`
    templateId = await createTemplateViaApi(request, templateName, { instructions: templateBrief })
    const confirm = answerReplaceConfirm(page, true)

    await openTemplateScene(page, sceneId)
    const sheet = page.getByTestId('scene-sheet')
    await expect(sheet).toContainText(SCENE_BRIEF)

    await chooseSceneSheetEntry(page, /Appliquer un template/)
    await page.getByRole('button', { name: new RegExp(templateName) }).click()

    // La fiche est déjà remplie : la fenêtre demande confirmation avant de la remplacer.
    await expect.poll(() => confirm.seen().length, { timeout: E2E_MS.short }).toBe(1)
    expect(confirm.seen()[0]).toContain(templateName)
    await expect(toastText(page, `Template « ${templateName} » appliqué à la scène`)).toBeVisible({
      timeout: E2E_MS.short,
    })
    await expect(sheet).toContainText(templateBrief)
    await expect(sheet).not.toContainText(SCENE_BRIEF)
  })

  test('« Éditer » dans Profils › Templates n’applique rien à la scène', async ({ page, request }) => {
    templateId = await createTemplateViaApi(request, templateName, { instructions: `Brief jamais appliqué ${Date.now()}` })

    await openTemplatesSection(page)
    const row = templateRow(page, templateName)
    await expect(row).toBeVisible({ timeout: E2E_MS.graphField })
    const detail = await openTemplateDetail(page, templateName)
    await detail.getByTestId('template-item-edit-btn').click()
    await expect(page.getByTestId('template-editor-modal')).toBeVisible({ timeout: E2E_MS.short })
    await page.getByTestId('template-editor-close-btn').click()
    await expect(page.getByTestId('template-editor-modal')).not.toBeVisible({ timeout: E2E_MS.short })

    // Un template s'édite ici ; la scène, elle, n'a pas bougé.
    await openTemplateScene(page, sceneId)
    await expect(page.getByTestId('scene-sheet')).toContainText(SCENE_BRIEF)
  })
})
