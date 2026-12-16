/**
 * E2E : génération des issues d'un test dans l'emplacement à écrire (story 20.11, lots B et D).
 *
 * - « 4 ISSUES · À ÉCRIRE » ouvre l'emplacement de groupe de la réponse testée (consigne commune,
 *   « Générer les issues ») ; CTRL+↵ lance un job par issue vide (`target_outcome` distinct), et les
 *   4 cartes arrivent reliées aux ports d'issue, connexions persistées dans le document.
 * - Un refus de budget (429) au premier job arrête le groupe : rien d'autre ne part, la raison se
 *   dit dans l'emplacement de groupe.
 * - « À ÉCRIRE » d'une ligne d'issue n'écrit que cette issue ; les autres restent à écrire.
 *
 * Stratégie : fixture document avec une réponse testée → jobs diffusés simulés
 * (`helpers/writeSlotJob.ts`) → aucun appel LLM.
 */
import { test, expect, type APIRequestContext } from '@playwright/test'
import {
  uniqueE2EDocumentId,
  seedDocumentWithRetry,
  gotoSceneGraphAndWaitForDocument,
} from './helpers'
import { completeEvent, draftEvent, mockWriteSlotJobs } from './helpers/writeSlotJob'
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

/** Une issue du test : sa valeur de `target_outcome`, le nœud que le job simulé écrit, son lien. */
const OUTCOMES = {
  'critical-failure': { id: 'node-cf', line: 'Échec critique', connection: 'test-critical-failure' },
  failure: { id: 'node-f', line: 'Échec', connection: 'test-failure' },
  success: { id: 'node-s', line: 'Réussite', connection: 'test-success' },
  'critical-success': { id: 'node-cs', line: 'Réussite critique', connection: 'test-critical-success' },
} as const

/** Événements d'un job qui écrit l'issue demandée par sa requête. */
function outcomeJobEvents(request: Record<string, unknown>) {
  const outcome = OUTCOMES[request.target_outcome as keyof typeof OUTCOMES]
  return [
    draftEvent(outcome.line, { tokens: 4 }),
    completeEvent({
      nodes: [{ id: outcome.id, speaker: 'E2E', line: outcome.line }],
      suggested_connections: [
        { from: 'test-node-START-choice-0', to: outcome.id, connection_type: outcome.connection },
      ],
      parent_node_id: 'test-node-START-choice-0',
    }),
  ]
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

  test('« 4 ISSUES · À ÉCRIRE » → emplacement de groupe, CTRL+↵ : 4 jobs, 4 nœuds visibles et connexions persistées dans le document', async ({
    page,
    request,
  }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, FIXTURE_DOC)
    const jobs = await mockWriteSlotJobs(page, { events: (_index, req) => outcomeJobEvents(req) })

    await gotoSceneGraphAndWaitForDocument(page, fixtureId)

    const flowNodes = page.locator('[data-testid="graph-editor"] .react-flow__viewport .react-flow__node')
    const flowEdges = page.locator('[data-testid="graph-editor"] .react-flow__viewport .react-flow__edge')

    await expect(flowNodes.first()).toBeVisible({ timeout: E2E_MS.graphField })
    const nodeCountBeforeGen = await flowNodes.count()
    const edgesBeforeGen = await flowEdges.count()

    const start = page.locator('[data-testid="graph-editor"] .react-flow__node[data-id="START"]')
    await start.getByRole('button', { name: 'Écrire les 4 issues de la réponse 01' }).click()

    const slot = start.getByTestId('card-write-slot')
    await expect(slot).toContainText('4 ISSUES · RÉP. 01', { timeout: E2E_MS.ui })
    await expect(slot.getByRole('button', { name: /Générer les issues/ })).toBeVisible()
    await expect(slot.getByTestId('write-slot-type')).toHaveCount(0)
    await expect(slot.getByTestId('write-slot-estimate')).toContainText('· 4 ISSUES', { timeout: E2E_MS.ui })

    await slot.getByTestId('write-slot-instructions').fill('Chaque issue tourne court.')
    await slot.getByTestId('write-slot-instructions').press('Control+Enter')

    await expect.poll(() => jobs.requests.length, { timeout: E2E_MS.graphCanvas }).toBe(4)
    expect(jobs.requests.map((r) => r.target_outcome).sort()).toEqual(Object.keys(OUTCOMES).sort())
    for (const req of jobs.requests) {
      expect(req).toMatchObject({ parent_node_id: 'START', target_choice_index: 0 })
      expect(String(req.user_instructions)).toContain('Chaque issue tourne court.')
    }
    await expect(page.getByTestId('ai-generation-outcomes')).toHaveCount(0)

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

  test('« 4 ISSUES » refusé par le budget (429) : un seul POST part, la raison est dite dans l’emplacement de groupe', async ({
    page,
    request,
  }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, FIXTURE_DOC)
    const reason = 'Quota mensuel dépassé pour ce test E2E.'
    const jobs = await mockWriteSlotJobs(page, {
      events: (_index, req) => outcomeJobEvents(req),
      reject: { status: 429, body: { error: { code: 'QUOTA_EXCEEDED', message: reason } } },
    })

    await gotoSceneGraphAndWaitForDocument(page, fixtureId)
    const start = page.locator('[data-testid="graph-editor"] .react-flow__node[data-id="START"]')
    await start.getByRole('button', { name: 'Écrire les 4 issues de la réponse 01' }).click()
    const slot = start.getByTestId('card-write-slot')
    await expect(slot).toContainText('4 ISSUES · RÉP. 01', { timeout: E2E_MS.ui })
    await slot.getByTestId('write-slot-instructions').press('Control+Enter')

    await expect(slot.getByTestId('write-slot-blocked')).toContainText(reason, { timeout: E2E_MS.graphField })
    // Laisse aux jobs suivants, s'il y en avait, le temps de partir.
    await page.waitForTimeout(E2E_MS.viewSettle)
    expect(jobs.requests).toHaveLength(1)
    expect(jobs.jobIds).toHaveLength(0)
    // Rien n'a été écrit : le groupe est toujours au repos, les 4 issues restent à écrire.
    await expect(slot).toHaveAttribute('data-slot-status', 'rest')
    expect((await persistedNodes(request, fixtureId)).length).toBe(FIXTURE_DOC.nodes.length)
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

    // Emplacement à écrire : job diffusé simulé, aucun appel LLM.
    const jobs = await mockWriteSlotJobs(page, {
      events: () => [
        draftEvent('Échec', { tokens: 4 }),
        completeEvent({
          nodes: [{ id: 'node-f', speaker: 'E2E', line: 'Échec seul' }],
          suggested_connections: [
            { from: 'test-node-START-choice-0', to: 'node-f', connection_type: 'test-failure' },
          ],
          parent_node_id: 'test-node-START-choice-0',
        }),
      ],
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

    await expect.poll(() => jobs.requests.length, { timeout: E2E_MS.graphCanvas }).toBe(1)
    expect(jobs.requests[0]).toMatchObject({ target_choice_index: 0, target_outcome: 'failure' })
    expect(String(jobs.requests[0].user_instructions)).toContain('Il échoue de peu.')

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
