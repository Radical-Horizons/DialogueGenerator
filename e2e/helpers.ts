/**
 * Utilitaires partagés pour les tests Playwright E2E.
 */
import { expect, test } from '@playwright/test'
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
 * PUT document avec retries sur 409 (révision optimiste).
 *
 * @param request Contexte API Playwright.
 * @param apiBase URL de base (ex. ``http://127.0.0.1:4243``).
 * @param documentId Identifiant document (sans ``.json``).
 * @param document Corps document Unity canonique.
 */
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

/**
 * Ouvre le dialogue dans sa scène, vue Graphe (cartes de texte), en attendant le GET du
 * document JSON (pas le layout). `/graph-editor/{id}` n'est plus qu'une redirection vers ici
 * (story 20.7, lot B).
 *
 * @param page Page Playwright.
 * @param documentId Identifiant document (stem, sans extension obligatoire).
 */
export async function gotoSceneGraphAndWaitForDocument(page: Page, documentId: string): Promise<void> {
  const stem = documentId.replace(/\.json$/i, '')
  await Promise.all([
    page.waitForResponse((r) => matchDocumentJsonGetResponse(stem, r), { timeout: E2E_MS.documentLoad }),
    page.goto(`/scene?scene=${encodeURIComponent(stem)}&vue=graphe`, { waitUntil: 'domcontentloaded' }),
  ])
  await expect(page.getByText(/Chargement du graphe/i)).toBeHidden({ timeout: E2E_MS.documentLoad })
  // En scène, le chargement est la rangée « CHARGEMENT · n RÉPLIQUES » (story 20.10).
  await expect(page.getByTestId('scene-loading')).toBeHidden({ timeout: E2E_MS.documentLoad })
}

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
 * Réglage « Ancien éditeur » des specs (story 20.15). Un seul script d'init par page relit un
 * cookie à chaque navigation et pose ou retire `ui.legacyInspector` (réglage de ce poste : rien
 * n'est écrit au compte partagé des specs). Deux scripts « poser » puis « retirer » dépendraient
 * de leur ordre d'exécution, que Playwright ne garantit pas.
 */
const LEGACY_EDITOR_COOKIE = 'e2e_legacy_editor'
const legacyEditorScriptPages = new WeakSet<Page>()

async function setLegacyEditor(page: Page, on: boolean): Promise<void> {
  const baseURL = test.info().project.use.baseURL ?? new URL(page.url()).origin
  await page.context().addCookies([{ name: LEGACY_EDITOR_COOKIE, value: on ? '1' : '0', url: baseURL }])
  if (legacyEditorScriptPages.has(page)) return
  legacyEditorScriptPages.add(page)
  await page.addInitScript((cookieName: string) => {
    const shown = document.cookie.split('; ').includes(`${cookieName}=1`)
    try {
      if (shown) window.localStorage.setItem('ui.legacyInspector', '1')
      else window.localStorage.removeItem('ui.legacyInspector')
    } catch {
      // Stockage refusé (about:blank) : rien à poser.
    }
  }, LEGACY_EDITOR_COOKIE)
}

/**
 * Réglage « Ancien éditeur » affiché (Réglages › Apparence) : sections Éditer et Graphe de `/`,
 * inspecteur et `NodeEditorPanel`. À appeler avant le `goto` d'une spec qui éprouve la surface
 * historique ; vaut pour toutes les navigations suivantes de la page.
 */
export async function enableLegacyEditor(page: Page): Promise<void> {
  await setLegacyEditor(page, true)
}

/** Réglage remis à masqué : pour les navigations suivantes et pour la page ouverte. */
export async function disableLegacyEditor(page: Page): Promise<void> {
  await setLegacyEditor(page, false)
  await page.evaluate(() => window.localStorage.removeItem('ui.legacyInspector')).catch(() => {})
}

/**
 * Ouvre l'app sur l'Accueil des scènes (`/scene`). Les sections de `/` y mènent depuis le
 * retrait du panneau de droite (story 20.15), sauf ancien éditeur affiché (`openLegacyDashboard`).
 *
 * @param page Page Playwright (session `storageState` de l'e2e).
 */
export async function openApp(page: Page): Promise<void> {
  await page.goto('/scene')
  await expect(page.getByTestId('scene-home')).toBeVisible({ timeout: E2E_MS.ui })
}

/**
 * Ouvre une section de `/` avec le réglage « Ancien éditeur » affiché, et attend la barre des
 * sections (écran 1c). Pour les specs qui éprouvent la surface historique.
 */
export async function openLegacyDashboard(page: Page, section: 'edition' | 'graph' = 'edition'): Promise<void> {
  await enableLegacyEditor(page)
  await page.goto(`/?section=${section}`)
  await expect(page.getByTestId('header-section-nav')).toBeVisible({ timeout: E2E_MS.ui })
}

/**
 * Barre supérieure → section « Graphe » (`header-section-graph`, écran 1c), réglage « Ancien
 * éditeur » posé ; ouvre `/` d'abord si la barre des sections n'est pas là (Accueil des scènes).
 *
 * @param page Page Playwright (déjà sur l’app, session ok).
 * @returns Le conteneur `graph-editor`, monté au premier passage (keep-alive paresseux).
 */
export async function openGraphSection(page: Page): Promise<Locator> {
  const graphSection = page.getByTestId('header-section-graph')
  if (!(await graphSection.isVisible())) await openLegacyDashboard(page)
  await expect(graphSection).toBeVisible({ timeout: E2E_MS.graphField })
  await graphSection.click()
  const graphEditor = page.getByTestId('graph-editor')
  await expect(graphEditor).toBeVisible({ timeout: E2E_MS.graphPanel })
  return graphEditor
}

/**
 * Inspecteur du graphe (écran 2e) : un nœud sélectionné s'ouvre d'abord en lecture ;
 * « éditer » monte `NodeEditorPanel`. Remplace l'ancien onglet « Édition de nœud ». Exige le
 * réglage « Ancien éditeur » (`openGraphSection` ou `enableLegacyEditor` avant la navigation).
 *
 * @param page Page Playwright, un nœud déjà sélectionné.
 * @returns Le conteneur `graph-inspector`, formulaire de nœud monté.
 */
export async function openNodeEditor(page: Page): Promise<Locator> {
  const inspector = page.getByTestId('graph-inspector')
  await inspector
    .getByTestId('graph-inspector-node-summary')
    .getByRole('button', { name: 'éditer' })
    .first()
    .click()
  await expect(inspector.getByTestId('node-editor-speaker')).toBeVisible({ timeout: E2E_MS.graphField })
  return inspector
}

/**
 * Section « Graphe » → sélection d’un dialogue dont le nom contient ``documentStem``.
 * Préfère ``data-testid`` + ``hasText`` au ``getByRole(button)`` : le libellé accessible est formaté (underscores, casse).
 * Scopé à `graph-editor` : la liste de la section « Éditer », gardée montée, est cachée mais présente.
 *
 * @param page Page Playwright (déjà sur l’app, session ok).
 * @param documentStem Tronc ou id document (ex. ``e2e-foo-w0-abc``), sans obligation d’extension ``.json``.
 */
export async function openDashboardGraphTabAndSelectDocument(
  page: Page,
  documentStem: string
): Promise<void> {
  const needle = documentStem.replace(/\.json$/i, '')
  const graphEditor = await openGraphSection(page)

  const dialogueList = graphEditor.getByTestId('unity-dialogue-list')
  const comboboxTrigger = graphEditor.getByTestId('dialogue-combobox-trigger')
  await expect(dialogueList.or(comboboxTrigger)).toBeVisible({ timeout: E2E_MS.dashboardList })
  if (await dialogueList.isVisible()) {
    // « Chercher un dialogue… » depuis la refonte (anciennement « Rechercher… »).
    const searchInput = dialogueList.getByPlaceholder(/chercher/i)
    await expect(searchInput).toBeVisible({ timeout: E2E_MS.dashboardList })
    await searchInput.fill(needle)
    const item = dialogueList.getByTestId('unity-dialogue-item').first()
    await expect(item).toBeVisible({ timeout: E2E_MS.dashboardList })
    await item.click()
  } else {
    await comboboxTrigger.click()
    const comboboxPanel = graphEditor.getByTestId('dialogue-combobox-panel')
    const searchInput = comboboxPanel.getByTestId('dialogue-combobox-search')
    await expect(searchInput).toBeVisible({ timeout: E2E_MS.dashboardList })
    await searchInput.fill(needle)
    const item = comboboxPanel.getByTestId('unity-dialogue-item').first()
    await expect(item).toBeVisible({ timeout: E2E_MS.dashboardList })
    await item.click()
  }

  // Fin de chargement : mieux vaut un nœud React Flow que « Chargement du graphe » (texte dupliqué / onglets keep-alive).
  await expect(graphEditor.locator('.react-flow__node').first()).toBeVisible({
    timeout: E2E_MS.graphFirstNode,
  })
}

// ── Gestes de la scène (vue Graphe, cartes de texte) ────────────────────────
// Depuis 20.9 lot C, la scène n'a plus d'inspecteur : créer, relier, dupliquer et glisser s'y
// font par la carte, ses ports et son menu. `openNodeEditor` ne vaut qu'avec le réglage « Ancien
// éditeur » (story 20.15), sur la section Graphe de `/`.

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
  // Le premier ajustement du canvas peut passer après le nôtre : on le repose jusqu'à ce qu'il tienne.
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
  return card.getByText('SUITE →', { exact: true }).locator('.react-flow__handle.source')
}

/** Port d'entrée d'une carte : on y lâche un lien de suite (pas de repli « lâché sur la carte »). */
export function entryPortOf(card: Locator): Locator {
  return card.locator('.react-flow__handle.target').first()
}
