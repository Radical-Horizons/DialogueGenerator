/**
 * Diagnostics continus et aide clavier (story 20.14, lot A) : une scène avec une réponse vide
 * reliée et une réponse reliée à une réplique introuvable. Marques du Script, popover « Santé de la
 * scène », « délier » (document relu par GET), recalcul en continu après une frappe, « ? » qui ouvre
 * l'aide cherchable hors d'un champ et reste un caractère dans un champ. Aucun appel LLM.
 *
 * Chromium par défaut ; Edge avec `PW_EDGE=1` (projet `msedge`, `playwright.config.ts`).
 */
import { test, expect, type APIRequestContext, type Locator } from '@playwright/test'

import { gotoSceneGraphAndWaitForDocument, seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
/** Preuve UI : dossier où poser des captures (absent : aucune capture). */
const CAPTURES_DIR = process.env.SCENE_HEALTH_CAPTURES_DIR

const FIXTURE_DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      title: 'Ouverture',
      speaker: 'Grish',
      line: 'Ah. Une présence.',
      choices: [
        { choiceId: 'e2e_reliee', text: '', targetNode: 'node-b' },
        { choiceId: 'e2e_perdue', text: 'Partir.', targetNode: 'node-absente' },
      ],
    },
    { id: 'node-b', title: 'Réussite', speaker: 'Grish', line: 'Bien.' },
  ],
}

async function persistedChoices(request: APIRequestContext, fixtureId: string) {
  const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`)
  expect(res.ok()).toBe(true)
  const { document } = (await res.json()) as {
    document: { nodes: Array<{ id: string; choices?: Array<{ choiceId?: string; text?: string; targetNode?: string }> }> }
  }
  return document.nodes.find((n) => n.id === 'START')?.choices ?? []
}

test.describe('Santé de la scène et aide clavier', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let fixtureId = ''

  test.beforeEach(async ({ request }, testInfo) => {
    fixtureId = uniqueE2EDocumentId('e2e-scene-health', testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, FIXTURE_DOC)
  })

  test.afterEach(async ({ request }) => {
    const res = await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`)
    if (!res.ok() && res.status() !== 404) {
      throw new Error(`Cleanup DELETE failed ${res.status()}: ${await res.text().catch(() => '')}`)
    }
  })

  test('marques, popover, Délier, recalcul en continu, « ? » cherchable', async ({ page, request }) => {
    // Capture cadrée sur les éléments donnés (avec une marge), jamais la page entière.
    const capture = async (name: string, ...targets: Locator[]) => {
      if (!CAPTURES_DIR) return
      const boxes = (await Promise.all(targets.map((t) => t.boundingBox()))).filter((b) => b !== null)
      const margin = 16
      const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - margin)
      const y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - margin)
      const right = Math.max(...boxes.map((b) => b.x + b.width)) + margin
      const bottom = Math.max(...boxes.map((b) => b.y + b.height)) + margin
      await page.screenshot({ path: `${CAPTURES_DIR}/${name}.png`, clip: { x, y, width: right - x, height: bottom - y } })
    }
    await page.setViewportSize({ width: 1440, height: 900 })
    await gotoSceneGraphAndWaitForDocument(page, fixtureId)
    await page.keyboard.press('Alt+1')
    const script = page.getByTestId('script-view')
    await expect(script).toBeVisible({ timeout: E2E_MS.ui })

    // Erreurs posées : marques à leur place, compte de la barre d'état.
    const health = page.getByTestId('scene-health-button')
    await expect(health).toContainText('2 ERREURS', { timeout: E2E_MS.ui })
    const rows = script.getByTestId('script-response')
    await expect(rows.nth(0).getByTestId('diagnostic-meta')).toHaveText('VIDE MAIS RELIÉE')
    await expect(rows.nth(0).getByTestId('diagnostic-sub')).toHaveText('→ MÈNE À « Réussite »')
    await expect(rows.nth(1).getByTestId('diagnostic-meta')).toHaveText('SUITE INTROUVABLE')
    await expect(rows.nth(1).getByTestId('diagnostic-sub')).toContainText('node-absente · ABSENTE DE LA SCÈNE')

    // Popover : deux erreurs, résumé, pied ; « délier » vide la cible introuvable.
    await health.click()
    const popover = page.getByRole('dialog', { name: 'Santé de la scène' })
    await expect(popover).toBeVisible()
    await expect(popover.getByTestId('scene-health-summary')).toContainText(
      "2 erreurs ; seul « Vérifier l'export Unity » dit si l'export est bloqué.",
    )
    await expect(popover.getByTestId('scene-health-problem')).toHaveCount(2)
    await expect(popover).toContainText('AUTRES VÉRIFICATIONS')
    // Relecture à la demande (lot B) : bouton présent, aucun groupe avant la première passe.
    await expect(popover.getByTestId('scene-health-review-run')).toContainText('Relire la scène')
    await expect(popover.getByTestId('scene-health-review')).toHaveCount(0)
    await capture('scene-health-1-marques-et-popover', popover, health, rows.nth(0), rows.nth(1))
    await popover.getByRole('button', { name: /^délier — Réponse reliée à une réplique introuvable/ }).click()
    await expect(health).toContainText('1 ERREUR', { timeout: E2E_MS.ui })
    await expect(rows.nth(1).getByTestId('diagnostic-meta')).toHaveCount(0)
    await expect
      .poll(async () => (await persistedChoices(request, fixtureId)).find((c) => c.choiceId === 'e2e_perdue')?.targetNode, {
        timeout: E2E_MS.ui,
      })
      .toBe('END')
    await page.keyboard.press('Escape')
    await expect(popover).toHaveCount(0)

    // « ? » hors d'un champ : l'aide, cherchable sans accents ni casse.
    await page.locator('body').click({ position: { x: 5, y: 5 } })
    await page.keyboard.press('?')
    const help = page.getByRole('dialog', { name: 'Raccourcis' })
    await expect(help).toBeVisible({ timeout: E2E_MS.ui })
    await expect(help.getByRole('region', { name: 'Revue en série' })).toBeVisible()
    await help.getByRole('searchbox', { name: 'Chercher un raccourci' }).fill('echap')
    for (const key of await help.getByTestId('shortcuts-key').allTextContents()) expect(key).toContain('ÉCHAP')
    await capture('scene-health-2-aide', help, page.getByTestId('scene-shortcuts-button'))
    await page.keyboard.press('Escape')
    await expect(help).toHaveCount(0)

    // Dans un champ, « ? » est un caractère : la réponse vide reçoit le texte, l'erreur part
    // au recalcul suivant (300 ms après la dernière frappe).
    await rows.nth(0).getByRole('button', { name: 'Écrire la réponse 01' }).click()
    const field = rows.nth(0).locator('textarea')
    await expect(field).toBeFocused()
    await page.keyboard.type('Pourquoi ?')
    await expect(field).toHaveValue('Pourquoi ?')
    await expect(help).toHaveCount(0)
    await expect(health).toContainText('AUCUN PROBLÈME', { timeout: E2E_MS.ui })
    await expect(rows.nth(0).getByTestId('diagnostic-meta')).toHaveCount(0)
  })
})
