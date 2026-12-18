/**
 * E2E : changer la suite d'une réplique sans réponse.
 *
 * Scène (story 20.9 lot C, plus d'inspecteur) : on tire « SUITE → » de START jusqu'au port d'entrée
 * d'une autre carte. Section Graphe de `/` (panneau gardé jusqu'à 20.15) : combobox « Nœud suivant »
 * (`ConnectionTargetSelect`) de `NodeEditorPanel`. Dans les deux cas, l'arête START → cible est dans
 * le store et `nextNode` est relu après l'enregistrement.
 */
import { test, expect, type APIRequestContext, type Page, type Response } from '@playwright/test'

import { triggerGraphSave } from './trigger-graph-save'
import {
  centerOf,
  dragPortTo,
  entryPortOf,
  gotoSceneGraphAndWaitForDocument,
  nextPortOf,
  openDashboardGraphTabAndSelectDocument,
  openLegacyDashboard,
  openNodeEditor,
  sceneCardOf,
  seedCardPositions,
  seedDocumentWithRetry,
  showCardAtFullZoom,
  uniqueE2EDocumentId,
} from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const FIXTURE_PREFIX = 'e2e-connection-dropdown'

/** START sans réponse : son seul port de sortie est « SUITE → », relié à `node-mid`. */
const FIXTURE_DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    { id: 'START', speaker: 'E2E', line: 'Ligne START sans choix', nextNode: 'node-mid', choices: [] },
    { id: 'node-mid', speaker: 'E2E', line: 'Middle', nextNode: 'node-fin', choices: [] },
    { id: 'node-fin', speaker: 'E2E', line: 'Fin.', nextNode: null, choices: [] },
  ],
}

/** Section Graphe de `/` : START sans choix, panneau « Nœud suivant » → `connection-target-next-node`. */
const PANEL_FIXTURE_DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    { id: 'START', speaker: 'E2E', line: 'Ligne START sans choix', nextNode: 'node-mid', choices: [] },
    { id: 'node-mid', speaker: 'E2E', line: 'Middle', nextNode: 'END', choices: [] },
    { id: 'END', speaker: 'E2E', line: 'Fin.', nextNode: null, choices: [] },
  ],
}

/** `node-fin` face à START : les deux cartes tiennent dans la vue à 100 %. */
const CARD_POSITIONS = {
  START: { x: 0, y: 0 },
  'node-fin': { x: 480, y: 0 },
  'node-mid': { x: 480, y: 420 },
}

type StoreEdge = { source: string; target: string }

async function storeEdges(page: Page): Promise<StoreEdge[]> {
  return page.evaluate(() => {
    const api = (window as unknown as {
      __graphStoreE2E?: { getState: () => { edges: Array<{ source: string; target: string }> } }
    }).__graphStoreE2E
    return (api?.getState().edges ?? []).map((e) => ({ source: e.source, target: e.target }))
  })
}

/** Enregistrement explicite (`requestSave`) ; attend le PUT dont START porte `nextNode`. */
async function triggerSave(page: Page, nextNode: string): Promise<Response> {
  const carriesNewTarget = (resp: Response): boolean => {
    const method = resp.request().method()
    const u = resp.url()
    const isDocumentPut = method === 'PUT' && u.includes('/api/v1/documents/') && !u.includes('/layout')
    const isGraphSave = method === 'POST' && /\/api\/v1\/unity-dialogues\/graph\/save(?:-and-write)?$/.test(u)
    if (!isDocumentPut && !isGraphSave) return false
    try {
      const payload = JSON.parse(resp.request().postData() || '{}') as {
        document?: { nodes?: Array<{ id?: string; nextNode?: string }> }
        nodes?: Array<{ id?: string; data?: { nextNode?: string } }>
      }
      return (
        payload.document?.nodes?.find((node) => node.id === 'START')?.nextNode === nextNode ||
        payload.nodes?.find((node) => node.id === 'START')?.data?.nextNode === nextNode
      )
    } catch {
      return false
    }
  }
  const maxAttempts = 4
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const waitSave = page.waitForResponse(carriesNewTarget, { timeout: E2E_MS.savePut })
    await triggerGraphSave(page)
    const resp = await waitSave
    if (resp.status() === 409 && attempt < maxAttempts - 1) {
      await page.waitForTimeout(400)
      continue
    }
    if (!resp.ok()) throw new Error(`Save failed ${resp.status()}: ${await resp.text().catch(() => '')}`)
    return resp
  }
  throw new Error(`Aucune réponse de sauvegarde ne contient START.nextNode=${nextNode}`)
}

async function persistedStart(request: APIRequestContext, fixtureId: string): Promise<{ nextNode?: string }> {
  const res = await request.get(`${API_BASE}/api/v1/documents/${fixtureId}`)
  expect(res.ok(), `GET document failed: ${res.status()}`).toBe(true)
  const body = (await res.json()) as { document?: { nodes?: Array<{ id: string; nextNode?: string }> } }
  return body.document?.nodes?.find((n) => n.id === 'START') ?? {}
}

async function deleteFixture(request: APIRequestContext, fixtureId: string): Promise<void> {
  const res = await request.delete(`${API_BASE}/api/v1/documents/${fixtureId}`)
  if (!res.ok() && res.status() !== 404) {
    const text = await res.text().catch(() => '')
    throw new Error(`Cleanup DELETE failed ${res.status()}: ${text}`)
  }
}

test.describe('Graph — suite d’une réplique sans réponse', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.saveHeavy)
  test.use({ viewport: { width: 1600, height: 950 } })

  test.afterEach(async ({ request }, testInfo) => {
    await deleteFixture(request, uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo))
  })

  test('« SUITE → » de START lâché sur une autre carte : arête START → cible, nextNode relu par GET', async ({
    page,
    request,
  }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, FIXTURE_DOC)
    await seedCardPositions(request, API_BASE, fixtureId, CARD_POSITIONS)
    await gotoSceneGraphAndWaitForDocument(page, fixtureId)
    const start = await showCardAtFullZoom(page, 'START')
    await expect(page.getByTestId('graph-inspector')).toHaveCount(0)
    expect(await storeEdges(page)).toContainEqual({ source: 'START', target: 'node-mid' })

    const target = sceneCardOf(page, 'node-fin')
    await expect(target).toBeVisible()
    await dragPortTo(page, nextPortOf(start), await centerOf(entryPortOf(target)))

    await expect
      .poll(() => storeEdges(page), { timeout: E2E_MS.graphField })
      .toContainEqual({ source: 'START', target: 'node-fin' })
    expect(await storeEdges(page)).not.toContainEqual({ source: 'START', target: 'node-mid' })

    // Laisser finir l’autosave en vol pour que l'attente du PUT explicite ne consomme pas le sien.
    await page.waitForTimeout(600)
    await triggerSave(page, 'node-fin')
    expect(await storeEdges(page)).toContainEqual({ source: 'START', target: 'node-fin' })
    await expect.poll(async () => (await persistedStart(request, fixtureId)).nextNode).toBe('node-fin')
  })

  test('section Graphe de `/` : combobox Nœud suivant MID → Fin (END), edges visibles, nextNode persisté', async ({
    page,
    request,
  }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, PANEL_FIXTURE_DOC)
    // Surface historique : réglage « Ancien éditeur » affiché (story 20.15).
    await openLegacyDashboard(page, 'graph')
    await openDashboardGraphTabAndSelectDocument(page, fixtureId)

    const canvasNodes = page.locator('[data-testid="graph-editor"] .react-flow__viewport .react-flow__node')
    await expect(canvasNodes.first()).toBeVisible({ timeout: E2E_MS.graphCanvas })
    await expect(
      page.locator('[data-testid="graph-editor"] .react-flow__viewport .react-flow__edge')
    ).not.toHaveCount(0)

    await canvasNodes.filter({ hasText: 'Ligne START sans choix' }).first().click()

    // NodeEditorPanel doit être monté pour le flush avant sauvegarde (handleSave → requestFlush).
    await openNodeEditor(page)
    await expect(page.getByTestId('node-editor-line')).toBeVisible({ timeout: E2E_MS.graphField })

    const combobox = page.getByTestId('connection-target-next-node')
    await expect(combobox).toBeVisible({ timeout: E2E_MS.graphField })
    await expect(combobox).toContainText(/Middle|MID/)

    await combobox.click()
    // Liste en portail `document.body` : ne pas scoper sous `data-testid` du trigger.
    await page.getByText('Fin (END)', { exact: true }).click()

    await expect(combobox).toContainText(/Fin \(END\)/)
    await expect(page.locator('.react-flow__edge')).not.toHaveCount(0)
    expect(await storeEdges(page)).toContainEqual({ source: 'START', target: 'END' })

    // Laisser finir l’autosave en vol pour que waitForResponse du Ctrl+S ne consomme pas son PUT.
    await page.waitForTimeout(600)
    const saveResponse = await triggerSave(page, 'END')
    expect(await storeEdges(page)).toContainEqual({ source: 'START', target: 'END' })

    if (saveResponse.url().includes('/save-and-write')) {
      const body = (await saveResponse.json()) as { json_content?: string }
      const parsed = JSON.parse(body.json_content ?? '{}') as { nodes?: Array<{ id: string; nextNode?: string }> }
      expect(parsed.nodes?.find((n) => n.id === 'START')?.nextNode).toBe('END')
    } else {
      expect((await persistedStart(request, fixtureId)).nextNode).toBe('END')
    }
  })
})
