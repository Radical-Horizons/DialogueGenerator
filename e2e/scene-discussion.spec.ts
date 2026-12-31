/**
 * Discussion avec l'IA (story 20.21) sur client factice : « Pourquoi ? » du bloc du Script, tiroir
 * à son premier état (diff, estimation), une question à CTRL+↵, champ verrouillé pendant le tour,
 * réponse et coût, ÉCHAP qui rend le focus ; « Pourquoi ? » grisé sur une réplique écrite à la main.
 * Aucun appel LLM (`helpers/discussion.ts`).
 */
import { test, expect } from '@playwright/test'

import { gotoSceneGraphAndWaitForDocument, seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { mockDiscussion } from './helpers/discussion'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
/** Preuve UI : dossier où poser des captures (absent : aucune capture). */
const CAPTURES_DIR = process.env.DISCUSSION_CAPTURES_DIR

const FIXTURE_DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      title: 'Ouverture',
      speaker: 'Grish',
      line: '*Il pose l’outil.* Je répare toute la caravane, Maîtresse.',
      choices: [{ choiceId: 'e2e_a', text: 'Et la lame ?', targetNode: 'node-main' }],
    },
    { id: 'node-main', title: 'À la main', speaker: 'Grish', line: 'Écrit à la main.', choices: [] },
  ],
}

test.describe('Discussion avec l’IA', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let fixtureId = ''

  test.beforeEach(async ({ request }, testInfo) => {
    fixtureId = uniqueE2EDocumentId('e2e-scene-discussion', testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, FIXTURE_DOC)
  })

  test.afterEach(async ({ request }) => {
    const res = await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`)
    if (!res.ok() && res.status() !== 404) {
      throw new Error(`Cleanup DELETE failed ${res.status()}: ${await res.text().catch(() => '')}`)
    }
  })

  test('« Pourquoi ? » ouvre le tiroir ; question à CTRL+↵, champ verrouillé, réponse ; ÉCHAP rend le focus', async ({
    page,
  }) => {
    // Cadrées sur le tiroir : la preuve visuelle porte sur la nouveauté, pas sur l'écran entier.
    const capture = async (name: string) => {
      if (CAPTURES_DIR) await page.getByTestId('scene-discussion-drawer').screenshot({ path: `${CAPTURES_DIR}/${name}.png` })
    }
    const mock = await mockDiscussion(page, {
      dialogueId: fixtureId,
      generatedNodes: ['START'],
      outputLine: '*Il pose l’outil.* Je répare la caravane.',
      answer: 'La fiche de Grish parle de son métier : j’ai gardé le vocabulaire de l’atelier.',
      answerCostUsd: 0.004,
    })
    await page.setViewportSize({ width: 1440, height: 900 })
    await gotoSceneGraphAndWaitForDocument(page, fixtureId)
    await page.keyboard.press('Alt+1')
    await expect(page.getByTestId('script-view')).toBeVisible({ timeout: E2E_MS.ui })

    const opening = page.getByRole('article', { name: /Réplique Ouverture de Grish/ })
    const why = opening.getByTestId('why-button')
    await expect(why).toHaveAttribute('data-why', 'on', { timeout: E2E_MS.ui })

    // Réplique écrite à la main : grisé, la raison au clic (rendue hors du bloc), aucun tiroir.
    const manual = page.getByRole('article', { name: /Réplique À la main de Grish/ })
    const manualWhy = manual.getByTestId('why-button')
    await expect(manualWhy).toHaveAttribute('aria-disabled', 'true')
    // `aria-disabled` : Playwright le tient pour inactif, le clic reste celui de l'auteur.
    await manualWhy.click({ force: true })
    await expect(page.getByTestId('inactive-reason')).toContainText('AUCUNE GÉNÉRATION RATTACHÉE')
    await expect(page.getByTestId('scene-discussion-drawer')).toHaveCount(0)

    await why.click()
    const drawer = page.getByTestId('scene-discussion-drawer')
    await expect(drawer).toBeVisible()
    await expect(drawer.getByRole('heading', { name: 'Pourquoi cette réplique ?' })).toBeVisible()
    await expect(drawer.getByTestId('discussion-diff-counts')).toContainText('MOTS DEPUIS')
    await expect(drawer.getByTestId('line-diff')).toBeVisible()
    await expect(drawer.getByTestId('discussion-count')).toHaveText('0 / 40 MESSAGES')
    await expect(drawer.getByTestId('discussion-cost')).toContainText('TOKENS')
    const field = drawer.getByTestId('discussion-field')
    await expect(field).toBeFocused()
    await capture('discussion-1-premier')

    await field.fill('Pourquoi « Maîtresse » ?')
    await page.keyboard.press('Control+Enter')
    await expect(drawer.getByTestId('discussion-pending')).toBeVisible()
    await expect(field).toHaveAttribute('readonly', '')
    await expect(drawer.getByTestId('discussion-answer')).toContainText('vocabulaire de l’atelier', { timeout: E2E_MS.ui })
    await expect(drawer.getByTestId('discussion-question')).toContainText('Pourquoi « Maîtresse » ?')
    await expect(drawer.getByTestId('discussion-answer')).toContainText('0,0037 €')
    await expect(drawer.getByTestId('discussion-count')).toHaveText('2 / 40 MESSAGES')
    await expect(field).not.toHaveAttribute('readonly', '')
    expect(mock.questions).toEqual(['Pourquoi « Maîtresse » ?'])
    expect(mock.calls).toContain('POST /preview')
    await capture('discussion-2-conversation')

    await page.keyboard.press('Escape')
    await expect(drawer).toHaveCount(0)
    await expect(why).toBeFocused()
    await expect(why.getByTestId('why-count')).toHaveText('◆ 1')
  })
  test('l’intention déclarée à la génération ouvre le tiroir, avant la réplique générée', async ({ page }) => {
    await mockDiscussion(page, {
      dialogueId: fixtureId,
      generatedNodes: ['START'],
      outputLine: '*Il pose l’outil.* Je répare la caravane.',
      answer: 'Réponse.',
      answerCostUsd: 0.004,
      intention: 'Grish se met au service de la Maîtresse : la réplique pose sa loyauté avant la question de la lame.',
    })
    await page.setViewportSize({ width: 1440, height: 900 })
    await gotoSceneGraphAndWaitForDocument(page, fixtureId)
    await page.keyboard.press('Alt+1')
    const why = page.getByRole('article', { name: /Réplique Ouverture de Grish/ }).getByTestId('why-button')
    await expect(why).toHaveAttribute('data-why', 'on', { timeout: E2E_MS.ui })
    await why.click()
    const drawer = page.getByTestId('scene-discussion-drawer')
    const intention = drawer.getByTestId('discussion-intention')
    await expect(intention).toContainText('INTENTION DÉCLARÉE À LA GÉNÉRATION')
    await expect(intention).toContainText('pose sa loyauté')
    const order = await drawer.evaluate((root) => {
      const a = root.querySelector('[data-testid="discussion-intention"]')
      const b = root.querySelector('[data-testid="line-diff"]')
      return a && b ? a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING : 0
    })
    expect(order).toBeTruthy()
    if (CAPTURES_DIR) await drawer.screenshot({ path: `${CAPTURES_DIR}/discussion-intention.png` })
  })
})
