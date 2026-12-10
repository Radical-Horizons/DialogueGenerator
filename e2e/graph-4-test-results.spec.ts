/**
 * Tests E2E pour les tests avec 4 résultats (Story 0.10), dans la scène depuis la story 20.8 :
 * les issues partent de la réponse, sans barre de test.
 *
 * - AC#1 : un choix portant un test porte ses issues ; rien d'écrit, une seule ligne « 4 ISSUES »
 * - AC#3 : une issue se relie en tirant son port, les 4 connexions sont persistées
 * - AC#4 : rétrocompatibilité — un ancien dialogue à 2 résultats se charge avec 4 sorties
 * - Une issue à `END` s'affiche « À ÉCRIRE » et survit à l'enregistrement
 * - Un lien lointain s'arrête dans la gouttière, sur un bouton qui centre sa cible
 *
 * AC#2 (export puis import) n'est pas couvert ici : il n'existe pas d'import, l'export est couvert par
 * `graph-small-dialogue-unity-export.spec.ts` et la génération des 4 nœuds par
 * `graph-test-node-generation-4results.spec.ts`. Aucun appel LLM.
 */
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test'

import { gotoSceneGraphAndWaitForDocument, seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const FIXTURE_PREFIX = 'e2e-graph-4-results'
const OUTCOMES = ['critical-failure', 'failure', 'success', 'critical-success'] as const

const resultNode = (id: string, title: string, choices: Array<Record<string, unknown>> = []) => ({
  id,
  title,
  speaker: 'E2E',
  line: `${title}.`,
  choices,
})

function fixture(results: Record<string, string>) {
  return {
    schemaVersion: '1.1.0',
    nodes: [
      {
        id: 'START',
        title: 'Le seuil',
        speaker: 'E2E',
        line: 'Un test à quatre issues.',
        choices: [{ choiceId: 'c0', text: 'Tenter de convaincre', test: 'Raison+Diplomatie:8', ...results }],
      },
      resultNode('node-cf', 'Échec critique'),
      resultNode('node-f', 'Échec simple'),
      resultNode('node-s', 'Réussite simple', [{ choiceId: 's0', text: 'Recommencer', targetNode: 'START' }]),
      resultNode('node-cs', 'Réussite critique'),
      resultNode('node-alt', 'Issue alternative'),
    ],
  }
}

/** Positions des cartes : `node-alt` face à l'ouverture, pour l'atteindre d'un geste à 100 %. */
const CARD_POSITIONS = {
  START: { x: 0, y: 0 },
  'node-alt': { x: 480, y: 0 },
  'node-cf': { x: 480, y: 400 },
  'node-f': { x: 480, y: 800 },
  'node-s': { x: 480, y: 1200 },
  'node-cs': { x: 480, y: 1600 },
}

const FOUR_RESULTS = {
  testCriticalFailureNode: 'node-cf',
  testFailureNode: 'node-f',
  testSuccessNode: 'node-s',
  testCriticalSuccessNode: 'node-cs',
}

async function seedCardPositions(request: APIRequestContext, fixtureId: string): Promise<void> {
  let revision = 1
  for (let attempt = 0; attempt < 8; attempt++) {
    const res = await request.put(`${API_BASE}/api/v1/documents/${fixtureId}/layout`, {
      data: { layout: { nodes: {}, nodesLR: CARD_POSITIONS }, revision },
    })
    if (res.ok()) return
    if (res.status() !== 409) throw new Error(`Seed layout ${res.status()}: ${await res.text()}`)
    revision = ((await res.json().catch(() => ({}))) as { revision?: number }).revision ?? revision + 1
  }
  throw new Error(`Seed layout: trop de conflits pour ${fixtureId}`)
}

async function deleteFixture(request: APIRequestContext, fixtureId: string): Promise<void> {
  const res = await request.delete(`${API_BASE}/api/v1/documents/${fixtureId}`)
  if (!res.ok() && res.status() !== 404) {
    throw new Error(`Cleanup DELETE failed ${res.status()}: ${await res.text().catch(() => '')}`)
  }
}

async function persistedChoice(request: APIRequestContext, fixtureId: string): Promise<Record<string, unknown>> {
  const res = await request.get(`${API_BASE}/api/v1/documents/${fixtureId}`)
  expect(res.ok()).toBe(true)
  const { document } = (await res.json()) as {
    document: { nodes: Array<{ id: string; choices?: Array<Record<string, unknown>> }> }
  }
  return document.nodes.find((n) => n.id === 'START')?.choices?.[0] ?? {}
}

const cardOf = (page: Page, id: string): Locator =>
  page.locator(`[data-testid="graph-editor"] .react-flow__node[data-id="${id}"]`)

/** Coin haut gauche de la carte à 100 % : palier « écrire ». */
async function showAtFullZoom(page: Page, nodeId: string): Promise<void> {
  // Le premier ajustement du canvas peut passer après le nôtre : on le repose jusqu'à ce qu'il tienne.
  await expect(async () => {
    await placeAtFullZoom(page, nodeId)
    await page.waitForTimeout(E2E_MS.viewSettle)
    await expect(page.getByTestId('graph-zoom-level')).toHaveText('100 % · ÉCRIRE', { timeout: 500 })
  }).toPass({ timeout: E2E_MS.ui })
  await expect(cardOf(page, nodeId).locator('[data-card="text"]')).toHaveAttribute('data-tier', 'write')
}

async function placeAtFullZoom(page: Page, nodeId: string): Promise<void> {
  await page.evaluate((id) => {
    type Flow = {
      getNode: (id: string) => { position: { x: number; y: number } } | undefined
      setViewport: (viewport: { x: number; y: number; zoom: number }) => void
    }
    const api = (window as unknown as {
      __graphViewStoreE2E?: { getState: () => { reactFlowInstance: Flow | null } }
    }).__graphViewStoreE2E
    const flow = api?.getState().reactFlowInstance
    const node = flow?.getNode(id)
    if (!flow || !node) throw new Error(`Carte absente du canvas : ${id}`)
    flow.setViewport({ x: 40 - node.position.x, y: 40 - node.position.y, zoom: 1 })
  }, nodeId)
}

async function openScene(
  page: Page,
  request: APIRequestContext,
  fixtureId: string,
  results: Record<string, string>
): Promise<Locator> {
  await seedDocumentWithRetry(request, API_BASE, fixtureId, fixture(results))
  await seedCardPositions(request, fixtureId)
  await gotoSceneGraphAndWaitForDocument(page, fixtureId)
  await expect(cardOf(page, 'START')).toBeVisible({ timeout: E2E_MS.graphField })
  await showAtFullZoom(page, 'START')
  await expect(page.locator('[data-testid="graph-editor"] .react-flow__node[data-id^="test-node-"]')).toHaveCount(0)
  return cardOf(page, 'START')
}

async function center(locator: Locator): Promise<{ x: number; y: number }> {
  const box = await locator.boundingBox()
  if (!box) throw new Error('Élément sans boîte')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function dragPortTo(page: Page, port: Locator, target: { x: number; y: number }): Promise<void> {
  const from = await center(port)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 30, from.y - 10, { steps: 4 })
  await page.mouse.move(target.x, target.y, { steps: 12 })
  await page.mouse.up()
}

test.describe('Graph 4 Test Results (Stories 0.10, 20.8)', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)
  test.use({ viewport: { width: 1600, height: 950 } })

  test.afterEach(async ({ request }, testInfo) => {
    await deleteFixture(request, uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo))
  })

  test('AC#1: un choix avec test porte ses 4 issues ; « 4 ISSUES » demande laquelle relier', async ({
    page,
    request,
  }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    const start = await openScene(page, request, fixtureId, {})
    await expect(start.getByTestId('text-card-outcomes-empty')).toHaveText('4 ISSUES · À ÉCRIRE')

    const alternative = await center(cardOf(page, 'node-alt').getByTestId('text-card-header'))
    await dragPortTo(page, start.locator('[data-handleid="choice:c0"]'), alternative)
    await page
      .getByRole('dialog', { name: 'Quelle issue du test relier ?' })
      .getByRole('button', { name: 'Réussite', exact: true })
      .click()

    for (const outcome of OUTCOMES) {
      await expect(start.locator(`[data-handleid="choice:c0:${outcome}"]`)).toHaveCount(1)
    }
    await expect(
      page.locator('.react-flow__edge[data-testid="rf__edge-test-node-START-choice-0-success-node-alt"] path').first()
    ).toBeVisible()
    await expect
      .poll(async () => (await persistedChoice(request, fixtureId)).testSuccessNode, { timeout: E2E_MS.graphField })
      .toBe('node-alt')
  })

  test('AC#3: une issue se relie depuis son port et les 4 connexions sont persistées', async ({
    page,
    request,
  }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    const start = await openScene(page, request, fixtureId, FOUR_RESULTS)
    await expect(start.locator('[data-testid="text-card-outcome"][data-written="true"]')).toHaveText([
      'É. CRIT',
      'ÉCHEC',
      'RÉUSSITE',
      'R. CRIT',
    ])

    const alternative = await center(cardOf(page, 'node-alt').getByTestId('text-card-header'))
    await dragPortTo(page, start.locator('[data-handleid="choice:c0:critical-failure"]'), alternative)

    await expect
      .poll(async () => (await persistedChoice(request, fixtureId)).testCriticalFailureNode, {
        timeout: E2E_MS.graphField,
      })
      .toBe('node-alt')
    const choice = await persistedChoice(request, fixtureId)
    expect(choice.testFailureNode).toBe('node-f')
    expect(choice.testSuccessNode).toBe('node-s')
    expect(choice.testCriticalSuccessNode).toBe('node-cs')
  })

  test('AC#4: un dialogue à 2 résultats se charge avec 4 sorties ; une issue à END est conservée', async ({
    page,
    request,
  }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    const start = await openScene(page, request, fixtureId, {
      testFailureNode: 'node-f',
      testSuccessNode: 'node-s',
      testCriticalSuccessNode: 'END',
    })
    for (const outcome of OUTCOMES) {
      await expect(start.locator(`[data-handleid="choice:c0:${outcome}"]`)).toHaveCount(1)
    }
    const written = (outcome: string) => start.locator(`[data-testid="text-card-outcome"][data-outcome="${outcome}"]`)
    await expect(written('failure')).toHaveText('ÉCHEC')
    await expect(written('success')).toHaveText('RÉUSSITE')
    await expect(written('critical-failure')).toContainText('À ÉCRIRE')
    await expect(written('critical-success')).toContainText('À ÉCRIRE')

    const alternative = await center(cardOf(page, 'node-alt').getByTestId('text-card-header'))
    await dragPortTo(page, start.locator('[data-handleid="choice:c0:critical-failure"]'), alternative)
    await expect
      .poll(() => persistedChoice(request, fixtureId), { timeout: E2E_MS.graphField })
      .toMatchObject({
        testCriticalFailureNode: 'node-alt',
        testFailureNode: 'node-f',
        testSuccessNode: 'node-s',
        testCriticalSuccessNode: 'END',
      })
  })

  test('lien lointain : le bout de gouttière nomme la carte et la centre', async ({ page, request }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    await openScene(page, request, fixtureId, FOUR_RESULTS)
    await showAtFullZoom(page, 'node-s')
    const gutter = page.getByRole('button', { name: 'Aller à la carte Le seuil' })
    await expect(gutter).toHaveText('→ Le seuil')
    await gutter.click()
    await expect(cardOf(page, 'START')).toHaveClass(/selected/, { timeout: E2E_MS.ui })
    await expect(cardOf(page, 'START')).toBeInViewport()
  })
})
