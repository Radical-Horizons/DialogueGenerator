/**
 * E2E Story 6.7 — A/B tester templates (UI + mocks réseau, sans LLM réel) : l'arbre d'un essai se
 * lit dans la fenêtre, et « Garder comme scène » en fait une vraie scène du serveur.
 */
import { test, expect } from '@playwright/test'

import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'

/** Forme d'un arbre d'essai (`DialogueTreeExpansionService`) : sans titre, réponses à `choiceId`. */
const TREE = {
  schemaVersion: '1.2.0',
  nodes: [
    {
      id: 'START',
      speaker: 'Grish',
      line: '*Il lève la tête de son enclume.* Qui va là ?',
      choices: [
        { choiceId: 'c-1', text: 'Un ami.', targetNode: 'node-ami' },
        { choiceId: 'c-2', text: 'Le bousculer.', test: 'Corps+Force:12', testSuccessNode: 'node-recule', testFailureNode: 'node-tient' },
      ],
    },
    { id: 'node-ami', speaker: 'Grish', line: 'Alors entre, et ferme derrière toi.', choices: [{ choiceId: 'c-3', text: 'Merci.' }] },
    { id: 'node-recule', speaker: 'Grish', line: 'Il recule d’un pas.', choices: [] },
    { id: 'node-tient', speaker: 'Grish', line: 'Il ne bouge pas d’un pouce.', choices: [] },
  ],
}

test.describe('Templates — A/B tester [6.7]', { tag: '@smoke' }, () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  test('lance un essai, lit un arbre dans la fenêtre, le garde comme scène', async ({ page, request }) => {
    const result = {
      testId: 'e2e-ab-1',
      status: 'completed',
      current: 2,
      total: 2,
      createdAt: '2026-08-16T10:00:00Z',
      templateAId: 'tpl-a',
      templateBId: 'tpl-b',
      templateAName: 'Alpha E2E',
      templateBName: 'Beta E2E',
      generationsPerTemplate: 1,
      maxDepth: 1,
      parentTestId: null,
      winnerTemplateId: 'tpl-a',
      scoreVarianceNote: 'Variance ±1',
      generations: [
        {
          id: 'gen-1',
          templateId: 'tpl-a',
          templateName: 'Alpha E2E',
          index: 0,
          overallScore: 8,
          criteria: [],
          costEur: 0,
          durationMs: 1,
          thumb: null,
          error: null,
          document: TREE,
        },
      ],
      totals: {
        templateA: {
          meanOverall: 8,
          scoredCount: 1,
          totalCostEur: 0,
          totalDurationMs: 1,
          thumbsUp: 0,
          thumbsDown: 0,
        },
        templateB: {
          meanOverall: 5,
          scoredCount: 1,
          totalCostEur: 0,
          totalDurationMs: 1,
          thumbsUp: 0,
          thumbsDown: 0,
        },
      },
      error: null,
    }

    await page.route('**/api/v1/templates/ab-test**', async (route) => {
      const request = route.request()
      const url = request.url()
      const method = request.method()
      if (method === 'GET' && url.endsWith('/ab-test')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([]),
        })
        return
      }
      if (method === 'POST' && url.endsWith('/ab-test')) {
        await route.fulfill({
          status: 202,
          contentType: 'application/json',
          body: JSON.stringify({
            testId: 'e2e-ab-1',
            status: 'queued',
            current: 0,
            total: 2,
          }),
        })
        return
      }
      if (method === 'GET' && url.includes('/ab-test/e2e-ab-1')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(result),
        })
        return
      }
      if (method === 'PATCH' && url.includes('/feedback')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ...result,
            generations: [{ ...result.generations[0], thumb: 'up' }],
          }),
        })
        return
      }
      await route.continue()
    })

    // Les templates se gèrent dans Profils › Templates (le catalogue de `PresetSelector` en mode gestion).
    await page.goto('/profils?section=templates')
    await expect(page.getByTestId('templates-section')).toBeVisible({ timeout: E2E_MS.ui })


    await page.getByTestId('ab-test-open-btn').click()
    await expect(page.getByTestId('template-ab-test-modal')).toBeVisible({
      timeout: E2E_MS.short,
    })
    await expect(page.getByTestId('ab-test-history-empty')).toBeVisible()

    const templateA = page.getByTestId('ab-test-template-a')
    const templateB = page.getByTestId('ab-test-template-b')
    const optionA = await templateA.locator('option').nth(1).getAttribute('value')
    const optionB = await templateB.locator('option').nth(2).getAttribute('value')
    if (optionA) {
      await templateA.selectOption(optionA)
    }
    if (optionB) {
      await templateB.selectOption(optionB)
    }
    await page.getByTestId('ab-test-n').fill('1')
    await page.getByTestId('ab-test-launch-btn').click()
    await expect(page.getByTestId('ab-test-winner')).toContainText(/Alpha E2E|Égalité|gagnant/i, {
      timeout: E2E_MS.short,
    })
    await expect(page.getByTestId('ab-test-score-bar').first()).toBeVisible()
    await page.getByTestId('ab-test-thumb-up-gen-1').click()

    await page.getByTestId('ab-test-read-gen-1').click()
    const tree = page.getByTestId('ab-tree-reader-gen-1')
    await expect(tree.getByText('Alors entre, et ferme derrière toi.')).toBeVisible()
    await expect(tree.getByTestId('ab-tree-ending')).toHaveText('RÉPONSE 01 · SUITE À ÉCRIRE')
    await tree.getByRole('button', { name: /^Réponse 02 · Le bousculer/ }).click()
    await expect(tree.getByText('Il recule d’un pas.')).toBeVisible()
    await tree.getByRole('button', { name: 'ÉCHEC' }).click()
    await expect(tree.getByText('Il ne bouge pas d’un pouce.')).toBeVisible()
    await expect(tree.getByText('Il recule d’un pas.')).toBeHidden()

    await page.getByTestId('ab-test-keep-gen-1').click()
    await expect(page).toHaveURL(/\/scene\?scene=scene_[0-9a-f]{8}/, { timeout: E2E_MS.graphLoad })
    const sceneId = new URL(page.url()).searchParams.get('scene') as string
    try {
      const stored = await (await request.get(`${API_BASE}/api/v1/documents/${sceneId}`)).json()
      expect(stored.document.title).toBe('Alpha E2E #1')
      expect(stored.document.nodes.map((node: { id: string }) => node.id)).toEqual(TREE.nodes.map((node) => node.id))
      await expect(page.getByTestId('template-ab-test-modal')).toBeHidden()
      await expect(page.getByText('Alors entre, et ferme derrière toi.').first()).toBeVisible({ timeout: E2E_MS.graphLoad })
    } finally {
      await request.delete(`${API_BASE}/api/v1/documents/${sceneId}`)
    }
  })
})
