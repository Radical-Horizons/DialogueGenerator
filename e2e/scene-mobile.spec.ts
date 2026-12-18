/**
 * Story 20.18 lot A : la scène au téléphone (375 px, board `Mobile`).
 *
 * - En-tête : ‹ « Toutes les scènes », titre, recherche et ⋯ « Plus d'actions », cibles de 44 px.
 * - Script : réponses de 44 px ; la réplique s'écrit dans le bloc (enregistrée au document).
 * - Emplacement à écrire : « Générer la suite » pleine largeur, l'estimation en euros visible
 *   dans le bouton AVANT tout appel, puis la génération (client factice, aucun appel LLM).
 * - Graphe : lecture seule (« GRAPHE · LECTURE AU TÉLÉPHONE »), ni glisser ni champ ni « + Réponse ».
 *
 * L'estimation est servie par une route factice : sans clé (`OPENAI_API_KEY=`), le serveur répond
 * avec ses propres chiffres, que la spec n'a pas à connaître.
 */
import { test, expect, type APIRequestContext } from '@playwright/test'

import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { completeEvent, mockWriteSlotJobs, singleNodeResult } from './helpers/writeSlotJob'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const PREFIX = 'e2e-scene-mobile'
const TOUCH = 44
const GENERATED_ID = 'node-mobile-e2e'
const GENERATED_LINE = 'Grish repose son marteau. « Montre-moi ça. »'
const WRITTEN_LINE = '*Il lève les yeux.* Encore toi, au téléphone.'

const FIXTURE_DOC = {
  schemaVersion: '1.1.0',
  title: 'Forgeron mobile',
  nodes: [
    {
      id: 'START',
      speaker: 'Grish',
      line: 'Ah. Une présence.',
      choices: [{ choiceId: 'c-ask', text: 'Répare ma lame.' }],
    },
  ],
}

async function readNodes(request: APIRequestContext, id: string) {
  const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  expect(res.ok()).toBe(true)
  return ((await res.json()) as { document: { nodes: Array<Record<string, unknown>> } }).document.nodes
}

test.describe('Scène au téléphone (story 20.18 lot A)', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true })

  test.afterEach(async ({ request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  })

  test('écrire dans le Script, estimation en € avant « Générer la suite », graphe en lecture', async ({
    page,
    request,
  }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, FIXTURE_DOC)

    let estimates = 0
    await page.route('**/api/v1/unity-dialogues/graph/estimate-cost', async (route) => {
      estimates += 1
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          prompt_tokens: 12_000,
          completion_tokens: 500,
          estimated_cost_eur: 0.05,
          provider: 'openai',
          model_id: 'gpt-6.2-sol',
        }),
      })
    })
    const jobs = await mockWriteSlotJobs(page, {
      events: () => [
        completeEvent(singleNodeResult('START', { id: GENERATED_ID, speaker: 'Grish', line: GENERATED_LINE }, { choiceIndex: 0 })),
      ],
    })

    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=script`)
    const opening = page.getByRole('article', { name: /Réplique .* de Grish/ }).first()
    await expect(opening).toBeVisible({ timeout: E2E_MS.documentLoad })

    // En-tête du board `Mobile` : ‹, titre, recherche, ⋯ ; toutes les cibles à 44 px.
    const header = page.getByTestId('scene-header')
    await expect(header).toHaveAttribute('data-phone', 'true')
    for (const target of [
      header.getByRole('link', { name: 'Toutes les scènes' }),
      header.getByTestId('scene-header-search'),
      header.getByRole('button', { name: "Plus d'actions" }),
    ]) {
      const box = await target.boundingBox()
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(TOUCH)
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(TOUCH)
    }

    // Réponses et « + Réponse » : 44 px.
    for (const button of await opening.getByRole('button', { name: /^Suivre la réponse \d\d$/ }).all()) {
      expect((await button.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(TOUCH)
    }
    expect((await opening.getByTestId('script-add-choice').boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(TOUCH)

    // Écrire la réplique dans le bloc : enregistrée au document, sans bouton.
    await opening.getByTestId('dialogue-line-read').click()
    const field = opening.getByRole('textbox').first()
    await expect(field).toBeFocused()
    await field.fill(WRITTEN_LINE)
    await field.press('Escape')
    await expect
      .poll(async () => (await readNodes(request, id)).find((node) => node.id === 'START')?.line, {
        timeout: E2E_MS.savePut,
      })
      .toBe(WRITTEN_LINE)

    // Emplacement : l'estimation en euros se lit dans le bouton avant tout appel de génération.
    const slot = page.getByRole('region', { name: 'Suite à écrire' })
    await expect(slot.getByText('SUITE DE LA RÉPONSE 01 — À ÉCRIRE')).toBeVisible()
    const generate = slot.getByTestId('write-slot-generate')
    await expect(generate.getByTestId('write-slot-estimate')).toHaveText(/≈ 12.500 TOKENS · ≈ 0,05.€/, {
      timeout: E2E_MS.ui,
    })
    expect(estimates).toBeGreaterThan(0)
    expect(jobs.requests).toHaveLength(0)
    await expect(generate).not.toContainText('CTRL+↵')
    const slotBox = await slot.boundingBox()
    const generateBox = await generate.boundingBox()
    expect(generateBox?.height ?? 0).toBeGreaterThanOrEqual(TOUCH)
    // Pleine largeur : le bouton occupe la largeur intérieure de l'emplacement.
    expect((generateBox?.width ?? 0) / (slotBox?.width ?? 1)).toBeGreaterThan(0.85)
    for (const testId of ['write-slot-instructions', 'write-slot-type']) {
      expect((await slot.getByTestId(testId).boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(TOUCH)
    }

    await generate.click()
    // Le graphe masqué porte aussi la carte : on lit le bloc du Script.
    await expect(
      page.getByRole('article').getByTestId('dialogue-line-read').filter({ hasText: GENERATED_LINE }),
    ).toBeVisible({ timeout: E2E_MS.graphField })
    expect(jobs.requests).toHaveLength(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
    // Barre d'état de 44 px : chaque bouton tient dans l'écran, « ? » compris.
    const footer = page.getByRole('contentinfo', { name: 'État de la scène' })
    expect((await footer.boundingBox())?.height ?? 0).toBe(TOUCH)
    for (const button of await footer.getByRole('button').all()) {
      const box = await button.boundingBox()
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(TOUCH)
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(375)
    }

    // Graphe : en lecture, la barre d'état le dit ; aucune carte ne se glisse ni ne s'écrit.
    await page.getByRole('navigation', { name: 'Vue de la scène' }).getByRole('button', { name: 'GRAPHE' }).click()
    await expect(page).toHaveURL(/vue=graphe/)
    await expect(page.getByTestId('scene-graph-phone-notice')).toHaveText('GRAPHE · LECTURE AU TÉLÉPHONE')
    // La vue suit la dernière réplique lue : on prend la carte rendue, quelle qu'elle soit.
    const card = page.locator('.react-flow__node').first()
    await expect(card).toBeVisible({ timeout: E2E_MS.graphLoad })
    await expect(page.locator('.react-flow__node.draggable')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Auto-layout/ })).toBeDisabled()
    await page.getByTestId('btn-actions-dropdown').click()
    await expect(page.getByRole('menuitem', { name: 'Nouveau nœud' })).toBeDisabled()
    await page.getByTestId('btn-actions-dropdown').click()
    await expect(page.getByRole('menuitem', { name: 'Nouveau nœud' })).toHaveCount(0)
    await expect(page.getByTestId('text-card-add-choice')).toHaveCount(0)
    await card.getByTestId('text-card-header').click()
    await expect(page.locator('.react-flow textarea')).toHaveCount(0)
    await expect(page.getByRole('menu')).toHaveCount(0)

    // Le document n'a reçu que la réplique écrite et la suite générée.
    await expect
      .poll(async () => (await readNodes(request, id)).map((node) => node.id).sort(), { timeout: E2E_MS.savePut })
      .toEqual(['START', GENERATED_ID])
  })
})
