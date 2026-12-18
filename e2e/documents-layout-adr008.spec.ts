/**
 * ADR-008 E2E : édition, liens, duplication et glisser, relus par l'API.
 * Story 16.6 (AC: 2) ; depuis la story 20.9 lot C, tout se fait dans la scène (la carte, ses
 * ports, son menu, ses popovers : plus d'inspecteur). Seule la lecture seule du panneau de la
 * section Graphe de `/` reste testée là, tant que ce panneau existe (retrait en 20.15).
 *
 * Stratégie : chaque test seed la fixture via API, interagit via le navigateur,
 * puis vérifie la persistance via API (GET du document ou du layout).
 */
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { triggerGraphSave } from './trigger-graph-save'
import {
  centerOf,
  dragPortTo,
  gotoSceneGraphAndWaitForDocument,
  openDashboardGraphTabAndSelectDocument,
  openLegacyDashboard,
  openNodeEditor,
  sceneCardOf,
  seedCardPositions,
  showCardAtFullZoom,
  uniqueE2EDocumentId,
} from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const FIXTURE_PREFIX = 'e2e-adr008'

/** Une réponse sans test ni cible (« Go ») et une seconde carte pour la recevoir. */
const FIXTURE_DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      speaker: 'E2E',
      line: 'Fixture ADR-008',
      choices: [{ text: 'Go', choiceId: 'choice-start-0', targetNode: null }],
    },
    { id: 'node-fin', speaker: 'E2E', line: 'Fin.', nextNode: null, choices: [] },
  ],
}

/** `node-fin` face à START : les deux cartes tiennent dans la vue à 100 %. */
const CARD_POSITIONS = {
  START: { x: 0, y: 0 },
  'node-fin': { x: 480, y: 0 },
}

type PersistedNode = { id: string; speaker?: string; title?: string; choices?: Array<Record<string, unknown>> }

// ── Helpers ────────────────────────────────────────────────────────────────

async function seedFixture(request: APIRequestContext, fixtureId: string): Promise<void> {
  let revision = 1
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await request.put(`${API_BASE}/api/v1/documents/${fixtureId}`, {
      data: { document: FIXTURE_DOC, revision },
    })
    if (res.ok()) return
    if (res.status() === 409) {
      const body = (await res.json().catch(() => ({}))) as { revision?: number }
      revision = body.revision ?? revision + 1
      continue
    }
    const text = await res.text().catch(() => '')
    throw new Error(`Seed failed ${res.status()}: ${text}`)
  }
}

/** Scène, vue Graphe, START à 100 % : cartes posées côte à côte avant l'ouverture. */
async function openSceneAtStart(page: Page, request: APIRequestContext, fixtureId: string) {
  await seedFixture(request, fixtureId)
  await seedCardPositions(request, API_BASE, fixtureId, CARD_POSITIONS)
  await gotoSceneGraphAndWaitForDocument(page, fixtureId)
  const start = await showCardAtFullZoom(page, 'START')
  await expect(page.getByTestId('graph-inspector')).toHaveCount(0)
  return start
}

/**
 * Déclenche la sauvegarde via `graphViewStore.requestSave()` (même chemin que flush → useDialogueLoader).
 * On évite Ctrl+S car le focus peut être capturé par un <input>.
 */
async function triggerSave(page: Page): Promise<void> {
  const waitSave = page.waitForRequest(
    (request) =>
      (request.method() === 'POST' &&
        /\/api\/v1\/unity-dialogues\/graph\/save(?:-and-write)?$/.test(request.url())) ||
      (request.method() === 'PUT' &&
        request.url().includes('/api/v1/documents/') &&
        !request.url().includes('/layout')),
    { timeout: E2E_MS.graphCanvas }
  )
  await triggerGraphSave(page)
  const request = await waitSave
  const resp = await request.response()
  if (!resp) {
    throw new Error(`Save request ended without response: ${request.url()}`)
  }
  if (!resp.ok()) {
    const body = await resp.text().catch(() => '')
    throw new Error(`Save failed ${resp.status()}: ${body}`)
  }
}

/** Document persisté (GET `/api/v1/documents/{id}`). */
async function persistedNodes(request: APIRequestContext, fixtureId: string): Promise<PersistedNode[]> {
  const res = await request.get(`${API_BASE}/api/v1/documents/${fixtureId}`)
  expect(res.ok(), `GET documents/${fixtureId} échoué: ${res.status()}`).toBe(true)
  const body = (await res.json()) as { document?: { nodes?: PersistedNode[] } }
  return body.document?.nodes ?? []
}

async function persistedStartChoice(request: APIRequestContext, fixtureId: string): Promise<Record<string, unknown>> {
  return (await persistedNodes(request, fixtureId)).find((n) => n.id === 'START')?.choices?.[0] ?? {}
}

async function persistedCardPosition(
  request: APIRequestContext,
  fixtureId: string,
  nodeId: string,
): Promise<{ x: number; y: number } | undefined> {
  const res = await request.get(`${API_BASE}/api/v1/documents/${fixtureId}/layout`)
  const layout = ((await res.json()) as { layout?: { nodesLR?: Record<string, { x: number; y: number }> } }).layout
  return layout?.nodesLR?.[nodeId]
}

async function storeDialogueNodeIds(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const api = (window as unknown as {
      __graphStoreE2E?: { getState: () => { nodes: Array<{ id: string; type?: string }> } }
    }).__graphStoreE2E
    return (api?.getState().nodes ?? []).filter((n) => n.type === 'dialogueNode').map((n) => n.id)
  })
}

async function deleteFixture(request: APIRequestContext, fixtureId: string): Promise<void> {
  const res = await request.delete(`${API_BASE}/api/v1/documents/${fixtureId}`)
  if (!res.ok() && res.status() !== 404) {
    const text = await res.text().catch(() => '')
    throw new Error(`Cleanup DELETE failed ${res.status()}: ${text}`)
  }
}

// ── Tests ──────────────────────────────────────────────────────────────────

test.describe('ADR-008 E2E (Story 16.6)', () => {
  test.describe.configure({ mode: 'serial' })
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)
  test.use({ viewport: { width: 1600, height: 950 } })

  test.afterEach(async ({ request }, testInfo) => {
    await deleteFixture(request, uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo))
  })

  // ── Test 0 : validation API uniquement (pas de browser) ─────────────────
  test('API: fixture seedée et loadGraph retourne des nœuds', async ({ request }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    const fixtureFilename = `${fixtureId}.json`
    await seedFixture(request, fixtureId)

    const listRes = await request.get(`${API_BASE}/api/v1/unity-dialogues`)
    expect(listRes.ok()).toBe(true)
    const list = (await listRes.json()) as { dialogues?: Array<{ filename: string }> }
    expect(list.dialogues?.some((d) => d.filename === fixtureFilename)).toBe(true)

    const readRes = await request.get(`${API_BASE}/api/v1/unity-dialogues/${fixtureFilename}`)
    expect(readRes.ok()).toBe(true)
    const { json_content } = (await readRes.json()) as { json_content: string }

    const loadRes = await request.post(`${API_BASE}/api/v1/unity-dialogues/graph/load`, {
      data: { json_content },
    })
    expect(loadRes.ok()).toBe(true)
    const graph = (await loadRes.json()) as { nodes?: unknown[] }
    expect((graph.nodes ?? []).length).toBeGreaterThanOrEqual(1)
  })

  // ── Task 2.1 : mécaniques d'une réponse, dans la scène ──────────────────
  test('influence d’une réponse posée par son popover, relue par GET (Task 2.1)', async ({
    page,
    request,
  }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    const start = await openSceneAtStart(page, request, fixtureId)

    const add = start.getByRole('button', { name: 'Ajouter une mécanique' })
    await add.click()
    const popover = page.getByRole('dialog', { name: 'Mécaniques de la réponse' })
    await expect(popover).toBeVisible()
    await popover.getByRole('button', { name: 'Ajouter : Influence' }).click()
    await popover.getByRole('spinbutton', { name: 'Influence' }).fill('2')
    await expect(start.getByRole('button', { name: 'Influence +2' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(popover).toHaveCount(0)
    await expect(add).toBeFocused()

    await expect
      .poll(() => persistedStartChoice(request, fixtureId), { timeout: E2E_MS.savePut })
      .toMatchObject({ choiceId: 'choice-start-0', text: 'Go', influenceDelta: 2 })
    const persistedStart = (await persistedNodes(request, fixtureId)).find((n) => n.id === 'START')
    expect(persistedStart).toMatchObject({ speaker: 'E2E' })
    expect(persistedStart).not.toHaveProperty('title')
  })

  // ── Task 2.1 bis : lecture seule du panneau (réglage « Ancien éditeur », 20.15) ───
  test('section Graphe de `/` : influence écrite dans le panneau, relue par GET ; réplique, locuteur, titre et réponses en lecture seule', async ({
    page,
    request,
  }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    await seedFixture(request, fixtureId)
    // Surface historique : réglage « Ancien éditeur » affiché (story 20.15).
    await openLegacyDashboard(page, 'graph')
    await openDashboardGraphTabAndSelectDocument(page, fixtureId)
    await expect(page.locator('[data-testid="graph-node-content"]').first()).toBeVisible({ timeout: E2E_MS.graphLoad })

    await page.locator('[data-testid="graph-editor"] .react-flow__node[data-id="START"]').click()
    await openNodeEditor(page)

    // Un champ que le panneau écrit encore : l'UI doit refléter immédiatement la nouvelle valeur.
    const influence = page.locator('input[name="choices.0.influenceDelta"]')
    await influence.fill('2')
    await expect(influence).toHaveValue('2', { timeout: E2E_MS.control })
    await influence.press('Tab')

    // Stories 18.5b et 18.7 : réplique, locuteur et titre s'écrivent dans la scène ; le panneau
    // les montre en lecture seule.
    await expect(page.getByTestId('node-editor-speaker')).toHaveText('E2E')
    await expect(page.getByTestId('node-editor-title')).toHaveText('Sans titre')
    await expect(page.locator('input[name="speaker"], input[name="title"]')).toHaveCount(0)
    await expect(page.getByTestId('node-editor-line')).toHaveAttribute('aria-readonly', 'true')
    await expect(page.getByTestId('node-editor-write-in-scene')).toHaveAttribute(
      'href',
      `/scene?${new URLSearchParams({ scene: fixtureId, vue: 'script' })}`,
    )

    // Story 18.6 : le texte des réponses aussi (la fixture a une réponse « Go »).
    await expect(page.getByTestId('choice-text-0')).toHaveAttribute('aria-readonly', 'true')
    await expect(page.getByTestId('choice-text-0')).toHaveText('Go')
    await expect(page.locator('textarea[name="choices.0.text"]')).toHaveCount(0)

    // Panneau monté : l'enregistrement explicite attend son flush, puis le PUT réussit.
    await triggerSave(page)
    const start = (await persistedNodes(request, fixtureId)).find((n) => n.id === 'START')
    expect(start).toMatchObject({ speaker: 'E2E', choices: [{ text: 'Go', influenceDelta: 2 }] })
    expect(start).not.toHaveProperty('title')
  })

  // ── Task 2.2 : relier une réponse depuis son port ───────────────────────
  test('réponse sans test reliée à une carte par son port → relue par GET (Task 2.2)', async ({
    page,
    request,
  }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    const start = await openSceneAtStart(page, request, fixtureId)
    const target = sceneCardOf(page, 'node-fin')
    await expect(target).toBeVisible()

    await dragPortTo(
      page,
      start.locator('[data-handleid="choice:choice-start-0"]'),
      await centerOf(target.getByTestId('text-card-header')),
    )

    await expect
      .poll(() => persistedStartChoice(request, fixtureId), { timeout: E2E_MS.savePut })
      .toMatchObject({ choiceId: 'choice-start-0', text: 'Go', targetNode: 'node-fin' })
    await expect(page.locator('[data-testid="graph-editor"] .react-flow__edge')).toHaveCount(1)
  })

  // ── Task 2.3 : dupliquer depuis le menu de la carte ─────────────────────
  test('« Dupliquer » du menu de la carte → nouveaux IDs uniques, relus par GET (Task 2.3)', async ({
    page,
    request,
  }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    const start = await openSceneAtStart(page, request, fixtureId)
    const before = await storeDialogueNodeIds(page)
    expect(before.sort()).toEqual(['START', 'node-fin'])

    await start.getByTestId('text-card-header').click({ button: 'right' })
    await page.getByRole('menu', { name: 'Actions sur le nœud' }).getByRole('menuitem', { name: 'Dupliquer' }).click()

    await expect.poll(() => storeDialogueNodeIds(page)).toHaveLength(3)
    await expect
      .poll(async () => (await persistedNodes(request, fixtureId)).length, { timeout: E2E_MS.savePut })
      .toBe(3)
    const ids = (await persistedNodes(request, fixtureId)).map((n) => n.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toEqual(expect.arrayContaining(['START', 'node-fin']))
  })

  // ── Task 2.4 : glisser une carte par son en-tête → layout persisté ──────
  test('glisser l’en-tête d’une carte → position relue par GET sous nodesLR (Task 2.4)', async ({
    page,
    request,
  }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    const start = await openSceneAtStart(page, request, fixtureId)
    expect(await persistedCardPosition(request, fixtureId, 'START')).toEqual(CARD_POSITIONS.START)

    const header = await start.getByTestId('text-card-header').boundingBox()
    expect(header).toBeTruthy()
    const from = { x: header!.x + 40, y: header!.y + header!.height / 2 }
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(from.x + 200, from.y + 120, { steps: 12 })
    await page.mouse.up()

    await expect
      .poll(async () => (await persistedCardPosition(request, fixtureId, 'START'))?.y ?? 0, {
        timeout: E2E_MS.savePut,
      })
      .toBeGreaterThan(CARD_POSITIONS.START.y + 60)
    const moved = await persistedCardPosition(request, fixtureId, 'START')
    expect(moved!.x).toBeGreaterThan(CARD_POSITIONS.START.x + 100)
  })
})
