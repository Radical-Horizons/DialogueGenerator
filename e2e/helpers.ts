/**
 * Utilitaires partagés pour les tests Playwright E2E.
 */
import { expect } from '@playwright/test'
import type { APIRequestContext, Locator, Page, Response, TestInfo } from '@playwright/test'

import { E2E_MS } from './timeouts'

/**
 * Génère un identifiant de document canonique unique par test et worker,
 * pour éviter les courses entre workers (`fullyParallel`) sur le même fichier disque.
 *
 * @param prefix Préfixe stable (ex. ``e2e-graph-load``).
 * @param testInfo Métadonnées Playwright du test en cours.
 * @returns Id utilisable dans ``/api/v1/documents/{id}`` (sans path traversal).
 */
export function uniqueE2EDocumentId(prefix: string, testInfo: TestInfo): string {
  const safe = testInfo.testId.replace(/[^a-zA-Z0-9]/g, '').slice(-20) || 'test'
  return `${prefix}-w${testInfo.workerIndex}-${safe}`
}

/**
 * Indique si la réponse est un GET 200 sur le corps du document canonique
 * ``/api/v1/documents/{id}`` (exclut ``/layout`` et sous-chemins : le préfixe ``…/id``
 * matche aussi ``…/id/layout`` avec un simple ``includes``, ce qui faussait les attentes).
 *
 * @param documentId Identifiant document (sans ``.json`` obligatoire).
 * @param response Réponse Playwright.
 */
export function matchDocumentJsonGetResponse(documentId: string, response: Response): boolean {
  if (response.request().method() !== 'GET' || !response.ok()) {
    return false
  }
  const stem = documentId.replace(/\.json$/i, '')
  const pathSuffixes = [stem, `${stem}.json`]
  const u = response.url()
  for (const s of pathSuffixes) {
    const needle = `/api/v1/documents/${encodeURIComponent(s)}`
    const idx = u.indexOf(needle)
    if (idx < 0) {
      continue
    }
    const rest = u.slice(idx + needle.length)
    if (rest === '' || rest.startsWith('?') || rest.startsWith('#')) {
      return true
    }
  }
  return false
}

/** Lecture du lot de la scène à son ouverture (`GET …/graph/scene-lots?dialogue_id=`). */
function matchSceneLotReadResponse(stem: string, response: Response): boolean {
  const url = new URL(response.url())
  return (
    response.request().method() === 'GET' &&
    url.pathname.endsWith('/graph/scene-lots') &&
    url.searchParams.get('dialogue_id') === stem
  )
}

/**
 * Ouvre le dialogue dans sa scène, vue Graphe (cartes de texte), en attendant le GET du
 * document JSON (pas le layout) et la lecture du lot de la scène : tant qu'elle dure, l'app
 * refuse CTRL+↵ dans un emplacement, et une frappe trop tôt n'envoyait rien.
 *
 * @param page Page Playwright.
 * @param documentId Identifiant document (stem, sans extension obligatoire).
 */
export async function gotoSceneGraphAndWaitForDocument(page: Page, documentId: string): Promise<void> {
  const stem = documentId.replace(/\.json$/i, '')
  await Promise.all([
    page.waitForResponse((r) => matchDocumentJsonGetResponse(stem, r), { timeout: E2E_MS.documentLoad }),
    page.waitForResponse((r) => matchSceneLotReadResponse(stem, r), { timeout: E2E_MS.documentLoad }),
    page.goto(`/scene?scene=${encodeURIComponent(stem)}&vue=graphe`, { waitUntil: 'domcontentloaded' }),
  ])
  await expect(page.getByText(/Chargement du graphe/i)).toBeHidden({ timeout: E2E_MS.documentLoad })
  // En scène, le chargement est la rangée « CHARGEMENT · n RÉPLIQUES » (story 20.10).
  await expect(page.getByTestId('scene-loading')).toBeHidden({ timeout: E2E_MS.documentLoad })
}

/**
 * PUT document avec retries sur 409 (révision optimiste).
 *
 * @param request Contexte API Playwright.
 * @param apiBase URL de base (ex. ``http://127.0.0.1:4243``).
 * @param documentId Identifiant document (sans ``.json``).
 * @param document Corps document Unity canonique.
 */
export async function seedDocumentWithRetry(
  request: APIRequestContext,
  apiBase: string,
  documentId: string,
  document: Record<string, unknown>
): Promise<void> {
  let revision = 1
  for (let attempt = 0; attempt < 8; attempt++) {
    const res = await request.put(`${apiBase}/api/v1/documents/${encodeURIComponent(documentId)}`, {
      data: { document, revision },
    })
    if (res.ok()) {
      return
    }
    if (res.status() === 409) {
      const body = (await res.json().catch(() => ({}))) as { revision?: number }
      revision = body.revision ?? revision + 1
      continue
    }
    const text = await res.text().catch(() => '')
    throw new Error(`Seed failed ${res.status()}: ${text}`)
  }
  throw new Error(`Seed failed after retries for ${documentId}`)
}

/**
 * Ouvre l'app sur l'Accueil des scènes (`/scene`).
 *
 * @param page Page Playwright (session `storageState` de l'e2e).
 */
export async function openApp(page: Page): Promise<void> {
  await page.goto('/scene')
  await expect(page.getByTestId('scene-home')).toBeVisible({ timeout: E2E_MS.ui })
}

// ── Gestes de la scène (vue Graphe, cartes de texte) ────────────────────────
// Créer, relier, dupliquer et glisser se font par la carte, ses ports et son menu.

export type CardPoint = { x: number; y: number }

/** Carte d'un nœud dans le canvas de la scène. */
export function sceneCardOf(page: Page, nodeId: string): Locator {
  return page.locator(`[data-testid="graph-editor"] .react-flow__node[data-id="${nodeId}"]`)
}

/**
 * Range les cartes sous `nodesLR` avant l'ouverture : deux cartes posées côte à côte (480 px
 * d'écart) tiennent dans la même vue à 100 %, à portée d'un glisser de port.
 */
export async function seedCardPositions(
  request: APIRequestContext,
  apiBase: string,
  documentId: string,
  positions: Record<string, CardPoint>,
): Promise<void> {
  let revision = 1
  for (let attempt = 0; attempt < 8; attempt++) {
    const res = await request.put(`${apiBase}/api/v1/documents/${encodeURIComponent(documentId)}/layout`, {
      data: { layout: { nodes: {}, nodesLR: positions }, revision },
    })
    if (res.ok()) return
    if (res.status() !== 409) throw new Error(`Seed layout ${res.status()}: ${await res.text()}`)
    revision = ((await res.json().catch(() => ({}))) as { revision?: number }).revision ?? revision + 1
  }
  throw new Error(`Seed layout : trop de conflits pour ${documentId}`)
}

async function placeCardAtFullZoom(page: Page, nodeId: string): Promise<void> {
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

/** Coin haut gauche de la carte à 100 % : palier « écrire ». */
export async function showCardAtFullZoom(page: Page, nodeId: string): Promise<Locator> {
  // `setViewport` ne bouge la vue qu'à l'image suivante : un ajustement automatique déjà demandé
  // peut le couper avant. On le repose jusqu'à ce qu'il tienne.
  await expect(async () => {
    await placeCardAtFullZoom(page, nodeId)
    await page.waitForTimeout(E2E_MS.viewSettle)
    await expect(page.getByTestId('graph-zoom-level')).toHaveText('100 % · ÉCRIRE', { timeout: 500 })
  }).toPass({ timeout: E2E_MS.ui })
  const card = sceneCardOf(page, nodeId)
  await expect(card.locator('[data-card="text"]')).toHaveAttribute('data-tier', 'write')
  return card
}

/** Centre de la boîte d'un élément, en pixels de page. */
export async function centerOf(locator: Locator): Promise<CardPoint> {
  const box = await locator.boundingBox()
  if (!box) throw new Error('Élément sans boîte')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** Tire un port (réponse, issue ou « SUITE → ») jusqu'au point visé, puis lâche. */
export async function dragPortTo(page: Page, port: Locator, target: CardPoint): Promise<void> {
  const from = await centerOf(port)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 30, from.y - 10, { steps: 4 })
  await page.mouse.move(target.x, target.y, { steps: 12 })
  await page.mouse.up()
}

/** Port de suite d'une carte sans réponse (« SUITE → », sans id de poignée). */
export function nextPortOf(card: Locator): Locator {
  return card.getByTestId('text-card-next').locator('.react-flow__handle.source')
}

/** Port d'entrée d'une carte : on y lâche un lien de suite (pas de repli « lâché sur la carte »). */
export function entryPortOf(card: Locator): Locator {
  return card.locator('.react-flow__handle.target').first()
}
