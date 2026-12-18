/**
 * Ambiance (story 20.20 lot A, board `Ambiance`) : la teinte choisie dans la fiche dépliée colore
 * la puce de lieu, le lavis de la zone de lecture et le point du classeur, et s'enregistre dans la
 * fiche (relue par le listing) ; Réglages › Apparence › Ambiance « Aucune » rend l'écran du board
 * `Main` : ni lavis, ni point, ni marge de pastilles. Aucun appel LLM, aucune image.
 */
import { test, expect } from '@playwright/test'

import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const SETTINGS_URL = `${API_BASE}/api/v1/users/me/settings/interface`
const DEFAULT_APPEARANCE = {
  theme: 'nuit',
  fontSize: 19,
  measure: 72,
  density: 'confort',
  motion: 'systeme',
  ambiance: 'pleine',
}
const TITLE = 'Ambiance e2e'

const SCENE_DOC = {
  schemaVersion: '1.2.0',
  title: TITLE,
  scene: {
    npcs: [{ name: "Grish T'vok", entryId: null }],
    pc: { name: 'Uresaïr', entryId: null },
    place: { name: 'Caravane-atelier', entryId: null },
    brief: 'Deux mains pour une fissure.',
    linkedEntries: [],
  },
  nodes: [
    {
      id: 'START',
      title: 'Ouverture',
      speaker: "Grish T'vok",
      line: 'Je répare toute la caravane, Maîtresse.',
      choices: [{ choiceId: 'e2e_a', text: 'Et la lame ?', targetNode: 'END' }],
    },
  ],
}

test.describe('Ambiance de la scène', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let fixtureId = ''
  let previousAppearance: unknown = undefined

  test.beforeEach(async ({ request }, testInfo) => {
    fixtureId = uniqueE2EDocumentId('e2e-scene-ambiance', testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, SCENE_DOC)
    const res = await request.get(SETTINGS_URL)
    previousAppearance = res.ok() ? ((await res.json()) as Record<string, unknown>).appearance : undefined
    await request.put(SETTINGS_URL, { data: { appearance: DEFAULT_APPEARANCE } })
  })

  test.afterEach(async ({ request }) => {
    // Le compte admin local est celui du poste : il retrouve son apparence d'avant.
    await request.put(SETTINGS_URL, { data: { appearance: previousAppearance ?? DEFAULT_APPEARANCE } })
    const res = await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`)
    if (!res.ok() && res.status() !== 404) {
      throw new Error(`Cleanup DELETE failed ${res.status()}: ${await res.text().catch(() => '')}`)
    }
  })

  test('teinte choisie dans la fiche : puce, lavis, point du classeur, enregistrée ; Aucune : écran du board Main', async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/scene?scene=${encodeURIComponent(fixtureId)}&vue=script`)
    const opening = page.getByRole('article', { name: /Réplique Ouverture de Grish/ })
    await expect(opening).toBeVisible({ timeout: E2E_MS.documentLoad })

    // Pleine (défaut) : pastille du locuteur dans la marge du Script, halo de la teinte.
    await expect(opening.getByTestId('script-margin-pastille')).toHaveText('GT')
    await expect(page.getByTestId('scene-main')).toHaveAttribute('data-ambiance-tint', /.+/)

    await page.getByRole('button', { name: /déplier la fiche/ }).click()
    const tints = page.getByRole('radiogroup', { name: 'Teinte' })
    await expect(tints.getByRole('radio')).toHaveCount(8)
    await tints.getByRole('radio', { name: 'Mousse' }).click()
    await expect(tints.getByRole('radio', { name: 'Mousse' })).toHaveAttribute('aria-checked', 'true')
    await page.getByRole('button', { name: /replier la fiche/ }).click()

    await expect(page.getByTestId('scene-sheet-place-chip')).toHaveText(/LIEU\s*Caravane-atelier\s*MOUSSE/)
    await expect(page.getByTestId('scene-main')).toHaveAttribute('data-ambiance-tint', 'mousse')
    await expect(page.getByTestId('scene-ambiance-status')).toHaveText('AMBIANCE PLEINE · MOUSSE')
    const row = page.getByTestId('scene-binder-item').filter({ hasText: TITLE })
    await expect(row.getByTestId('scene-binder-tint')).toHaveAttribute('data-tint', 'mousse')

    // La teinte vit dans la fiche (fichier compagnon), relue par le listing.
    await expect
      .poll(
        async () => {
          const res = await request.get(`${API_BASE}/api/v1/unity-dialogues`)
          const { dialogues } = (await res.json()) as {
            dialogues: Array<{ filename: string; place_tint?: string | null }>
          }
          return dialogues.find((d) => d.filename.replace(/\.json$/, '') === fixtureId)?.place_tint ?? null
        },
        { timeout: E2E_MS.documentLoad },
      )
      .toBe('mousse')

    // Réglages › Apparence › Ambiance « Aucune ».
    await page.goto('/reglages?section=apparence')
    const ambiance = page.getByTestId('appearance-ambiance')
    await expect(ambiance).toBeVisible({ timeout: E2E_MS.ui })
    await ambiance.getByRole('radio', { name: /Aucune/ }).click()
    await expect(page.locator('html')).toHaveAttribute('data-ambiance', 'aucune')

    await page.goto(`/scene?scene=${encodeURIComponent(fixtureId)}&vue=script`)
    await expect(opening).toBeVisible({ timeout: E2E_MS.documentLoad })
    await expect(page.getByTestId('scene-main')).not.toHaveAttribute('data-ambiance-tint', /.*/)
    await expect(page.getByTestId('script-margin-pastille')).toHaveCount(0)
    await expect(page.getByTestId('scene-binder-tint')).toHaveCount(0)
    await expect(page.getByTestId('scene-ambiance-status')).toHaveCount(0)
    await expect(page.getByTestId('scene-sheet-place-chip')).toHaveText(/^LIEU\s*Caravane-atelier$/)
  })
})
