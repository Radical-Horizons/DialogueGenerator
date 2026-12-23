/**
 * Story 20.27 lot B : l'écran Profils d'auteur. Depuis le classeur d'une scène, une voix se crée,
 * s'écrit (relue par GET), passe Privée puis se supprime ; un template se renomme dans l'éditeur
 * qui s'enregistre seul (relu par GET) puis revient à sa version d'avant. L'invité lit sans écrire.
 * Tout ce que la spec crée est retiré dans `finally`.
 */
import { test, expect, type APIRequestContext } from '@playwright/test'
import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'

interface VoiceDto {
  id: string
  name: string
  content: string
  visibility: 'shared' | 'private'
}

/** Lecture par id : la liste filtre par relation pour l'admin simulé des requêtes de l'API. */
async function readVoice(request: APIRequestContext, id: string): Promise<VoiceDto | null> {
  const response = await request.get(`${API_BASE}/api/v1/author-profiles/${encodeURIComponent(id)}`)
  if (response.status() === 404) return null
  expect(response.ok()).toBe(true)
  return (await response.json()) as VoiceDto
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

test.describe('Profils d’auteur (story 20.27 lot B)', () => {
  test('classeur › Profils d’auteur : une voix créée, écrite, rendue privée puis supprimée @smoke', async ({
    page,
    request,
  }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-profiles', testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.2.0',
      title: `Profils e2e ${id}`,
      nodes: [{ id: 'START', speaker: 'Grish', line: 'Approchez.', nextNode: 'END' }],
    })
    const voiceName = `Voix e2e ${Date.now()}`
    let voiceId: string | null = null
    try {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=graphe`)
      await expect(page.getByTestId('scene-binder-profiles')).toBeVisible({ timeout: E2E_MS.graphLoad })
      await page.getByTestId('scene-binder-profiles').click()
      await expect(page).toHaveURL(/\/profils\?section=voix$/)
      await expect(page.getByTestId('profiles-breadcrumb-section')).toHaveText("Voix d'écriture")
      await expect(page.getByTestId('voices-group-mine')).toBeVisible({ timeout: E2E_MS.ui })

      const created = page.waitForResponse(
        (r) => r.url().endsWith('/api/v1/author-profiles') && r.request().method() === 'POST',
      )
      await page.getByTestId('voices-new').click()
      voiceId = ((await (await created).json()) as VoiceDto).id

      const name = page.getByTestId('voice-editor-name')
      await expect(name).toHaveValue('Nouvelle voix')
      await name.fill(voiceName)
      await page.getByTestId('voice-editor-content').fill('Phrases courtes. Aucun adverbe.')
      await expect(page.getByTestId('profiles-save-state')).toHaveText(/ENREGISTRÉ · \d{2}:\d{2}/, {
        timeout: E2E_MS.ui,
      })
      const createdId = voiceId
      await expect
        .poll(() => readVoice(request, createdId), { timeout: E2E_MS.ui })
        .toMatchObject({ name: voiceName, content: 'Phrases courtes. Aucun adverbe.', visibility: 'shared' })

      await page.getByTestId('voice-editor-visibility-private').click()
      await expect
        .poll(async () => (await readVoice(request, createdId))?.visibility, { timeout: E2E_MS.ui })
        .toBe('private')

      await page.getByTestId('voice-editor-delete').click()
      await page.getByTestId('confirm-dialog-confirm').click()
      await expect(page.getByTestId('voices-empty-detail')).toBeVisible({ timeout: E2E_MS.ui })
      await expect.poll(() => readVoice(request, createdId), { timeout: E2E_MS.ui }).toBeNull()
      voiceId = null
    } finally {
      if (voiceId) await request.delete(`${API_BASE}/api/v1/author-profiles/${voiceId}`)
      await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
    }
  })

  test('Templates : renommé dans l’éditeur qui s’enregistre seul, puis rendu à sa version d’avant', async ({
    page,
    request,
  }) => {
    const original = `Template E2E profils ${Date.now()}`
    const renamed = `${original} v2`
    const created = await request.post(`${API_BASE}/api/v1/templates`, {
      data: {
        name: original,
        category: 'E2E',
        configuration: { characters: [], locations: [], region: '', sceneType: 'Generic', instructions: 'Brief e2e' },
      },
    })
    expect(created.ok()).toBe(true)
    const templateId = ((await created.json()) as { id: string }).id
    const readName = async () =>
      ((await (await request.get(`${API_BASE}/api/v1/templates/${templateId}`)).json()) as { name: string }).name

    try {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto('/profils?section=templates')
      await expect(page.getByTestId('profiles-breadcrumb-section')).toHaveText('Templates')
      const row = page.locator(`[data-testid="template-item"][data-template-name="${original}"]`)
      await expect(row).toBeVisible({ timeout: E2E_MS.ui })
      await row.getByTestId('template-item-edit-btn').click()
      await expect(page.getByTestId('template-editor-modal')).toBeVisible({ timeout: E2E_MS.short })
      await expect(page.getByTestId('template-editor-replace-snapshot-btn')).toHaveCount(0)

      await page.getByTestId('template-edit-name').fill(renamed)
      await expect(page.getByTestId('template-editor-save-state')).toHaveText(/ENREGISTRÉ · \d{2}:\d{2}/, {
        timeout: E2E_MS.ui,
      })
      await expect.poll(readName, { timeout: E2E_MS.ui }).toBe(renamed)

      // La version d'avant le renommage porte l'ancien nom.
      const previousVersion = page
        .locator('[data-testid^="template-version-"]:not([data-testid^="template-version-restore-"])')
        .filter({ hasText: new RegExp(`^${escapeRegExp(original)} — `) })
      await expect(previousVersion).toHaveCount(1, { timeout: E2E_MS.ui })
      const restore = previousVersion.locator('[data-testid^="template-version-restore-"]')
      await restore.click()
      await expect(page.getByTestId('template-edit-name')).toHaveValue(original, { timeout: E2E_MS.ui })
      await expect.poll(readName, { timeout: E2E_MS.ui }).toBe(original)

      await page.getByTestId('template-editor-close-btn').click()
      await expect(page.getByTestId('template-editor-modal')).toHaveCount(0)
    } finally {
      await request.delete(`${API_BASE}/api/v1/templates/${templateId}`)
    }
  })
})

test.describe('Profils d’auteur — invité', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('invité : les voix se lisent, rien ne s’écrit', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/profils')
    await expect(page.getByTestId('profiles-guest-state')).toHaveText('LECTURE SEULE · INVITÉ', {
      timeout: E2E_MS.ui,
    })
    await expect(page.getByTestId('voices-group-prebuilt')).toBeVisible({ timeout: E2E_MS.ui })
    await expect(page.getByTestId('voices-new')).toHaveCount(0)
    const firstProvided = page.getByTestId('prebuilt-voice-row').first()
    if ((await firstProvided.count()) > 0) {
      await firstProvided.click()
      await expect(page.getByTestId('prebuilt-voice-view')).toBeVisible()
      await expect(page.getByTestId('prebuilt-voice-duplicate')).toHaveCount(0)
    }
    await expect(page.getByRole('textbox')).toHaveCount(0)
  })
})
