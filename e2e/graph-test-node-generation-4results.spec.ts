/**
 * E2E : génération des issues d'un test → les 4 nœuds sont connectés au choix parent.
 *
 * Dans la scène (story 20.8), « À ÉCRIRE » ouvre le panneau de génération, réponse déjà choisie,
 * qui annonce combien d'issues il écrira. Les 4 cartes arrivent reliées aux ports d'issue, et les
 * connexions sont persistées dans le document (choice.test*Node).
 *
 * Lot B (story 20.8) : « À ÉCRIRE » d'une ligne d'issue n'écrit que cette issue ; les autres
 * restent à écrire. Depuis la story 20.11 lot B, elle ouvre l'emplacement à écrire à droite de la
 * carte (consigne, CTRL+↵, génération diffusée) ; « 4 ISSUES » garde le panneau.
 *
 * Stratégie : fixture document avec choix ayant un test → mock de l’API generate-node (et du job
 * diffusé, flux SSE simulé) → aucun appel LLM.
 */
import { test, expect, type APIRequestContext } from '@playwright/test'
import {
  uniqueE2EDocumentId,
  seedDocumentWithRetry,
  gotoSceneGraphAndWaitForDocument,
} from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const FIXTURE_PREFIX = 'e2e-testnode-gen'

const FIXTURE_DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      speaker: 'E2E',
      line: 'Fixture TestNode génération',
      choices: [
        {
          text: 'Tenter de convaincre',
          choiceId: 'c0',
          test: 'Raison+Diplomatie:8',
        },
      ],
    },
    { id: 'END', speaker: 'E2E', line: 'Fin.', nextNode: null, choices: [] },
  ],
}

const MOCK_GENERATE_RESPONSE = {
  nodes: [
    { id: 'node-cf', speaker: 'E2E', line: 'Échec critique' },
    { id: 'node-f', speaker: 'E2E', line: 'Échec' },
    { id: 'node-s', speaker: 'E2E', line: 'Réussite' },
    { id: 'node-cs', speaker: 'E2E', line: 'Réussite critique' },
  ],
  suggested_connections: [
    { from: 'test-node-START-choice-0', to: 'node-cf', connection_type: 'test-critical-failure' },
    { from: 'test-node-START-choice-0', to: 'node-f', connection_type: 'test-failure' },
    { from: 'test-node-START-choice-0', to: 'node-s', connection_type: 'test-success' },
    { from: 'test-node-START-choice-0', to: 'node-cs', connection_type: 'test-critical-success' },
  ],
  parent_node_id: 'test-node-START-choice-0',
}

function expectStartChoiceTestConnections(nodes: Array<Record<string, unknown>>): void {
  const startNode = nodes.find((n) => n.id === 'START') as { choices?: Array<Record<string, unknown>> } | undefined
  expect(startNode?.choices?.length).toBeGreaterThanOrEqual(1)
  const choice0 = startNode?.choices?.[0]
  expect(choice0?.testCriticalFailureNode).toBe('node-cf')
  expect(choice0?.testFailureNode).toBe('node-f')
  expect(choice0?.testSuccessNode).toBe('node-s')
  expect(choice0?.testCriticalSuccessNode).toBe('node-cs')
}

/** L'autosave écrit seul : on lit ce que le serveur a gardé. */
async function persistedNodes(
  request: APIRequestContext,
  fixtureId: string
): Promise<Array<Record<string, unknown>>> {
  const res = await request.get(`${API_BASE}/api/v1/documents/${fixtureId}`)
  expect(res.ok()).toBe(true)
  const { document } = (await res.json()) as { document: { nodes: Array<Record<string, unknown>> } }
  return document.nodes
}

async function deleteFixture(
  request: APIRequestContext,
  fixtureId: string
): Promise<void> {
  const res = await request.delete(`${API_BASE}/api/v1/documents/${fixtureId}`)
  if (!res.ok() && res.status() !== 404) {
    const text = await res.text().catch(() => '')
    throw new Error(`Cleanup DELETE failed ${res.status()}: ${text}`)
  }
}

test.describe('Génération des issues d’un test - 4 résultats connectés (UI)', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  test.afterEach(async ({ request }, testInfo) => {
    await deleteFixture(request, uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo))
  })

  test('« À ÉCRIRE » → panneau, réponse choisie → 4 nœuds visibles et connexions persistées dans le document', async ({
    page,
    request,
  }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, FIXTURE_DOC)

    await page.route('**/api/v1/unity-dialogues/graph/generate-node', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_GENERATE_RESPONSE),
      })
    })

    await gotoSceneGraphAndWaitForDocument(page, fixtureId)

    const flowNodes = page.locator('[data-testid="graph-editor"] .react-flow__viewport .react-flow__node')
    const flowEdges = page.locator('[data-testid="graph-editor"] .react-flow__viewport .react-flow__edge')

    await expect(flowNodes.first()).toBeVisible({ timeout: E2E_MS.graphField })
    const nodeCountBeforeGen = await flowNodes.count()

    const start = page.locator('[data-testid="graph-editor"] .react-flow__node[data-id="START"]')
    const edgesBeforeGen = await flowEdges.count()
    await start.getByTestId('text-card-to-write').click()
    const panel = page.getByTestId('ai-generation-outcomes')
    await expect(panel).toContainText('4 issues à écrire', { timeout: E2E_MS.ui })

    const generateResponsePromise = page.waitForResponse(
      (resp) =>
        resp.url().includes('/api/v1/unity-dialogues/graph/generate-node') &&
        resp.request().method() === 'POST' &&
        resp.status() === 200,
      { timeout: E2E_MS.graphCanvas }
    )

    await page.getByRole('button', { name: 'Générer : Tenter de convaincre' }).click()
    await generateResponsePromise

    // Après génération, la vue se pose sur un seul nœud et `onlyRenderVisibleElements` ne rend que
    // les cartes visibles ; un ajustement demandé par le store renonce (graph_editor.md) : on passe
    // par React Flow.
    const fitAllCards = () =>
      page.evaluate(() => {
        const api = (
          window as unknown as {
            __graphViewStoreE2E?: { getState: () => { reactFlowInstance: { fitView: () => void } | null } }
          }
        ).__graphViewStoreE2E
        api?.getState().reactFlowInstance?.fitView()
      })

    // Les ids DOM peuvent différer des ids logiques mockés — on valide sur le nombre de nœuds ajoutés.
    // L'app recentre elle-même sur le nœud généré (~400 ms) : un fit demandé avant la fin de ce
    // recentrage est écrasé, on le redemande jusqu'à ce qu'il l'emporte.
    await expect
      .poll(
        async () => {
          await fitAllCards()
          return flowNodes.count()
        },
        { timeout: E2E_MS.pollNodes },
      )
      .toBeGreaterThanOrEqual(nodeCountBeforeGen + 4)

    await expect
      .poll(async () => flowEdges.count(), { timeout: E2E_MS.pollEdges })
      .toBeGreaterThanOrEqual(edgesBeforeGen + 4)

    await expect(page.locator('[data-testid="graph-editor"] .react-flow__node[data-id^="test-node-"]')).toHaveCount(0)

    await expect
      .poll(async () => (await persistedNodes(request, fixtureId)).length, { timeout: E2E_MS.documentLoad })
      .toBe(FIXTURE_DOC.nodes.length + 4)
    expectStartChoiceTestConnections(await persistedNodes(request, fixtureId))
  })

  test('« À ÉCRIRE » sur la ligne ÉCHEC, réussite déjà écrite : 1 issue générée, les autres restent à écrire', async ({
    page,
    request,
  }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    const startNode = FIXTURE_DOC.nodes[0]
    await seedDocumentWithRetry(request, API_BASE, fixtureId, {
      ...FIXTURE_DOC,
      nodes: [
        { ...startNode, choices: [{ ...startNode.choices[0], testSuccessNode: 'node-written' }] },
        { id: 'node-written', speaker: 'E2E', line: 'Réussite déjà écrite.', choices: [] },
        FIXTURE_DOC.nodes[1],
      ],
    })

    // Emplacement à écrire (story 20.11 lot B) : job diffusé simulé, aucun appel LLM.
    const requests: Array<Record<string, unknown>> = []
    const jobId = 'job-e2e-outcome'
    await page.route('**/api/v1/unity-dialogues/graph/generate-node/jobs', async (route) => {
      requests.push(route.request().postDataJSON() as Record<string, unknown>)
      await route.fulfill({
        status: 202,
        contentType: 'application/json',
        body: JSON.stringify({
          job_id: jobId,
          stream_url: `/api/v1/unity-dialogues/graph/generate-node/jobs/${jobId}/stream`,
          status: 'running',
        }),
      })
    })
    const sse = (payload: Record<string, unknown>, id: number) => `id: ${id}\ndata: ${JSON.stringify(payload)}\n\n`
    await page.route(`**/api/v1/unity-dialogues/graph/generate-node/jobs/${jobId}/stream**`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body:
          sse({ type: 'draft', draft: { title: '', line: 'Échec', choices: [] }, cost_engaged_usd: 0, received_tokens: 4 }, 0) +
          sse(
            {
              type: 'complete',
              cost_usd: 0,
              received_tokens: 12,
              result: {
                nodes: [{ id: 'node-f', speaker: 'E2E', line: 'Échec seul' }],
                suggested_connections: [
                  { from: 'test-node-START-choice-0', to: 'node-f', connection_type: 'test-failure' },
                ],
                parent_node_id: 'test-node-START-choice-0',
              },
            },
            1
          ),
      })
    })

    await gotoSceneGraphAndWaitForDocument(page, fixtureId)
    const start = page.locator('[data-testid="graph-editor"] .react-flow__node[data-id="START"]')
    await expect(start.getByTestId('text-card-to-write')).toHaveCount(3, { timeout: E2E_MS.graphField })

    await start.getByRole('button', { name: 'Écrire l’issue Échec de la réponse 01' }).click()
    const slot = start.getByTestId('card-write-slot')
    await expect(slot).toContainText('ÉCHEC · RÉP. 01', { timeout: E2E_MS.ui })
    await expect(page.getByTestId('ai-generation-outcomes')).toHaveCount(0)
    await slot.getByTestId('write-slot-instructions').fill('Il échoue de peu.')
    await slot.getByTestId('write-slot-instructions').press('Control+Enter')

    await expect.poll(() => requests.length, { timeout: E2E_MS.graphCanvas }).toBe(1)
    expect(requests[0]).toMatchObject({ target_choice_index: 0, target_outcome: 'failure' })
    expect(String(requests[0].user_instructions)).toContain('Il échoue de peu.')

    await expect
      .poll(
        async () => {
          const choice = ((await persistedNodes(request, fixtureId)).find((n) => n.id === 'START') as {
            choices: Array<Record<string, unknown>>
          }).choices[0]
          return typeof choice.testFailureNode === 'string' && choice.testFailureNode !== 'END'
        },
        { timeout: E2E_MS.documentLoad }
      )
      .toBe(true)
    const choice = ((await persistedNodes(request, fixtureId)).find((n) => n.id === 'START') as {
      choices: Array<Record<string, unknown>>
    }).choices[0]
    expect(choice.testSuccessNode).toBe('node-written')
    for (const field of ['testCriticalFailureNode', 'testCriticalSuccessNode']) {
      expect([undefined, null, 'END']).toContain(choice[field])
    }
    // La vue s'est posée sur la carte générée : on revient sur START à 100 % (palier « écrire »,
    // le seul qui montre les lignes d'issue), redemandé tant que le recentrage de l'app l'emporte.
    await expect
      .poll(
        async () => {
          await page.evaluate(() => {
            const api = (
              window as unknown as {
                __graphViewStoreE2E?: {
                  getState: () => {
                    reactFlowInstance: {
                      fitView: (options: { nodes: Array<{ id: string }>; minZoom: number; maxZoom: number }) => void
                    } | null
                  }
                }
              }
            ).__graphViewStoreE2E
            api?.getState().reactFlowInstance?.fitView({ nodes: [{ id: 'START' }], minZoom: 1, maxZoom: 1 })
          })
          return start.getByTestId('text-card-to-write').count()
        },
        { timeout: E2E_MS.pollNodes }
      )
      .toBe(2)
  })
})
