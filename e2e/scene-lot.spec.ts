/**
 * Lot de scène et revue en série (story 20.12, lots B et C), sur client factice : tiroir,
 * lancement, arrivées posées À VALIDER, puis revue (J, K, TAB, correction au clic, G, R) et
 * document relu par GET. Aucun appel LLM (`helpers/sceneLot.ts`).
 */
import { test, expect, type APIRequestContext } from '@playwright/test'

import { gotoSceneGraphAndWaitForDocument, seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { mockSceneLots } from './helpers/sceneLot'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
/** Preuve UI : dossier où poser des captures des étapes de la revue (absent : aucune capture). */
const CAPTURES_DIR = process.env.LOT_CAPTURES_DIR

const FIXTURE_DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      title: 'Ouverture',
      speaker: 'Grish',
      line: 'Vous voilà enfin.',
      choices: [
        { choiceId: 'e2e_a', text: 'Réparez la lame.' },
        { choiceId: 'e2e_b', text: 'Je repasserai.' },
        { choiceId: 'e2e_c', text: 'Combien ?' },
      ],
    },
  ],
}

const LOT_NODES = ['node-lot-a', 'node-lot-b', 'node-lot-c']

async function persistedNodes(request: APIRequestContext, fixtureId: string) {
  const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`)
  expect(res.ok()).toBe(true)
  const { document } = (await res.json()) as {
    document: { nodes: Array<{ id: string; status?: string; line?: string; choices?: Array<{ targetNode?: string }> }> }
  }
  return document.nodes
}

test.describe('Lot de scène — revue en série', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let fixtureId = ''

  test.beforeEach(async ({ request }, testInfo) => {
    fixtureId = uniqueE2EDocumentId('e2e-scene-lot', testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, FIXTURE_DOC)
  })

  test.afterEach(async ({ request }) => {
    const res = await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`)
    if (!res.ok() && res.status() !== 404) {
      throw new Error(`Cleanup DELETE failed ${res.status()}: ${await res.text().catch(() => '')}`)
    }
  })

  test('tiroir, lancement, arrivées À VALIDER, puis J / K / TAB, correction, G et R ; relu par GET', async ({
    page,
    request,
  }) => {
    const capture = async (name: string) => {
      if (CAPTURES_DIR) await page.screenshot({ path: `${CAPTURES_DIR}/${name}.png` })
    }
    const lot = await mockSceneLots(
      page,
      LOT_NODES.map((id, index) => ({
        parent: 'START',
        choiceIndex: index,
        choiceKey: FIXTURE_DOC.nodes[0].choices[index].choiceId,
        node: { id, speaker: 'Grish', line: `Réplique ${index + 1}.`, choices: [{ choiceId: `${id}-r`, text: 'Et ensuite ?' }] },
      })),
    )
    await page.route('**/api/v1/llm-usage/calls/*/option-kept', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
    )

    await gotoSceneGraphAndWaitForDocument(page, fixtureId)
    await page.keyboard.press('Alt+1')
    await expect(page.getByTestId('script-view')).toBeVisible({ timeout: E2E_MS.ui })

    // Tiroir : estimation, lancement, suivi jusqu'au bout.
    await page.keyboard.press('Control+Shift+Enter')
    const drawer = page.getByTestId('scene-lot-drawer')
    await expect(drawer).toBeVisible({ timeout: E2E_MS.ui })
    await drawer.getByTestId('lot-generate').click()
    await expect(page.getByTestId('scene-lot-status')).toHaveAttribute('data-phase', 'done', { timeout: E2E_MS.ui })
    expect(lot.launches[0].slot_keys).toEqual(['START|0|-', 'START|1|-', 'START|2|-'])
    await expect.poll(() => lot.applied.length, { timeout: E2E_MS.ui }).toBe(3)
    await expect(page.getByTestId('scene-lot-status')).toContainText('3 À VALIDER')
    await expect(page.getByTestId('scene-lot-status-review')).toBeVisible()

    // Entrée du tiroir : la revue s'ouvre, le tiroir se ferme.
    await drawer.getByTestId('lot-review').click()
    const review = page.getByTestId('scene-lot-review')
    await expect(review).toBeVisible()
    await expect(drawer).toBeHidden()
    const position = review.getByTestId('lot-review-position')
    await expect(position).toHaveText('01 / 03')
    await expect(review.getByTestId('lot-review-row')).toHaveCount(3)
    await expect(review.getByTestId('lot-review-followed')).toContainText('Réparez la lame.')
    await expect(review.getByTestId('lot-review-arrival')).toContainText('GÉNÉRÉE PAR LE LOT À')
    await capture('lot-review-1-ouverte')

    await page.keyboard.press('j')
    await expect(position).toHaveText('02 / 03')
    await page.keyboard.press('k')
    await expect(position).toHaveText('01 / 03')
    await page.keyboard.press('Tab')
    await expect(position).toHaveText('02 / 03')
    await page.keyboard.press('Shift+Tab')
    await expect(position).toHaveText('01 / 03')

    // Correction au clic, puis ÉCHAP sort du champ sans fermer la revue.
    await review.getByTestId('dialogue-line-read').click()
    const field = review.getByTestId('dialogue-line-field').locator('textarea')
    await expect(field).toBeFocused()
    await page.keyboard.press('End')
    await page.keyboard.type(' Corrigée.')
    await page.keyboard.press('Escape')
    await expect(review).toBeVisible()

    await page.keyboard.press('g')
    await expect(position).toHaveText('02 / 03')
    await expect(review.getByTestId('lot-review-row').nth(0)).toHaveAttribute('data-status', 'accepted')
    await capture('lot-review-2-gardee')
    await page.keyboard.press('r')
    await expect(review.getByTestId('lot-review-row').nth(1)).toHaveAttribute('data-status', 'rejected')
    await expect(position).toHaveText('03 / 03')
    await capture('lot-review-3-rejetee')
    await page.keyboard.press('g')
    const done = review.getByTestId('lot-review-done')
    await expect(done).toContainText('REVUE TERMINÉE')
    await expect(done).toContainText('2 GARDÉES · 1 REJETÉE')
    await capture('lot-review-4-terminee')

    await page.keyboard.press('Escape')
    await expect(review).toBeHidden()
    await expect(page).toHaveURL(/vue=script/)

    await expect
      .poll(async () => {
        const nodes = await persistedNodes(request, fixtureId)
        const byId = new Map(nodes.map((n) => [n.id, n]))
        return [
          byId.get('node-lot-a')?.status,
          byId.get('node-lot-a')?.line,
          byId.has('node-lot-b'),
          // Suite redevenue à écrire : cible ouverte (`END` à l'enregistrement).
          byId.get('START')?.choices?.[1]?.targetNode ?? 'END',
          byId.get('node-lot-c')?.status,
        ]
      }, { timeout: E2E_MS.documentLoad })
      .toEqual(['accepted', 'Réplique 1. Corrigée.', false, 'END', 'accepted'])
  })
})
