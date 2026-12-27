/**
 * Réécrire une sélection (story 20.13) dans le Script, sur routes factices : CTRL+K sur une plage
 * du champ, carte de consigne et estimation, trois propositions, diff dans le texte rendu, TAB
 * accepte (document relu par GET), CTRL+Z rend l'original, ÉCHAP refuse. Aucun appel LLM.
 */
import { test, expect, type APIRequestContext } from '@playwright/test'

import { gotoSceneGraphAndWaitForDocument, seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
/** Preuve UI : dossier où poser des captures (absent : aucune capture). */
const CAPTURES_DIR = process.env.REWRITE_CAPTURES_DIR

const LINE = "Ha. *Il pose la lime.* Vous ne cédez pas la toile, Maîtresse, vous la confiez à quelqu'un."
const SPAN = 'pas la toile'
const START = LINE.indexOf(SPAN)

const FIXTURE_DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      title: 'Ouverture',
      speaker: 'Grish',
      line: LINE,
      choices: [{ choiceId: 'e2e_a', text: 'Je la garde.' }],
    },
  ],
}

async function persistedLine(request: APIRequestContext, fixtureId: string): Promise<string> {
  const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`)
  expect(res.ok()).toBe(true)
  const { document } = (await res.json()) as { document: { nodes: Array<{ id: string; line?: string }> } }
  return document.nodes.find((n) => n.id === 'START')?.line ?? ''
}

test.describe('Réécrire une sélection', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let fixtureId = ''

  test.beforeEach(async ({ request }, testInfo) => {
    fixtureId = uniqueE2EDocumentId('e2e-scene-rewrite', testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, FIXTURE_DOC)
  })

  test.afterEach(async ({ request }) => {
    const res = await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`)
    if (!res.ok() && res.status() !== 404) {
      throw new Error(`Cleanup DELETE failed ${res.status()}: ${await res.text().catch(() => '')}`)
    }
  })

  test('CTRL+K, consigne, diff 1/3, TAB accepte, CTRL+Z, ÉCHAP refuse', async ({ page, request }) => {
    const capture = async (name: string) => {
      if (CAPTURES_DIR) await page.screenshot({ path: `${CAPTURES_DIR}/${name}.png` })
    }
    const launches: Array<Record<string, unknown>> = []
    await page.route('**/api/v1/unity-dialogues/graph/rewrite-span/estimate', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          prompt_tokens: 2100,
          completion_tokens: 200,
          estimated_cost_usd: 0.0054,
          estimated_cost_eur: 0.005,
          model_id: 'gpt-6.2-sol',
        }),
      }),
    )
    await page.route('**/api/v1/unity-dialogues/graph/rewrite-span', (route) => {
      launches.push(route.request().postDataJSON() as Record<string, unknown>)
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          variants: ['rien', 'rien du tout', 'aucune toile'],
          call_id: 'call-e2e',
          cost_usd: 0.0033,
          cost_eur: 0.003,
          model_id: 'gpt-6.2-sol',
        }),
      })
    })

    await gotoSceneGraphAndWaitForDocument(page, fixtureId)
    await page.keyboard.press('Alt+1')
    const script = page.getByTestId('script-view')
    await expect(script).toBeVisible({ timeout: E2E_MS.ui })

    // Sélection dans le champ ouvert, puis CTRL+K.
    const read = script.getByTestId('dialogue-line-read').first()
    await read.click()
    const field = script.getByTestId('dialogue-line-field').first().locator('textarea')
    await expect(field).toBeFocused()
    await field.evaluate((el, [s, e]) => (el as HTMLTextAreaElement).setSelectionRange(s, e), [START, START + SPAN.length])
    await page.keyboard.press('Control+k')

    const card = page.getByRole('dialog', { name: 'Réécrire la sélection' })
    await expect(card).toBeVisible({ timeout: E2E_MS.ui })
    await expect(page.getByRole('dialog', { name: 'Chercher, aller à, demander' })).toHaveCount(0)
    await expect(field).toHaveCount(0)
    await expect(script.locator('[data-rewrite="range"]')).toHaveText(SPAN)
    await expect(card.getByTestId('rewrite-estimate')).toContainText('TOKENS')
    await expect(card.getByTestId('rewrite-estimate')).toContainText('↵ LANCER')
    await card.getByRole('textbox', { name: 'Consigne de réécriture' }).fill('plus sec')
    await capture('rewrite-1-consigne')

    await page.keyboard.press('Enter')
    await expect(card.getByTestId('rewrite-index')).toHaveText('1/3', { timeout: E2E_MS.ui })
    expect(launches[0]).toMatchObject({ dialogue_id: fixtureId, node_id: 'START', field: 'line', start: START, end: START + SPAN.length, instruction: 'plus sec' })
    await expect(script.locator('del[data-rewrite="del"]')).toHaveText(SPAN)
    await expect(script.locator('ins[data-rewrite="ins"]')).toHaveText('rien')
    await expect(page.getByTestId('script-thread-keys')).toContainText('TAB · ACCEPTER LA RÉÉCRITURE')
    await capture('rewrite-2-diff')

    await page.keyboard.press('Tab')
    await expect(page.getByRole('status').filter({ hasText: 'PASSAGE REMPLACÉ · CTRL+Z ANNULE' })).toBeVisible()
    await expect(script.locator('[data-rewrite="accepted"]')).toHaveText('rien')
    await expect.poll(() => persistedLine(request, fixtureId), { timeout: E2E_MS.ui }).toBe(LINE.replace(SPAN, 'rien'))
    await capture('rewrite-3-acceptee')

    await page.keyboard.press('Control+z')
    await expect(card.getByTestId('rewrite-index')).toHaveText('1/3')
    await expect.poll(() => persistedLine(request, fixtureId), { timeout: E2E_MS.ui }).toBe(LINE)

    await page.keyboard.press('Escape')
    await expect(page.getByRole('status').filter({ hasText: 'PROPOSITION REFUSÉE · CTRL+Z LA RÉAFFICHE' })).toBeVisible()
    await expect(script.getByTestId('dialogue-line-read').first()).toContainText('pas la toile')

    // Pied affiché, TAB depuis le titre rouvre la réplique : le champ se voit et reçoit la frappe.
    await script.getByTestId('dialogue-title-read').first().click()
    await page.keyboard.press('Tab')
    await expect(page.getByTestId('rewrite-done')).toHaveCount(0)
    await expect(field).toBeFocused()
    await page.keyboard.type(' Non.')
    await expect.poll(() => persistedLine(request, fixtureId), { timeout: E2E_MS.ui }).toBe(`${LINE} Non.`)
    await capture('rewrite-4-rouvert-par-tab')
  })
})
