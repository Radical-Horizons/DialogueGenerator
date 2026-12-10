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
 * Ouvre l'app et attend la barre supérieure (écran 1c) : la section « Générer » est
 * ouverte par défaut. Remplace l'attente de l'ancien onglet « Génération de Dialogues ».
 *
 * @param page Page Playwright (session `storageState` de l'e2e).
 */
export async function openApp(page: Page): Promise<void> {
  await page.goto('/')
  await expect(page.getByTestId('header-section-nav')).toBeVisible({ timeout: E2E_MS.ui })
}

/**
 * Barre supérieure → section « Graphe » (`header-section-graph`, écran 1c).
 * Les onglets « Génération de Dialogues » / « Éditeur de Graphe » n'existent plus.
 *
 * @param page Page Playwright (déjà sur l’app, session ok).
 * @returns Le conteneur `graph-editor`, monté au premier passage (keep-alive paresseux).
 */
export async function openGraphSection(page: Page): Promise<Locator> {
  const graphSection = page.getByTestId('header-section-graph')
  await expect(graphSection).toBeVisible({ timeout: E2E_MS.graphField })
  await graphSection.click()
  const graphEditor = page.getByTestId('graph-editor')
  await expect(graphEditor).toBeVisible({ timeout: E2E_MS.graphPanel })
  return graphEditor
}

/**
 * Inspecteur du graphe (écran 2e) : un nœud sélectionné s'ouvre d'abord en lecture ;
 * « éditer » monte `NodeEditorPanel`. Remplace l'ancien onglet « Édition de nœud ».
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
