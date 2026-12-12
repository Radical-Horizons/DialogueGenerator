/**
 * E2E Story 6.2 — éditer et supprimer un template custom.
 */
import fs from 'node:fs'
import path from 'node:path'

import { test, expect, type APIRequestContext, type Page } from '@playwright/test'

import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = 'http://127.0.0.1:4243'
const TEMPLATES_DIR = path.join(process.cwd(), 'data', 'templates', 'custom')

function deleteTemplateFilesByName(templateName: string): void {
  if (!fs.existsSync(TEMPLATES_DIR)) {
    return
  }
  for (const entry of fs.readdirSync(TEMPLATES_DIR)) {
    if (!entry.endsWith('.json')) {
      continue
    }
    const filePath = path.join(TEMPLATES_DIR, entry)
    try {
      const raw = fs.readFileSync(filePath, 'utf8')
      const parsed = JSON.parse(raw) as { name?: string }
      if (parsed.name === templateName) {
        fs.unlinkSync(filePath)
      }
    } catch {
      // Fichier illisible ou déjà supprimé — on ignore.
    }
  }
}

function deleteOrphanE2eTemplateFiles(): void {
  if (!fs.existsSync(TEMPLATES_DIR)) {
    return
  }
  for (const entry of fs.readdirSync(TEMPLATES_DIR)) {
    if (!entry.endsWith('.json')) {
      continue
    }
    const filePath = path.join(TEMPLATES_DIR, entry)
    try {
      const raw = fs.readFileSync(filePath, 'utf8')
      const parsed = JSON.parse(raw) as { name?: string }
      if (typeof parsed.name === 'string' && parsed.name.startsWith('Template E2E ')) {
        fs.unlinkSync(filePath)
      }
    } catch {
      // Fichier illisible ou déjà supprimé — on ignore.
    }
  }
}

test.describe('Templates — édition / suppression [6.2]', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  const login = async (page: Page) => {
    const loginHeading = page.getByRole('heading', { name: /connexion/i })
    const isLoginPage = await loginHeading.isVisible({ timeout: E2E_MS.probe }).catch(() => false)
    if (isLoginPage) {
      await page.getByLabel(/nom d'utilisateur/i).fill('admin')
      await page.getByLabel(/mot de passe/i).fill('admin123')
      await page.getByRole('button', { name: /se connecter/i }).click()
      await page.waitForURL('**/', { timeout: E2E_MS.short }).catch(() => {})
    }
  }

  /**
   * « Enregistrer comme template » n'existe plus depuis la convergence des templates (41755c2a9) :
   * le template se crée par l'API, puis la page relit le catalogue.
   */
  const createTemplateFromUi = async (
    page: Page,
    request: APIRequestContext,
    uniqueName: string,
    instructions = '',
  ) => {
    const created = await request.post(`${API_BASE}/api/v1/templates`, {
      data: {
        name: uniqueName,
        category: 'Confrontation',
        configuration: { characters: [], locations: [], region: '', sceneType: 'Generic', instructions },
      },
    })
    expect(created.ok()).toBe(true)
    await page.reload()
    await page.getByTestId('header-section-generation').click()
    await page.getByTestId('input-tab-templates').click()
    const createdItem = page.locator(
      `[data-testid="template-item"][data-template-name="${uniqueName}"]`,
    )
    await expect(createdItem).toBeVisible({ timeout: E2E_MS.graphField })
    return createdItem
  }

  test.beforeEach(async ({ page }) => {
    deleteOrphanE2eTemplateFiles()
    await page.goto('/')
    await login(page)
    const generateTab = page.getByTestId('header-section-generation')
    await expect(generateTab).toBeVisible({ timeout: E2E_MS.ui })
    await generateTab.click()
    await expect(page.getByTestId('model-settings-summary-toggle')).toBeVisible({
      timeout: E2E_MS.ui,
    })
  })

  test('édite le nom sans dupliquer le fichier, puis supprime', async ({ page, request }) => {
    const uniqueName = `Template E2E ${Date.now()}`
    const renamed = `${uniqueName} v2`
    try {
      const createdItem = await createTemplateFromUi(page, request, uniqueName)
      await createdItem.getByTestId('template-item-edit-btn').click()
      await expect(page.getByTestId('template-editor-modal')).toBeVisible({
        timeout: E2E_MS.short,
      })
      await expect(page.getByTestId('template-edit-name')).toHaveValue(uniqueName)
      await expect(page.getByTestId('template-editor-history')).toContainText(/Créé le/i)

      await page.getByTestId('template-edit-name').fill(renamed)
      // L'éditeur s'enregistre seul (story 20.27 lot B) : « Fermer » envoie ce qui reste.
      await page.getByTestId('template-editor-close-btn').click()
      await expect(page.getByTestId('template-editor-modal')).not.toBeVisible({
        timeout: E2E_MS.modalLong,
      })

      const renamedItem = page.locator(
        `[data-testid="template-item"][data-template-name="${renamed}"]`
      )
      await expect(renamedItem).toBeVisible({ timeout: E2E_MS.graphField })
      await expect(renamedItem.getByTestId('template-item-modified')).toContainText(
        /Modifié le/i
      )
      await expect(
        page.locator(`[data-testid="template-item"][data-template-name="${uniqueName}"]`)
      ).toHaveCount(0)

      await renamedItem.getByTestId('template-item-edit-btn').click()
      await expect(page.getByTestId('template-editor-modal')).toBeVisible({
        timeout: E2E_MS.short,
      })
      await expect(page.getByTestId('template-editor-history')).toContainText(/Modifié le/i)
      await page.getByTestId('template-editor-close-btn').click()
      await expect(page.getByTestId('template-editor-modal')).not.toBeVisible({
        timeout: E2E_MS.short,
      })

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
    try {
      const createdItem = await createTemplateFromUi(page, request, uniqueName)
      await createdItem.getByTestId('template-item-delete-btn').click()
      await page.getByTestId('confirm-dialog-cancel').click()
      await expect(createdItem).toBeVisible()
    } finally {
      deleteTemplateFilesByName(uniqueName)
    }
  })
})
