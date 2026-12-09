/**
 * E2E : parcours d'écriture complet dans le graphe, sans LLM.
 *
 * Création d'un dialogue au titre accentué → 4 nœuds manuels (locuteur via l'inspecteur) →
 * répliques écrites dans les cartes de la scène (story 18.5b : la réplique ne s'écrit plus dans
 * le panneau) → choix reliés → autosave (« ENREGISTRÉ ») → F5 → tout est relu → export Unity.
 * Le second test couvre l'annulation (Ctrl+Z) d'une saisie dans un champ de l'inspecteur.
 */
import { test, expect, type APIRequestContext, type Locator, type Page, type TestInfo } from '@playwright/test'
import { readFile } from 'node:fs/promises'

import { titleToDocumentId } from '../frontend/src/utils/formatDialogueTitle'
import { openApp, openGraphSection, openNodeEditor } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'

interface StoreNode {
  id: string
  type?: string
  data: { line?: string; speaker?: string; choices?: Array<{ text?: string; targetNode?: string }> }
}

interface PersistedNode {
  id: string
  speaker?: string
  line?: string
  choices?: Array<{ text?: string; targetNode?: string }>
}

/** Sous-ensemble de `useGraphStore` exposé en dev sur `window.__graphStoreE2E`. */
interface GraphStoreE2E {
  getState: () => {
    nodes: StoreNode[]
    selectedNodeId: string | null
    documentId: string | null
    hasUnsavedChanges: boolean
  }
}

function uniqueTitle(testInfo: TestInfo): string {
  const suffix = testInfo.testId.replace(/[^a-zA-Z0-9]/g, '').slice(-8)
  return `Épreuve à l'Auberge ${testInfo.workerIndex}${suffix}`
}

async function deleteDocument(request: APIRequestContext, documentId: string): Promise<void> {
  const res = await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(documentId)}`)
  if (!res.ok() && res.status() !== 404) {
    throw new Error(`Cleanup DELETE failed ${res.status()}: ${await res.text().catch(() => '')}`)
  }
}

async function readPersistedDocument(
  request: APIRequestContext,
  documentId: string,
): Promise<{ title?: string; nodes: PersistedNode[] }> {
  const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(documentId)}`)
  if (!res.ok()) return { nodes: [] }
  const body = (await res.json()) as { document?: { title?: string; nodes?: PersistedNode[] } }
  return { title: body.document?.title, nodes: body.document?.nodes ?? [] }
}

/** Section « Graphe » → bouton « nouveau » → `window.prompt` rempli avec le titre. */
async function createDialogueFromGraphSection(page: Page, title: string): Promise<Locator> {
  await openApp(page)
  const graphEditor = await openGraphSection(page)
  const createButton = graphEditor.getByTestId('create-dialogue-button')
  await expect(createButton).toBeEnabled({ timeout: E2E_MS.dashboardList })
  page.once('dialog', (dialog) => void dialog.accept(title))
  await createButton.click()
  await expect(graphEditor.getByTestId('btn-actions-dropdown')).toBeEnabled({ timeout: E2E_MS.graphCanvas })
  return graphEditor
}

/** `pick` s'exécute dans la page : il ne doit rien capturer du scope du test. */
async function readStore<T>(page: Page, pick: (api: GraphStoreE2E) => T): Promise<T> {
  const store = await page.evaluateHandle(() => {
    const api = (globalThis as unknown as { __graphStoreE2E?: GraphStoreE2E }).__graphStoreE2E
    if (!api) throw new Error('window.__graphStoreE2E absent — Vite doit tourner en dev.')
    return api
  })
  try {
    return (await store.evaluate(pick)) as T
  } finally {
    await store.dispose()
  }
}

/** Actions → « Nouveau nœud » : l'inspecteur s'ouvre directement en édition sur le nœud créé. */
async function addManualNode(page: Page, graphEditor: Locator): Promise<{ id: string; inspector: Locator }> {
  await graphEditor.getByTestId('btn-actions-dropdown').click()
  await page.getByTestId('btn-new-manual-node').click()
  const inspector = page.getByTestId('graph-inspector')
  await expect(inspector.locator('input[name="speaker"]')).toBeVisible({ timeout: E2E_MS.graphField })
  const id = await readStore(page, (api) => api.getState().selectedNodeId)
  expect(id, 'le nœud créé doit être sélectionné').toBeTruthy()
  await expectNoInheritedChoices(page, inspector, id as string)
  return { id: id as string, inspector }
}

const INHERITED_CHOICES_WINDOW_MS = 1_000
const INHERITED_CHOICES_SAMPLE_MS = 100

/**
 * Un nœud neuf n'hérite d'aucun choix du nœud édité juste avant. La fuite arrive après le premier
 * rendu (~600 ms : push debouncé du formulaire précédent), donc une assertion auto-attendue sur
 * « Choix (0) » passerait avant elle : on échantillonne le store sur une fenêtre fixe.
 */
async function expectNoInheritedChoices(page: Page, inspector: Locator, nodeId: string): Promise<void> {
  const samples: string[][] = []
  for (let elapsed = 0; elapsed <= INHERITED_CHOICES_WINDOW_MS; elapsed += INHERITED_CHOICES_SAMPLE_MS) {
    const choices = await page.evaluate((id) => {
      const api = (globalThis as unknown as { __graphStoreE2E?: GraphStoreE2E }).__graphStoreE2E
      if (!api) throw new Error('window.__graphStoreE2E absent — Vite doit tourner en dev.')
      const node = api.getState().nodes.find((n) => n.id === id)
      return (node?.data.choices ?? []).map((c) => `${c.text ?? ''}>${c.targetNode}`)
    }, nodeId)
    samples.push(choices)
    await page.waitForTimeout(INHERITED_CHOICES_SAMPLE_MS)
  }
  expect(
    samples.filter((s) => s.length > 0),
    `le nœud neuf ${nodeId} ne doit recevoir aucun choix du nœud précédent`,
  ).toEqual([])
  await expect(inspector.getByText('Choix (0)', { exact: true })).toBeVisible()
}

async function writeSpeaker(inspector: Locator, speaker: string): Promise<void> {
  await inspector.locator('input[name="speaker"]').fill(speaker)
  await inspector.locator('input[name="speaker"]').press('Tab')
}

/** Centre la vue sur une carte à 100 % : palier « écrire », champ disponible. */
async function focusCardAtFullZoom(page: Page, nodeId: string): Promise<Locator> {
  await page.evaluate((id) => {
    const view = (globalThis as unknown as {
      __graphViewStoreE2E?: {
        getState: () => { reactFlowInstance: { fitView: (options: Record<string, unknown>) => void } | null }
      }
    }).__graphViewStoreE2E
    view?.getState().reactFlowInstance?.fitView({ nodes: [{ id }], minZoom: 1, maxZoom: 1 })
  }, nodeId)
  const card = page.locator(`.react-flow__node[data-id="${nodeId}"]`)
  await expect(card.locator('[data-card="text"]')).toHaveAttribute('data-tier', 'write', { timeout: E2E_MS.ui })
  return card
}

/**
 * Vue Graphe de la scène : un clic dans la réplique de chaque carte, la frappe, ÉCHAP (story 18.5b).
 * Première ouverture en scène : la disposition des cartes est calculée puis ajustée à la vue ; on
 * attend qu'elle soit enregistrée (`nodesLR`) pour que cet ajustement ne passe pas après le zoom à 100 %.
 */
async function writeLinesInScene(
  page: Page,
  request: APIRequestContext,
  documentId: string,
  lines: Array<[string, string]>,
): Promise<void> {
  await page.goto(`/scene?${new URLSearchParams({ scene: documentId, vue: 'graphe' })}`)
  await expect(page.locator('[data-card="text"]').first()).toBeVisible({ timeout: E2E_MS.graphLoad })
  await expect
    .poll(
      async () => {
        const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(documentId)}/layout`)
        const layout = ((await res.json()) as { layout?: { nodesLR?: Record<string, unknown> } }).layout
        return lines.every(([id]) => Boolean(layout?.nodesLR?.[id]))
      },
      { timeout: E2E_MS.graphLoad, message: 'disposition des cartes enregistrée sous nodesLR' },
    )
    .toBe(true)
  for (const [nodeId, line] of lines) {
    const card = await focusCardAtFullZoom(page, nodeId)
    await card.getByTestId('dialogue-line-read').click()
    await expect(card.getByRole('textbox')).toBeFocused()
    await page.keyboard.type(line)
    await page.keyboard.press('Escape')
    await expect(card.getByTestId('dialogue-line-read')).toContainText(line)
  }
}

/**
 * Section Graphe de `/` : sélectionne le nœud et ouvre l'inspecteur en édition.
 * Les nœuds créés à la main se chevauchent dans ce graphe : un clic réel toucherait celui du
 * dessus, d'où l'événement envoyé au nœud visé.
 */
async function editNode(page: Page, graphEditor: Locator, nodeId: string): Promise<Locator> {
  await graphEditor.locator(`.react-flow__node[data-id="${nodeId}"]`).dispatchEvent('click')
  await expect.poll(() => readStore(page, (api) => api.getState().selectedNodeId)).toBe(nodeId)
  return openNodeEditor(page)
}

async function addChoiceTo(
  page: Page,
  inspector: Locator,
  choiceIndex: number,
  target: { id: string; line: string },
): Promise<void> {
  // Story 18.6 : le texte d'une réponse s'écrit dans la scène (`writeResponsesInScene`), le
  // panneau n'ajoute que la ligne et sa cible.
  await inspector.getByRole('button', { name: '+ Ajouter un choix' }).click()
  await expect
    .poll(
      () =>
        readStore(page, (api) => {
          const st = api.getState()
          return (st.nodes.find((n) => n.id === st.selectedNodeId)?.data.choices ?? []).length
        }),
      { message: 'le choix ajouté doit être poussé dans le store avant de viser une cible' },
    )
    .toBe(choiceIndex + 1)
  const targetSelect = inspector.getByTestId(`choice-target-select-${choiceIndex}`)
  await targetSelect.click()
  const option = page.getByText(`${target.line} (${target.id})`, { exact: true })
  await expect(option).toHaveCount(1)
  // La liste (portail sur `document.body`) s'ouvre sous le bas de l'écran quand le choix est
  // en fin d'inspecteur : Playwright refuse alors le clic réel (« outside of the viewport »).
  await option.dispatchEvent('click')
  await expect(targetSelect).toContainText(target.line)
}

const RESPONSES = { pay: 'Je paie.', room: 'Une chambre.', news: 'Des nouvelles ?' } as const

/** Vue Graphe de la scène : un clic dans la réponse de la carte, la frappe, ÉCHAP (story 18.6). */
async function writeResponsesInScene(
  page: Page,
  sceneId: string,
  responses: Array<[string, number, string]>,
): Promise<void> {
  await page.goto(`/scene?${new URLSearchParams({ scene: sceneId, vue: 'graphe' })}`)
  await expect(page.locator('[data-card="text"]').first()).toBeVisible({ timeout: E2E_MS.graphLoad })
  for (const [nodeId, index, text] of responses) {
    const card = page.locator(`.react-flow__node[data-id="${nodeId}"]`)
    // Un ajustement d'ensemble différé du chargement peut repasser la vue au palier « lire »
    // juste après le recentrage (cf. deferred-work, `pendingFitView`) : recentrer et recliquer.
    await expect(async () => {
      await focusCardAtFullZoom(page, nodeId)
      await card.getByTestId('dialogue-choice-read').nth(index).click({ timeout: E2E_MS.ui })
      await expect(card.getByRole('textbox')).toBeFocused({ timeout: E2E_MS.ui })
    }).toPass({ timeout: E2E_MS.graphLoad })
    await page.keyboard.type(text)
    await page.keyboard.press('Escape')
    await expect(card.getByTestId('dialogue-choice-read').nth(index)).toHaveText(text)
  }
}

const LINES = {
  a: "Bienvenue à l'Auberge du Cerf, voyageur. Qu'est-ce qui t'amène ?",
  b: 'Une chambre pour la nuit ? Ça te coûtera trois pièces.',
  c: 'Des rumeurs ? On dit que la forêt chuchote après minuit.',
  d: 'Voici ta clé. Chambre au fond du couloir, à gauche.',
} as const

test.describe('Graphe — parcours d\'écriture complet', { tag: '@smoke' }, () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.saveHeavy)

  let documentId: string | null = null

  test.afterEach(async ({ request }) => {
    if (documentId) await deleteDocument(request, documentId)
    documentId = null
  })

  test('titre accentué, 4 nœuds manuels, choix reliés, autosave, F5, export Unity', async ({
    page,
    request,
  }, testInfo) => {
    const title = uniqueTitle(testInfo)
    documentId = titleToDocumentId(title)
    await deleteDocument(request, documentId)

    const graphEditor = await createDialogueFromGraphSection(page, title)
    await expect.poll(() => readStore(page, (api) => api.getState().documentId)).toBe(documentId)

    const d = await addManualNode(page, graphEditor)
    await writeSpeaker(d.inspector, 'Aubergiste')
    const c = await addManualNode(page, graphEditor)
    await writeSpeaker(c.inspector, 'Aubergiste')
    const b = await addManualNode(page, graphEditor)
    await writeSpeaker(b.inspector, 'Aubergiste')
    const a = await addManualNode(page, graphEditor)
    await writeSpeaker(a.inspector, 'Aubergiste')
    // Le locuteur part au store après son debounce : attendre l'enregistrement avant de quitter `/`.
    await expect
      .poll(
        async () => (await readPersistedDocument(request, documentId as string)).nodes.map((n) => n.speaker),
        { timeout: E2E_MS.savePut, message: 'les quatre locuteurs doivent être enregistrés' },
      )
      .toEqual(['Aubergiste', 'Aubergiste', 'Aubergiste', 'Aubergiste'])

    await writeLinesInScene(page, request, documentId, [
      [a.id, LINES.a],
      [b.id, LINES.b],
      [c.id, LINES.c],
      [d.id, LINES.d],
    ])
    await expect
      .poll(
        async () => (await readPersistedDocument(request, documentId as string)).nodes.map((n) => n.line).sort(),
        { timeout: E2E_MS.savePut, message: 'les répliques écrites dans la scène doivent être enregistrées' },
      )
      .toEqual(Object.values(LINES).sort())

    // Retour à la section Graphe de `/` pour relier les réponses depuis l'inspecteur.
    await page.goto(`/?section=graph&dialogue=${encodeURIComponent(`${documentId}.json`)}`)
    await expect.poll(() => readStore(page, (api) => api.getState().documentId)).toBe(documentId)
    await expect(graphEditor.locator('.react-flow__node').filter({ hasText: 'Chambre au fond' })).toBeVisible({
      timeout: E2E_MS.graphCanvas,
    })
    const inspectorB = await editNode(page, graphEditor, b.id)
    await addChoiceTo(page, inspectorB, 0, { id: d.id, line: LINES.d })
    const inspectorA = await editNode(page, graphEditor, a.id)
    await addChoiceTo(page, inspectorA, 0, { id: b.id, line: LINES.b })
    await addChoiceTo(page, inspectorA, 1, { id: c.id, line: LINES.c })

    await graphEditor.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } })

    const expectedLinks = [
      [LINES.a, LINES.b],
      [LINES.a, LINES.c],
      [LINES.b, LINES.d],
    ].map(([from, to]) => `${from} → ${to}`)

    const linksByLine = (nodes: PersistedNode[]): string[] => {
      const lineOf = new Map(nodes.map((n) => [n.id, n.line ?? '']))
      return nodes
        .flatMap((n) => (n.choices ?? []).map((ch) => `${n.line} → ${lineOf.get(ch.targetNode ?? '') ?? ch.targetNode}`))
        .sort()
    }

    await expect
      .poll(
        async () => {
          const persisted = await readPersistedDocument(request, documentId as string)
          return {
            lines: persisted.nodes.map((n) => n.line).sort(),
            links: linksByLine(persisted.nodes),
          }
        },
        { timeout: E2E_MS.savePut, message: 'autosave : le document disque doit contenir nœuds, textes et liens' },
      )
      .toEqual({ lines: Object.values(LINES).sort(), links: expectedLinks.sort() })

    // Story 18.6 : le texte des réponses s'écrit dans les cartes de la scène.
    await writeResponsesInScene(page, documentId, [
      [b.id, 0, RESPONSES.pay],
      [a.id, 0, RESPONSES.room],
      [a.id, 1, RESPONSES.news],
    ])
    await expect
      .poll(
        async () =>
          (await readPersistedDocument(request, documentId as string)).nodes
            .flatMap((n) => (n.choices ?? []).map((ch) => ch.text ?? ''))
            .sort(),
        { timeout: E2E_MS.savePut, message: 'les réponses écrites dans la scène doivent être enregistrées' },
      )
      .toEqual(Object.values(RESPONSES).sort())
    await page.goto(`/?section=graph&dialogue=${encodeURIComponent(`${documentId}.json`)}`)
    await expect.poll(() => readStore(page, (api) => api.getState().documentId)).toBe(documentId)

    // Pas l'indicateur visuel : à 1280 px la barre passe en mode étroit et n'affiche pas le libellé mono.
    await expect
      .poll(() => readStore(page, (api) => api.getState().hasUnsavedChanges), { timeout: E2E_MS.savePut })
      .toBe(false)
    const persistedBeforeReload = await readPersistedDocument(request, documentId)
    expect(persistedBeforeReload.title).toBe(title)

    await page.reload()
    const reloadedEditor = await openGraphSection(page)
    if ((await readStore(page, (api) => api.getState().documentId)) !== documentId) {
      const list = reloadedEditor.getByTestId('unity-dialogue-list')
      await list.getByPlaceholder(/chercher/i).fill(documentId)
      await list.getByTestId('unity-dialogue-item').first().click()
    }
    await expect.poll(() => readStore(page, (api) => api.getState().documentId)).toBe(documentId)
    await expect
      .poll(
        async () => {
          const nodes = await readStore(page, (api) =>
            api.getState().nodes.filter((n) => n.type === 'dialogueNode'),
          )
          const asPersisted = nodes.map((n) => ({ id: n.id, line: n.data.line, choices: n.data.choices }))
          return { lines: asPersisted.map((n) => n.line).sort(), links: linksByLine(asPersisted) }
        },
        { timeout: E2E_MS.graphFirstNode },
      )
      .toEqual({ lines: Object.values(LINES).sort(), links: expectedLinks.sort() })
    await expect(reloadedEditor.locator('.react-flow__node').filter({ hasText: 'Chambre au fond' })).toBeVisible({
      timeout: E2E_MS.graphCanvas,
    })
    await expect(reloadedEditor.locator('.react-flow__edge')).toHaveCount(3, { timeout: E2E_MS.graphCanvas })

    await reloadedEditor.getByTestId('btn-actions-dropdown').click()
    await page.getByTestId('btn-export-unity').click()
    const banner = page.getByTestId('export-download-banner')
    await expect(banner).toBeVisible({ timeout: E2E_MS.graphField })
    const downloadPromise = page.waitForEvent('download', { timeout: E2E_MS.graphField })
    await banner.getByTestId('export-download-button').click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toMatch(/\.json$/)
    const downloadedPath = await download.path()
    const exported = JSON.parse(await readFile(downloadedPath, 'utf-8')) as { nodes?: PersistedNode[] }
    expect(Array.isArray(exported.nodes)).toBe(true)
    expect(exported.nodes!.map((n) => n.line).sort()).toEqual(Object.values(LINES).sort())
    expect(linksByLine(exported.nodes!)).toEqual(expectedLinks.sort())
  })

  test('Ctrl+Z après une saisie dans l’inspecteur restaure le texte précédent', async ({ page, request }, testInfo) => {
    const title = `${uniqueTitle(testInfo)} annulation`
    documentId = titleToDocumentId(title)
    await deleteDocument(request, documentId)

    const graphEditor = await createDialogueFromGraphSection(page, title)
    const node = await addManualNode(page, graphEditor)
    await writeSpeaker(node.inspector, 'Aubergiste')
    await expect
      .poll(() => readStore(page, (api) => api.getState().hasUnsavedChanges), { timeout: E2E_MS.savePut })
      .toBe(false)

    // Une pause d'au moins 1 s clôt l'étape d'annulation (nodeSlice UNDO_COALESCE_WINDOW_MS) :
    // sans elle, la réécriture se fond dans la même rafale que la saisie initiale.
    // Story 18.5b : la réplique est en lecture seule dans le panneau, le locuteur sert de témoin.
    await page.waitForTimeout(1200)
    const speakerField = node.inspector.locator('input[name="speaker"]')
    await speakerField.fill('Tavernier')
    await speakerField.press('Tab')
    const speakerInStore = (): Promise<string | undefined> =>
      readStore(page, (api) => {
        const st = api.getState()
        return st.nodes.find((n) => n.id === st.selectedNodeId)?.data.speaker
      })
    await expect.poll(speakerInStore).toBe('Tavernier')

    // Hors champ de saisie : c'est l'annulation du graphe qui est visée, pas celle du navigateur.
    await page.locator('body').press('Control+z')

    await expect.poll(speakerInStore).toBe('Aubergiste')
    await expect(speakerField).toHaveValue('Aubergiste')
  })
})
