/**
 * E2E Story 6.4 — fiches livrées Alteir (repris en 20.11 lot D).
 *
 * Les fiches pré-built ont convergé dans les templates (`template_convergence_service`) : plus de
 * liste ni de modal dédiés, elles se retrouvent dans le catalogue de Profils › Templates et
 * s'appliquent à une scène comme n'importe quel template. Le catalogue livré
 * (`config/prebuilt_templates.json`) reste en lecture seule.
 */
import fs from 'node:fs'
import path from 'node:path'

import { test, expect } from '@playwright/test'

import { uniqueE2EDocumentId } from './helpers'
import {
  API_BASE,
  answerReplaceConfirm,
  chooseSceneSheetEntry,
  createTemplateViaApi,
  deleteOrphanE2eTemplateFiles,
  deleteScene,
  deleteTemplateViaApi,
  openTemplateScene,
  openTemplatesSection,
  seedTemplateScene,
  templateRow,
} from './helpers/templates'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const PREBUILT_CATALOG = path.join(process.cwd(), 'config', 'prebuilt_templates.json')

function readConfrontationInstructions(): string {
  const raw = fs.readFileSync(PREBUILT_CATALOG, 'utf8')
  const parsed = JSON.parse(raw) as {
    templates: Array<{ id: string; configuration: { instructions: string } }>
  }
  const confrontation = parsed.templates.find((item) => item.id === 'confrontation')
  if (!confrontation) {
    throw new Error('Fiche confrontation absente du catalogue pré-built')
  }
  return confrontation.configuration.instructions
}

test.describe('Templates — pré-built [6.4]', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let sceneId = ''
  let templateId: string | null = null

  test.beforeEach(async ({ request }, testInfo) => {
    sceneId = uniqueE2EDocumentId('e2e-template-prebuilt', testInfo)
    await seedTemplateScene(request, sceneId)
  })

  test.afterEach(async ({ request }) => {
    await deleteTemplateViaApi(request, templateId)
    templateId = null
    deleteOrphanE2eTemplateFiles()
    await deleteScene(request, sceneId)
  })

  test('le catalogue livré compte 10 fiches, dont Confrontation (Skill check)', async ({ request }) => {
    const res = await request.get(`${API_BASE}/api/v1/templates/prebuilt`)
    expect(res.ok()).toBe(true)
    const items = (await res.json()) as Array<{ id: string; name: string; gddSystem?: string; configuration: { instructions: string } }>
    expect(items).toHaveLength(10)
    const confrontation = items.find((item) => item.id === 'confrontation')
    expect(confrontation?.gddSystem).toMatch(/Skill check/i)
    expect(confrontation?.configuration.instructions).toMatch(/Ton tendu/i)
  })

  test('une fiche livrée devenue template s’applique à la scène, le catalogue livré reste intact', async ({
    page,
    request,
  }) => {
    const originalInstructions = readConfrontationInstructions()
    // La convergence importe chaque fiche livrée comme template : on rejoue ce même import par l'API
    // (la convergence elle-même ne tourne qu'une fois par poste, sa trace vit dans `data/`).
    const prebuilt = await request.get(`${API_BASE}/api/v1/templates/prebuilt/confrontation`)
    expect(prebuilt.ok()).toBe(true)
    const fiche = (await prebuilt.json()) as { configuration: { instructions: string } }
    const name = `Template E2E livré ${Date.now()}`
    templateId = await createTemplateViaApi(request, name, { instructions: fiche.configuration.instructions })

    await openTemplatesSection(page)
    await expect(templateRow(page, name)).toBeVisible({ timeout: E2E_MS.graphField })

    answerReplaceConfirm(page, true)
    await openTemplateScene(page, sceneId)
    await chooseSceneSheetEntry(page, /Appliquer un template/)
    await page.getByRole('button', { name: new RegExp(name) }).click()

    await expect(page.getByTestId('scene-sheet')).toContainText(/Ton tendu et conflictuel/i, {
      timeout: E2E_MS.short,
    })
    expect(readConfrontationInstructions()).toBe(originalInstructions)
  })
})
