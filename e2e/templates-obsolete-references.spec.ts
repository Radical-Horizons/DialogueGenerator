/**
 * E2E — appliquer un template dont des références GDD n'existent plus.
 *
 * Remplace `presets-crud.spec.ts` : les presets ont convergé dans les templates
 * (`template_convergence_service`), dont création, application, édition et suppression
 * sont couvertes par `templates-*.spec.ts`. Restait sans couverture le seul scénario
 * propre aux presets : la validation des références obsolètes à l'application.
 *
 * Depuis 20.11 lot D, plus de fenêtre de validation : « Appliquer un template… » reprend le
 * template tel quel et dit en un toast ce qui a disparu du GDD.
 */
import { test, expect, type APIRequestContext } from '@playwright/test'

import { uniqueE2EDocumentId } from './helpers'
import {
  API_BASE,
  SCENE_BRIEF,
  answerReplaceConfirm,
  chooseSceneSheetEntry,
  deleteScene,
  deleteTemplateViaApi,
  openTemplateScene,
  seedTemplateScene,
} from './helpers/templates'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'
import { toastText } from './helpers/toast'

const GHOST = 'Personnage Fantôme E2E'

/** Un personnage absent du GDD : la création le signale et le garde dans le template. */
async function seedTemplateWithGhost(
  request: APIRequestContext,
  name: string,
  instructions: string
): Promise<string> {
  const res = await request.post(`${API_BASE}/api/v1/templates`, {
    data: {
      name,
      category: 'E2E',
      configuration: { characters: [GHOST], locations: [], region: '', sceneType: 'Première rencontre', instructions },
    },
  })
  expect(res.status(), await res.text()).toBe(201)
  const id = ((await res.json()) as { id: string }).id

  const validation = await request.get(`${API_BASE}/api/v1/templates/${id}/validate`)
  expect(((await validation.json()) as { obsoleteRefs: string[] }).obsoleteRefs).toEqual([GHOST])
  return id
}

test.describe('Templates — références GDD obsolètes', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let templateId: string | null = null
  let sceneId = ''

  test.beforeEach(async ({ request }, testInfo) => {
    sceneId = uniqueE2EDocumentId('e2e-template-obsolete', testInfo)
    await seedTemplateScene(request, sceneId)
  })

  test.afterEach(async ({ request }) => {
    await deleteTemplateViaApi(request, templateId)
    templateId = null
    await deleteScene(request, sceneId)
  })

  const pickTemplate = async (page: import('@playwright/test').Page, name: string) => {
    await openTemplateScene(page, sceneId)
    await chooseSceneSheetEntry(page, /Appliquer un template/)
    await page.getByRole('button', { name: new RegExp(name) }).click()
  }

  test('Refuser le remplacement : la fiche de scène reste intacte', async ({ page, request }) => {
    const name = `Template E2E obsolète ${Date.now()}`
    const instructions = `Brief du template ${Date.now()}`
    templateId = await seedTemplateWithGhost(request, name, instructions)
    const confirm = answerReplaceConfirm(page, false)

    await pickTemplate(page, name)
    await expect.poll(() => confirm.seen().length, { timeout: E2E_MS.short }).toBe(1)

    const sheet = page.getByTestId('scene-sheet')
    await expect(sheet).toContainText(SCENE_BRIEF)
    await expect(sheet).not.toContainText(instructions)
    await expect(page.getByText(/Absent du GDD/)).toHaveCount(0)
  })

  test('Appliquer quand même : le template s’applique, la référence disparue est signalée', async ({
    page,
    request,
  }) => {
    const name = `Template E2E obsolète ${Date.now()}`
    const instructions = `Brief du template ${Date.now()}`
    templateId = await seedTemplateWithGhost(request, name, instructions)
    answerReplaceConfirm(page, true)

    await pickTemplate(page, name)

    await expect(toastText(page, `Absent du GDD, repris tel quel : ${GHOST}`)).toBeVisible({
      timeout: E2E_MS.short,
    })
    await expect(page.getByTestId('scene-sheet')).toContainText(instructions, { timeout: E2E_MS.short })
  })
})
