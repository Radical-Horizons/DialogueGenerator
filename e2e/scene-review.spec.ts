/**
 * Relire la scène (story 20.14, lot B) : « Relire la scène · ≈ x € » du popover Santé lance une
 * passe ; ses notes se lisent en marge du Script (dès 1280 px), soulignent leur passage, forment le
 * groupe RELECTURE du popover, ne comptent jamais dans la barre d'état, et « ignorer » les retire
 * partout. Client factice (`page.route`) : aucun appel LLM.
 */
import { test, expect, type Locator } from '@playwright/test'

import { gotoSceneGraphAndWaitForDocument, seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
/** Preuve UI : dossier où poser des captures (absent : aucune capture). */
const CAPTURES_DIR = process.env.SCENE_REVIEW_CAPTURES_DIR

const LINE = 'Vous ne cédez pas la toile, Maîtresse. Permettez-moi de vous recoudre.'
const PASSAGE = 'pas la toile'
const SLOP = 'Permettez-moi de'

const FIXTURE_DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      title: 'Ouverture',
      speaker: 'Grish',
      line: LINE,
      choices: [{ choiceId: 'e2e_suite', text: 'Je la garde.', targetNode: 'node-b' }],
    },
    { id: 'node-b', title: 'Réussite', speaker: 'Grish', line: 'Comme une toile tendue.' },
  ],
}

const REVIEW = {
  notes: [
    {
      id: 'e2e-note-quality',
      node_id: 'START',
      field: 'line',
      choice_id: null,
      start: LINE.indexOf(PASSAGE),
      end: LINE.indexOf(PASSAGE) + PASSAGE.length,
      excerpt: PASSAGE,
      kind: 'quality',
      title: 'Image reprise',
      comment: 'La toile revient d’une réplique à l’autre.',
      related: [{ node_id: 'node-b', field: 'line', choice_id: null, start: 10, end: 15, excerpt: 'toile' }],
    },
    {
      id: 'e2e-note-slop',
      node_id: 'START',
      field: 'line',
      choice_id: null,
      start: LINE.indexOf(SLOP),
      end: LINE.indexOf(SLOP) + SLOP.length,
      excerpt: SLOP,
      kind: 'slop',
      title: 'Tournure de modèle « permettez-moi de »',
      comment: 'Formule fréquente des modèles de langage.',
      related: [],
    },
  ],
  reviewed_at: '2026-12-17T10:20:00+00:00',
  call_id: null,
  cost_usd: 0.01,
  cost_eur: 0.0092,
  model_id: 'gpt-6.2-sol',
}

test.describe('Relire la scène', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let fixtureId = ''

  test.beforeEach(async ({ request }, testInfo) => {
    fixtureId = uniqueE2EDocumentId('e2e-scene-review', testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, FIXTURE_DOC)
  })

  test.afterEach(async ({ request }) => {
    const res = await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`)
    if (!res.ok() && res.status() !== 404) {
      throw new Error(`Cleanup DELETE failed ${res.status()}: ${await res.text().catch(() => '')}`)
    }
  })

  test('passe, note en marge, passage souligné, groupe du popover, ignorer', async ({ page }) => {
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

    let reviewCalls = 0
    await page.route('**/api/v1/unity-dialogues/graph/scene-review/estimate', (route) =>
      route.fulfill({
        json: {
          prompt_tokens: 9000,
          completion_tokens: 2500,
          estimated_cost_usd: 0.05,
          estimated_cost_eur: 0.04,
          model_id: 'gpt-6.2-sol',
        },
      }),
    )
    await page.route('**/api/v1/unity-dialogues/graph/scene-review', (route) => {
      reviewCalls += 1
      return route.fulfill({ json: REVIEW })
    })

    await page.setViewportSize({ width: 1440, height: 900 })
    await gotoSceneGraphAndWaitForDocument(page, fixtureId)
    await page.keyboard.press('Alt+1')
    const script = page.getByTestId('script-view')
    await expect(script).toBeVisible({ timeout: E2E_MS.ui })

    const health = page.getByTestId('scene-health-button')
    await expect(health).toHaveText(/AUCUN PROBLÈME/)
    await health.click()
    const popover = page.getByRole('dialog', { name: 'Santé de la scène' })
    const run = popover.getByTestId('scene-health-review-run')
    await expect(run).toContainText('Relire la scène')
    await expect(popover.getByTestId('scene-health-review-cost')).toHaveText('≈ 0,04 €')
    await expect(popover.getByTestId('scene-health-review')).toHaveCount(0)
    await run.click()

    const group = popover.getByTestId('scene-health-review')
    await expect(group).toContainText(/RELECTURE · 2 — À LA DEMANDE · PASSE DE \d\d:\d\d/)
    await expect(group.getByTestId('scene-health-problem')).toHaveCount(2)
    await expect(group.getByTestId('scene-health-problem').first()).toContainText('2 RÉPLIQUES')
    expect(reviewCalls).toBe(1)
    // Une note de relecture ne compte jamais comme un problème.
    await expect(health).toHaveText(/AUCUN PROBLÈME/)
    await capture('relecture-popover', popover)
    await page.keyboard.press('Escape')

    // Marge du Script et passages soulignés (y compris le passage lié de la réplique suivante).
    const notes = script.getByTestId('script-review-note')
    await expect(notes).toHaveCount(2)
    const quality = notes.filter({ hasText: 'RELECTURE — IMAGE REPRISE' })
    await expect(quality).toContainText('La toile revient')
    await expect(quality).toContainText('toile RÉUSSITE')
    const underline = script.locator('[data-review-note="e2e-note-quality"]')
    await expect(underline.first()).toHaveText(PASSAGE)
    const startBlock = script.locator('article[data-block="START"]')
    await capture('relecture-marge', startBlock, notes.first())

    // ignorer : la note quitte la marge, le soulignement et le popover.
    await quality.getByTestId('script-review-ignore').click()
    await expect(notes).toHaveCount(1)
    await expect(script.locator('[data-review-note="e2e-note-quality"]')).toHaveCount(0)
    await health.click()
    await expect(popover.getByTestId('scene-health-review')).toContainText('RELECTURE · 1')
    await expect(popover.getByTestId('scene-health-review').getByTestId('scene-health-problem')).toHaveCount(1)
  })
})
