/**
 * Tests E2E pour accept/reject nodes (Story 1.4, repris en 20.11 lot D).
 *
 * - AC#1: Boutons Accept/Reject visibles au survol pour nœuds pending (« Garder » / « Rejeter »
 *   au pied de la carte, story 20.7)
 * - AC#2: Accept change le statut à "accepted" et sauvegarde
 * - AC#3: Reject supprime le nœud et affiche toast
 * - AC#5: Session recovery pour nœuds pending
 *
 * Le nœud pending vient de l'emplacement à écrire (Actions ▾ › « Générer une réplique », CTRL+↵) : le job
 * diffusé est simulé (`helpers/writeSlotJob.ts`), aucun appel LLM ne part.
 */
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'

import { gotoSceneGraphAndWaitForDocument, seedDocumentWithRetry, showCardAtFullZoom, uniqueE2EDocumentId } from './helpers'
import { completeEvent, draftEvent, mockWriteSlotJobs, singleNodeResult } from './helpers/writeSlotJob'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'
import { toastText } from './helpers/toast'

// 127.0.0.1 pour éviter résolution IPv6 (::1) qui peut donner ECONNREFUSED si l'API n'écoute qu'en IPv4
const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const FIXTURE_PREFIX = 'e2e-accept-reject'
const GENERATED_ID = 'node-pending-e2e'

const FIXTURE_DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      speaker: 'E2E',
      line: 'Racine avec une réponse libre.',
      choices: [{ choiceId: 'e2e_free', text: 'Réponse libre' }],
    },
  ],
}

test.describe('Graph Node Accept/Reject (Story 1.4)', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let fixtureId = ''

  test.beforeEach(async ({ page, request }, testInfo) => {
    fixtureId = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, FIXTURE_DOC)
    await mockWriteSlotJobs(page, {
      events: (_index, req) => [
        draftEvent('Réponse générée E2E', { tokens: 6 }),
        completeEvent(
          singleNodeResult(
            String(req.parent_node_id),
            { id: GENERATED_ID, line: 'Réponse générée E2E' },
            { choiceIndex: typeof req.target_choice_index === 'number' ? req.target_choice_index : null },
          ),
        ),
      ],
    })
  })

  test.afterEach(async ({ request }) => {
    const res = await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`)
    if (!res.ok() && res.status() !== 404) {
      throw new Error(`Cleanup DELETE failed ${res.status()}: ${await res.text().catch(() => '')}`)
    }
  })

  /**
   * Nœuds du canvas, visibles ou non. Compter `.react-flow__node` ne marche pas :
   * `onlyRenderVisibleElements` ne rend que ceux du viewport, et le focus du nœud généré
   * zoome dessus — une fois rejeté, les autres sont hors champ.
   */
  const canvasNodeCount = (page: Page): Promise<number> =>
    page.evaluate(() => {
      const graphView = (
        globalThis as unknown as {
          __graphViewStoreE2E?: {
            getState: () => { reactFlowInstance: { getNodes: () => unknown[] } | null }
          }
        }
      ).__graphViewStoreE2E
      const instance = graphView?.getState().reactFlowInstance
      if (!instance) {
        throw new Error('window.__graphViewStoreE2E absent — lancer Vite en dev pour les E2E.')
      }
      return instance.getNodes().length
    })

  const pendingNodes = (page: Page) => page.locator('.react-flow__node:has([data-status="pending"])')

  const openScene = async (page: Page) => {
    await gotoSceneGraphAndWaitForDocument(page, fixtureId)
    await expect(page.locator('.react-flow__node').first()).toBeVisible({ timeout: E2E_MS.graphFlow })
  }

  /** Actions ▾ › « Générer une réplique » sur START, CTRL+↵ dans l'emplacement : un nœud pending arrive. */
  const generatePendingNode = async (page: Page) => {
    const card = await showCardAtFullZoom(page, 'START')
    await card.getByTestId('text-card-header').click()
    await page.getByTestId('btn-actions-dropdown').click()
    await page.getByRole('menuitem', { name: /Générer une réplique/i }).click()
    const slot = card.getByTestId('card-write-slot')
    await expect(slot).toBeVisible({ timeout: E2E_MS.control })
    await slot.getByTestId('write-slot-instructions').fill('Réponds brièvement pour ce test E2E.')
    await slot.getByTestId('write-slot-instructions').press('Control+Enter')
    await expect(pendingNodes(page).first()).toBeVisible({ timeout: E2E_MS.graphFlow })
  }

  test('AC#1: accept/reject buttons visible on hover for pending nodes', async ({ page }) => {
    await openScene(page)
    await generatePendingNode(page)
    const pendingNode = pendingNodes(page).first()
    await expect(pendingNode).toBeVisible({ timeout: E2E_MS.short })
    await pendingNode.hover({ force: true })
    const accept = page.locator('button:has-text("Garder")').first()
    const reject = page.locator('button:has-text("Rejeter")').first()
    await expect(accept).toBeVisible({ timeout: E2E_MS.probe })
    await expect(reject).toBeVisible({ timeout: E2E_MS.probe })
  })

  test('AC#2: accept node changes status to accepted', async ({ page }) => {
    await openScene(page)
    await generatePendingNode(page)
    const pendingBefore = await pendingNodes(page).count()
    const pendingNode = pendingNodes(page).first()
    await expect(pendingNode).toBeVisible({ timeout: E2E_MS.short })
    await pendingNode.hover({ force: true })
    const accept = page.locator('button:has-text("Garder")').first()
    await expect(accept).toBeVisible({ timeout: E2E_MS.probe })
    await accept.click()
    await expect(pendingNodes(page)).toHaveCount(pendingBefore - 1, { timeout: E2E_MS.ui })
    const pendingAfter = await pendingNodes(page).count()
    expect(pendingAfter).toBeLessThan(pendingBefore)
  })

  test('AC#3: reject node removes it and shows toast', async ({ page }) => {
    await openScene(page)
    await generatePendingNode(page)
    const pendingNode = pendingNodes(page).first()
    await expect(pendingNode).toBeVisible({ timeout: E2E_MS.short })
    const rejectedId = await pendingNode.getAttribute('data-id')
    expect(rejectedId).toBeTruthy()
    const countBefore = await canvasNodeCount(page)
    await pendingNode.hover({ force: true })
    const reject = pendingNode.locator('button:has-text("Rejeter")')
    await expect(reject).toBeVisible({ timeout: E2E_MS.probe })
    await reject.click()
    await expect(toastText(page, 'Réplique rejetée')).toBeVisible({ timeout: E2E_MS.toast })
    await expect(pendingNodes(page)).toHaveCount(0, { timeout: E2E_MS.short })
    await expect(page.locator(`.react-flow__node[data-id="${rejectedId}"]`)).toHaveCount(0)
    await expect.poll(() => canvasNodeCount(page), { timeout: E2E_MS.short }).toBe(countBefore - 1)
  })

  test('AC#5: pending nodes restored after reload (session recovery)', async ({ page, request }) => {
    await openScene(page)
    await generatePendingNode(page)
    await expect(pendingNodes(page).first()).toBeVisible({ timeout: E2E_MS.short })
    // L'autosave écrit seul : on attend que le serveur ait gardé le nœud en attente.
    await expect
      .poll(() => persistedPendingIds(request, fixtureId), { timeout: E2E_MS.savePut })
      .toContain(GENERATED_ID)
    await page.reload()
    await expect(page.locator('.react-flow__node').first()).toBeVisible({ timeout: E2E_MS.ui })
    const node = pendingNodes(page).first()
    await expect(
      node,
      'AC#5 : nœud pending introuvable après reload. Vérifier que l\'auto-save a bien persisté le graphe sur le backend.'
    ).toBeVisible({ timeout: E2E_MS.graphCanvas })
    // Au rechargement le canvas cadre tout le graphe : la carte est au palier « lire », sans
    // son pied « Garder ». On la cadre à 100 % (palier « écrire »).
    const pendingId = await node.getAttribute('data-id')
    await page.evaluate((id) => {
      const view = (window as unknown as {
        __graphViewStoreE2E?: {
          getState: () => { reactFlowInstance: { fitView: (options: Record<string, unknown>) => void } | null }
        }
      }).__graphViewStoreE2E
      view?.getState().reactFlowInstance?.fitView({ nodes: [{ id }], minZoom: 1, maxZoom: 1 })
    }, pendingId)
    await expect(page.locator(`.react-flow__node[data-id="${pendingId}"] [data-card="text"]`)).toHaveAttribute(
      'data-tier',
      'write',
      { timeout: E2E_MS.ui },
    )
    await node.hover({ force: true })
    const accept = page.locator('button:has-text("Garder")').first()
    await expect(accept).toBeVisible({ timeout: E2E_MS.control })
  })

  test.describe('« Régénérer » du menu de la carte (variante)', () => {
    /** Job 0 écrit la réplique ; les suivants sont des variantes (`reopen_node_id`). */
    const mockVariant = (page: Page, hold: boolean) =>
      mockWriteSlotJobs(page, {
        progressive: true,
        hold: (index) => hold && index > 0,
        events: (index, req) =>
          index === 0
            ? [
                draftEvent('Réponse générée E2E', { tokens: 6 }),
                completeEvent(
                  singleNodeResult(
                    String(req.parent_node_id),
                    { id: GENERATED_ID, line: 'Réponse générée E2E' },
                    { choiceIndex: typeof req.target_choice_index === 'number' ? req.target_choice_index : null },
                  ),
                ),
              ]
            : [
                draftEvent('Variante E2E', { tokens: 4 }),
                // Tenue : le flux n'envoie que le brouillon puis reste ouvert, jusqu'à l'annulation.
                ...(hold ? [] : [completeEvent(
                  singleNodeResult(String(req.parent_node_id), { id: GENERATED_ID, line: 'Variante E2E' }, {
                    choiceIndex: typeof req.target_choice_index === 'number' ? req.target_choice_index : null,
                  }),
                )]),
              ],
      })

    /** La variante vise la même réponse de START, présentée au serveur comme rouverte (suite libre). */
    const expectReopenedRequest = (request: Record<string, unknown>) => {
      expect(request).toMatchObject({ parent_node_id: 'START', target_choice_index: 0 })
      const content = request.parent_node_content as { choices?: Array<{ targetNode?: string }> }
      expect(content.choices?.[0]?.targetNode ?? null).not.toBe(GENERATED_ID)
    }

    /** Clic droit sur la carte pending → « Régénérer ». */
    const regenerateFromMenu = async (page: Page) => {
      const card = page.locator(`.react-flow__node[data-id="${GENERATED_ID}"]`)
      await expect(card).toBeVisible({ timeout: E2E_MS.graphCanvas })
      await card.getByTestId('text-card-header').click({ button: 'right' })
      await page.getByTestId('node-context-regenerate').click()
      return card
    }

    test('Régénérer écrit une variante sur place : job rouvert sur la même réponse, brouillon en direct, Interrompre annule', async ({
      page,
    }) => {
      const jobs = await mockVariant(page, true)
      await openScene(page)
      await generatePendingNode(page)

      const card = await regenerateFromMenu(page)
      const variant = card.getByTestId('reply-variant-job')
      await expect(variant).toBeVisible({ timeout: E2E_MS.graphField })
      await expect(variant).toContainText('VARIANTE EN ÉCRITURE')
      await expect(variant.getByTestId('write-slot-draft')).toContainText('Variante E2E', { timeout: E2E_MS.graphField })
      expect(jobs.requests).toHaveLength(2)
      expectReopenedRequest(jobs.requests[1])

      await variant.getByTestId('write-slot-interrupt').click()
      await expect.poll(() => jobs.cancelled.length, { timeout: E2E_MS.graphField }).toBe(1)
      expect(jobs.cancelled[0]).toBe(jobs.jobIds[1])
      await expect(variant).not.toContainText('VARIANTE EN ÉCRITURE', { timeout: E2E_MS.graphField })
    })

    test('Régénérer, variante reçue : elle devient la 2e option de la réplique, le texte courant reste option 1', async ({
      page,
    }) => {
      const jobs = await mockVariant(page, false)
      await openScene(page)
      await generatePendingNode(page)

      const card = await regenerateFromMenu(page)
      await expect.poll(() => jobs.requests.length, { timeout: E2E_MS.graphField }).toBe(2)
      expectReopenedRequest(jobs.requests[1])
      // La variante reçue est posée aussitôt : l'emplacement de variante se referme, la carte
      // montre la variante et le compteur d'options passe à deux.
      await expect(card.getByTestId('reply-variant-job')).toHaveCount(0, { timeout: E2E_MS.graphField })
      await expect(card.getByTestId('reply-options-counter')).toContainText('2', { timeout: E2E_MS.graphField })
      await expect(card).toContainText('Variante E2E')
    })

    test('réplique déjà suivie : prévenir avant l’appel ; revenir à la première version rétablit le lien', async ({
      page,
      request,
    }) => {
      const seeded = `${fixtureId}-suivie`
      await seedDocumentWithRetry(request, API_BASE, seeded, {
        schemaVersion: '1.1.0',
        nodes: [
          { id: 'START', speaker: 'E2E', line: 'Racine.', choices: [{ choiceId: 'a', text: 'Avancer.', targetNode: GENERATED_ID }] },
          { id: GENERATED_ID, speaker: 'E2E', line: 'Milieu.', choices: [{ choiceId: 'b', text: 'Encore.', targetNode: 'SUITE' }] },
          { id: 'SUITE', speaker: 'E2E', line: 'Fin.', choices: [] },
        ],
      })
      try {
        const jobs = await mockWriteSlotJobs(page, {
          events: (_index, req) => [
            completeEvent(
              singleNodeResult(String(req.parent_node_id), { id: 'neuf', line: 'Variante E2E' }, { choiceIndex: 0 }),
            ),
          ],
        })
        const linkedTo = () =>
          page.evaluate((id) => {
            const api = (window as unknown as {
              __graphStoreE2E: { getState: () => { nodes: Array<{ id: string; data: { choices?: Array<{ targetNode?: string }> } }> } }
            }).__graphStoreE2E
            return api.getState().nodes.find((node) => node.id === id)?.data.choices?.[0]?.targetNode ?? null
          }, GENERATED_ID)

        await gotoSceneGraphAndWaitForDocument(page, seeded)
        await showCardAtFullZoom(page, GENERATED_ID)
        const card = await regenerateFromMenu(page)
        const warning = page.getByRole('alertdialog', { name: 'Détacher la suite ?' })
        await expect(warning).toContainText('Revenir à la version actuelle rétablit le lien.')
        if (process.env.REDO_CAPTURES_DIR) await page.screenshot({ path: `${process.env.REDO_CAPTURES_DIR}/detacher-suite.png` })
        await page.keyboard.press('Escape')
        await expect(warning).toHaveCount(0)
        expect(jobs.requests).toHaveLength(0)
        expect(await linkedTo()).toBe('SUITE')

        await regenerateFromMenu(page)
        await warning.getByRole('button', { name: 'Générer' }).click()
        await expect(card.getByTestId('reply-options-counter')).toHaveText('2/2', { timeout: E2E_MS.graphField })
        expect(jobs.requests).toHaveLength(1)
        await expect.poll(linkedTo).not.toBe('SUITE')
        await card.getByRole('button', { name: /précédente/i }).click()
        await expect(card.getByTestId('reply-options-counter')).toHaveText('1/2')
        await expect.poll(linkedTo).toBe('SUITE')
      } finally {
        await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(seeded)}`)
      }
    })
  })
})

/** Nœuds du document disque encore « en attente » (`status: pending`). */
async function persistedPendingIds(request: APIRequestContext, documentId: string): Promise<string[]> {
  const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(documentId)}`)
  if (!res.ok()) return []
  const body = (await res.json()) as { document?: { nodes?: Array<{ id: string; status?: string }> } }
  return (body.document?.nodes ?? []).filter((n) => n.status === 'pending').map((n) => n.id)
}
