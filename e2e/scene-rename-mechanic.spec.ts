/**
 * Renommer une mécanique (story 20.19 lot B) : Actions ▾ › « Renommer une mécanique… », trait
 * `Empatique` → `Empathique` dans la scène ouverte, occurrences listées avant Appliquer, document
 * relu par GET, puis un seul CTRL+Z rend l'original (relu par GET). Une seconde scène, renommée par
 * le serveur en portée « Toutes les scènes ». Aucun appel LLM.
 */
import { test, expect, type APIRequestContext, type Locator } from '@playwright/test'

import { gotoSceneGraphAndWaitForDocument, seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
/** Preuve UI : dossier où poser des captures (absent : aucune capture). */
const CAPTURES_DIR = process.env.RENAME_CAPTURES_DIR

/** Capture cadrée sur la fenêtre de renommage (preuve de story), seulement si `RENAME_CAPTURES_DIR` est posé. */
async function captureWindow(dialog: Locator, name: string): Promise<void> {
  if (CAPTURES_DIR) await dialog.screenshot({ path: `${CAPTURES_DIR}/${name}.png` })
}

function sceneDoc(title: string, trait = 'Empatique') {
  return {
    schemaVersion: '1.1.0',
    title,
    nodes: [
      {
        id: 'START',
        title: 'Ouverture',
        speaker: 'Grish',
        line: 'Tu reviens pour la dette ?',
        choices: [
          { choiceId: 'e2e_a', text: 'Je paie.', traitRequirements: [{ trait, minValue: 3 }], targetNode: 'END' },
          { choiceId: 'e2e_b', text: 'Plus tard.', traitRequirements: [{ trait: trait.toLowerCase(), minValue: 1 }], targetNode: 'END' },
        ],
      },
    ],
  }
}

async function persistedTraits(request: APIRequestContext, fixtureId: string): Promise<string[]> {
  const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`)
  expect(res.ok()).toBe(true)
  const { document } = (await res.json()) as {
    document: { nodes: Array<{ id: string; choices?: Array<{ traitRequirements?: Array<{ trait: string }> }> }> }
  }
  const start = document.nodes.find((n) => n.id === 'START')
  return (start?.choices ?? []).map((c) => c.traitRequirements?.[0]?.trait ?? '')
}

test.describe('Renommer une mécanique', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let fixtureId = ''
  let otherId = ''

  test.beforeEach(async ({ request }, testInfo) => {
    fixtureId = uniqueE2EDocumentId('e2e-scene-rename', testInfo)
    otherId = uniqueE2EDocumentId('e2e-scene-rename-other', testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, sceneDoc('Renommage ouvert'))
    await seedDocumentWithRetry(request, API_BASE, otherId, sceneDoc('Renommage autre'))
  })

  test.afterEach(async ({ request }) => {
    for (const id of [fixtureId, otherId]) {
      const res = await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
      if (!res.ok() && res.status() !== 404) {
        throw new Error(`Cleanup DELETE failed ${res.status()}: ${await res.text().catch(() => '')}`)
      }
    }
  })

  test('Empatique → Empathique : occurrences, Appliquer, GET, CTRL+Z', async ({ page, request }) => {
    await gotoSceneGraphAndWaitForDocument(page, fixtureId)

    await page.getByTestId('btn-actions-dropdown').click()
    await page.getByTestId('btn-rename-mechanic').click()
    const dialog = page.getByRole('dialog', { name: 'Renommer une mécanique' })
    await expect(dialog).toBeVisible({ timeout: E2E_MS.ui })

    await dialog.getByTestId('rename-mechanic-from').fill('Empatique')
    const to = dialog.getByTestId('rename-mechanic-to')
    await to.fill('Empatiqe')
    await to.blur()
    await expect(dialog.getByRole('alert')).toContainText('Empatiqe')
    await expect(dialog.getByTestId('rename-mechanic-apply')).toBeDisabled()

    await to.fill('empathique')
    await expect(dialog.getByTestId('rename-mechanic-count')).toHaveText('2 OCCURRENCES · 1 SCÈNE', { timeout: E2E_MS.ui })
    await expect(dialog.getByTestId('rename-mechanic-group')).toContainText('réponse 2 · trait requis')
    await captureWindow(dialog, 'rename-1-occurrences')

    await dialog.getByTestId('rename-mechanic-apply').click()
    await expect(dialog.getByTestId('rename-mechanic-summary')).toContainText(
      '2 occurrences renommées en « Empathique » dans 1 scène.',
    )
    await captureWindow(dialog, 'rename-2-applique')
    await expect.poll(() => persistedTraits(request, fixtureId), { timeout: E2E_MS.ui }).toEqual(['Empathique', 'Empathique'])
    expect(await persistedTraits(request, otherId)).toEqual(['Empatique', 'empatique'])

    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await page.locator('body').press('Control+z')
    await expect.poll(() => persistedTraits(request, fixtureId), { timeout: E2E_MS.ui }).toEqual(['Empatique', 'empatique'])
  })

  test('toutes les scènes : l’autre scène renommée par le serveur, l’ouverte par le store', async ({ page, request }, testInfo) => {
    // Valeur propre au test : « Toutes les scènes » lit toute la bibliothèque du serveur e2e,
    // aucune autre scène ne doit la porter (ni être réécrite).
    const unique = `Empatique${testInfo.workerIndex}${Date.now().toString(36)}`
    await seedDocumentWithRetry(request, API_BASE, fixtureId, sceneDoc('Renommage ouvert', unique))
    await seedDocumentWithRetry(request, API_BASE, otherId, sceneDoc('Renommage autre', unique))
    await gotoSceneGraphAndWaitForDocument(page, fixtureId)
    await page.getByTestId('btn-actions-dropdown').click()
    await page.getByTestId('btn-rename-mechanic').click()
    const dialog = page.getByRole('dialog', { name: 'Renommer une mécanique' })
    await dialog.getByTestId('rename-mechanic-from').fill(unique)
    await dialog.getByTestId('rename-mechanic-to').fill('Empathique')
    await dialog.getByRole('button', { name: 'Toutes les scènes' }).click()
    const other = dialog.getByTestId('rename-mechanic-group').filter({ hasText: 'Renommage autre' })
    await expect(other).toBeVisible({ timeout: E2E_MS.ui })
    await expect(dialog.getByTestId('rename-mechanic-group').filter({ hasText: 'Renommage ouvert' })).toContainText('OUVERTE')

    await expect(dialog.getByTestId('rename-mechanic-count')).toHaveText('4 OCCURRENCES · 2 SCÈNES')
    await captureWindow(dialog, 'rename-3-toutes-les-scenes')
    await dialog.getByTestId('rename-mechanic-apply').click()
    await expect(dialog.getByTestId('rename-mechanic-summary')).toContainText('dans 2 scènes', { timeout: E2E_MS.ui })
    expect(await persistedTraits(request, otherId)).toEqual(['Empathique', 'Empathique'])
    await expect.poll(() => persistedTraits(request, fixtureId), { timeout: E2E_MS.ui }).toEqual(['Empathique', 'Empathique'])
  })
})
