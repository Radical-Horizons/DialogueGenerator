/**
 * E2E : parcours d'écriture complet, sans LLM.
 *
 * Création d'un dialogue au titre accentué dans la section Graphe de `/`, puis tout dans la scène
 * (story 20.9 lot C : plus d'inspecteur) : 4 cartes par « Nouveau nœud » d'Actions ▾, locuteurs et
 * répliques écrits dans les cartes (stories 18.5b, 18.7, 18.9), réponses ajoutées (18.6 lot B),
 * 3 liens tirés des ports des réponses → autosave → F5 sur la scène → tout est relu → export Unity
 * d'Actions ▾. Le second test couvre l'annulation (CTRL+Z), hors du champ, d'un locuteur écrit
 * dans une carte créée en scène.
 */
import { test, expect, type APIRequestContext, type Locator, type Page, type TestInfo } from '@playwright/test'
import { readFile } from 'node:fs/promises'

import { titleToDocumentId } from '../frontend/src/utils/formatDialogueTitle'
import { centerOf, disableLegacyEditor, dragPortTo, openGraphSection, sceneCardOf } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'

interface StoreNode {
  id: string
  type?: string
  data: { line?: string; speaker?: string; choices?: Array<{ text?: string; choiceId?: string; targetNode?: string }> }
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

/**
 * Section « Graphe » (réglage « Ancien éditeur », story 20.15 : seule création avec un titre
 * choisi) → bouton « nouveau » → `window.prompt` rempli avec le titre. Le réglage est remis à
 * masqué ensuite : la suite du parcours se fait dans la scène, sans inspecteur.
 */
async function createDialogueFromGraphSection(page: Page, title: string): Promise<Locator> {
  const graphEditor = await openGraphSection(page)
  const createButton = graphEditor.getByTestId('create-dialogue-button')
  await expect(createButton).toBeEnabled({ timeout: E2E_MS.dashboardList })
  page.once('dialog', (dialog) => void dialog.accept(title))
  await createButton.click()
  await expect(graphEditor.getByTestId('btn-actions-dropdown')).toBeEnabled({ timeout: E2E_MS.graphCanvas })
  await disableLegacyEditor(page)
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

/** Scène du dialogue, vue Graphe : la barre d'actions est utilisable. */
async function openSceneGraph(page: Page, documentId: string): Promise<void> {
  await page.goto(`/scene?${new URLSearchParams({ scene: documentId, vue: 'graphe' })}`)
  await expect.poll(() => readStore(page, (api) => api.getState().documentId), { timeout: E2E_MS.graphLoad }).toBe(documentId)
  await expect(page.getByTestId('btn-actions-dropdown')).toBeEnabled({ timeout: E2E_MS.graphCanvas })
}

/**
 * Actions ▾ → « Nouveau nœud » dans la scène : la carte créée est seule sélectionnée et le curseur
 * est dans sa réplique (story 18.9) ; aucun inspecteur ne s'ouvre.
 */
async function addCardInScene(page: Page): Promise<{ id: string; card: Locator }> {
  const before = await readStore(page, (api) => api.getState().nodes.length)
  await page.getByTestId('btn-actions-dropdown').click()
  await page.getByTestId('btn-new-manual-node').click()
  await expect.poll(() => readStore(page, (api) => api.getState().nodes.length)).toBe(before + 1)
  const id = await readStore(page, (api) => api.getState().selectedNodeId)
  expect(id, 'la carte créée doit être sélectionnée').toBeTruthy()
  const card = sceneCardOf(page, id as string)
  await expect(card.getByRole('textbox')).toBeFocused({ timeout: E2E_MS.graphField })
  await expect(page.getByTestId('graph-inspector')).toHaveCount(0)
  await expectNoInheritedChoices(page, card, id as string)
  return { id: id as string, card }
}

const INHERITED_CHOICES_WINDOW_MS = 1_000
const INHERITED_CHOICES_SAMPLE_MS = 100

/**
 * Une carte neuve n'hérite d'aucune réponse de la carte écrite juste avant (vécu le 2026-11-12 avec
 * le formulaire de l'inspecteur). La fuite arrivait après le premier rendu : on échantillonne le
 * store sur une fenêtre fixe plutôt qu'une assertion auto-attendue qui passerait avant elle.
 */
async function expectNoInheritedChoices(page: Page, card: Locator, nodeId: string): Promise<void> {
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
    `la carte neuve ${nodeId} ne doit recevoir aucune réponse de la précédente`,
  ).toEqual([])
  await expect(card.getByTestId('dialogue-choice-read')).toHaveCount(0)
}

/** En-tête de la carte : un clic sur le locuteur, tout remplacer, ENTRÉE (story 18.7). */
async function writeSpeaker(page: Page, card: Locator, speaker: string): Promise<void> {
  await card.getByTestId('dialogue-speaker-read').click()
  await expect(card.getByRole('combobox', { name: 'Locuteur' })).toBeFocused()
  await page.keyboard.press('Control+a')
  await page.keyboard.type(speaker)
  await page.keyboard.press('Enter')
  await expect(card.getByTestId('dialogue-speaker-read')).toHaveText(speaker)
}

/** Attend l'enregistrement du document ouvert avant de quitter la page. */
async function expectSaved(page: Page): Promise<void> {
  await expect
    .poll(() => readStore(page, (api) => api.getState().hasUnsavedChanges), { timeout: E2E_MS.savePut })
    .toBe(false)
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
 * « Disposer ▾ › De gauche à droite » : les cartes créées en escalier au centre de la vue se
 * chevauchent ; rangées, chacune se vise sans toucher sa voisine.
 */
async function layOutCards(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Auto-layout (Dagre) — choisir la direction' }).click()
  await page.getByRole('listbox', { name: 'Direction du layout' }).getByRole('option', { name: 'De gauche à droite' }).click()
  await page.waitForTimeout(E2E_MS.viewSettle)
}

/** Les deux cartes dans la vue, au plus à 100 % : le port de l'une et l'en-tête de l'autre à portée. */
async function showBothCards(page: Page, sourceId: string, targetId: string): Promise<void> {
  await page.evaluate(
    ([a, b]) => {
      const view = (globalThis as unknown as {
        __graphViewStoreE2E?: {
          getState: () => { reactFlowInstance: { fitView: (options: Record<string, unknown>) => void } | null }
        }
      }).__graphViewStoreE2E
      view?.getState().reactFlowInstance?.fitView({ nodes: [{ id: a }, { id: b }], maxZoom: 1, padding: 0.2 })
    },
    [sourceId, targetId],
  )
  await page.waitForTimeout(E2E_MS.viewSettle)
}

/** Tire le port de la réponse `choiceIndex` de `sourceId` jusqu'à l'en-tête de la carte `targetId`. */
async function linkResponseInScene(page: Page, sourceId: string, choiceIndex: number, targetId: string): Promise<void> {
  await showBothCards(page, sourceId, targetId)
  const choiceOf = () =>
    page.evaluate(
      ([id, index]) => {
        const api = (globalThis as unknown as { __graphStoreE2E?: GraphStoreE2E }).__graphStoreE2E
        if (!api) throw new Error('window.__graphStoreE2E absent — Vite doit tourner en dev.')
        return api.getState().nodes.find((n) => n.id === id)?.data.choices?.[index as number] ?? null
      },
      [sourceId, choiceIndex] as const,
    )
  const choiceId = (await choiceOf())?.choiceId
  expect(choiceId, `la réponse ${choiceIndex} de ${sourceId} doit avoir un choiceId`).toBeTruthy()
  // Port de la réponse entière, jamais celui d'une issue (`choice:<clé>:<issue>`).
  const port = sceneCardOf(page, sourceId).locator(`[data-handleid="choice:${choiceId}"]`)
  await dragPortTo(page, port, await centerOf(sceneCardOf(page, targetId).getByTestId('text-card-header')))
  await expect.poll(async () => (await choiceOf())?.targetNode).toBe(targetId)
}

/**
 * « + Réponse » sous la carte ouvre le champ de la nouvelle réponse, la frappe, ÉCHAP (story 18.6,
 * lot B). Le recentrage tient : aucun ajustement automatique différé ne repasse après lui.
 */
async function addResponsesInScene(page: Page, responses: Array<[string, string]>): Promise<void> {
  for (const [nodeId, text] of responses) {
    const card = await focusCardAtFullZoom(page, nodeId)
    const before = await card.getByTestId('dialogue-choice-read').count()
    await card.getByRole('button', { name: '+ Réponse' }).click()
    await expect(card.getByRole('textbox')).toBeFocused()
    await page.keyboard.type(text)
    await page.keyboard.press('Escape')
    await expect(card.getByTestId('dialogue-choice-read').nth(before)).toHaveText(text)
  }
}

const RESPONSES = { pay: 'Je paie.', room: 'Une chambre.', news: 'Des nouvelles ?' } as const

const LINES = {
  a: "Bienvenue à l'Auberge du Cerf, voyageur. Qu'est-ce qui t'amène ?",
  b: 'Une chambre pour la nuit ? Ça te coûtera trois pièces.',
  c: 'Des rumeurs ? On dit que la forêt chuchote après minuit.',
  d: 'Voici ta clé. Chambre au fond du couloir, à gauche.',
} as const

test.describe('Graphe — parcours d\'écriture complet', { tag: '@smoke' }, () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.saveHeavy)
  test.use({ viewport: { width: 1440, height: 900 } })

  let documentId: string | null = null

  test.afterEach(async ({ request }) => {
    if (documentId) await deleteDocument(request, documentId)
    documentId = null
  })

  test('titre accentué, 4 cartes en scène, répliques, réponses, liens tirés des ports, autosave, F5, export Unity', async ({
    page,
    request,
  }, testInfo) => {
    const title = uniqueTitle(testInfo)
    documentId = titleToDocumentId(title)
    await deleteDocument(request, documentId)

    await createDialogueFromGraphSection(page, title)
    await expect.poll(() => readStore(page, (api) => api.getState().documentId)).toBe(documentId)

    // Tout le reste dans la scène : aucune carte n'y passe par un inspecteur.
    await openSceneGraph(page, documentId)
    const cards: Record<keyof typeof LINES, string> = { a: '', b: '', c: '', d: '' }
    for (const key of ['a', 'b', 'c', 'd'] as const) {
      const { id, card } = await addCardInScene(page)
      cards[key] = id
      await page.keyboard.type(LINES[key])
      await page.keyboard.press('Escape')
      await expect(card.getByTestId('dialogue-line-read')).toContainText(LINES[key])
      await writeSpeaker(page, card, 'Aubergiste')
    }
    const { a, b, c, d } = cards
    await expect
      .poll(
        async () => (await readPersistedDocument(request, documentId as string)).nodes.map((n) => n.line).sort(),
        { timeout: E2E_MS.savePut, message: 'les répliques écrites dans la scène doivent être enregistrées' },
      )
      .toEqual(Object.values(LINES).sort())
    await expect
      .poll(
        async () => (await readPersistedDocument(request, documentId as string)).nodes.map((n) => n.speaker),
        { timeout: E2E_MS.savePut, message: 'les quatre locuteurs doivent être enregistrés' },
      )
      .toEqual(['Aubergiste', 'Aubergiste', 'Aubergiste', 'Aubergiste'])

    // Les cartes créées au centre de la vue se chevauchent : on les range avant de les viser.
    await layOutCards(page)
    await addResponsesInScene(page, [
      [b, RESPONSES.pay],
      [a, RESPONSES.room],
      [a, RESPONSES.news],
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

    // Les réponses ont grandi les cartes : on range de nouveau, puis on tire les 3 liens des ports.
    await layOutCards(page)
    await linkResponseInScene(page, b, 0, d)
    await linkResponseInScene(page, a, 0, b)
    await linkResponseInScene(page, a, 1, c)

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

    expect(
      (await readPersistedDocument(request, documentId)).nodes.flatMap((n) => (n.choices ?? []).map((ch) => ch.text ?? '')).sort(),
    ).toEqual(Object.values(RESPONSES).sort())

    await expectSaved(page)
    const persistedBeforeReload = await readPersistedDocument(request, documentId)
    expect(persistedBeforeReload.title).toBe(title)

    // F5 sur la scène : le même dialogue revient, textes et liens compris.
    await page.reload()
    await expect.poll(() => readStore(page, (api) => api.getState().documentId), { timeout: E2E_MS.graphLoad }).toBe(documentId)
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
    await expect(page.locator('[data-card="text"]').filter({ hasText: 'Chambre au fond' })).toBeVisible({
      timeout: E2E_MS.graphCanvas,
    })
    await expect(page.getByTestId('graph-inspector')).toHaveCount(0)

    await page.getByTestId('btn-actions-dropdown').click()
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

  test('Ctrl+Z après une saisie dans la carte restaure le texte précédent', async ({ page, request }, testInfo) => {
    const title = `${uniqueTitle(testInfo)} annulation`
    documentId = titleToDocumentId(title)
    await deleteDocument(request, documentId)

    await createDialogueFromGraphSection(page, title)
    await expect.poll(() => readStore(page, (api) => api.getState().documentId)).toBe(documentId)
    await openSceneGraph(page, documentId)
    const { card } = await addCardInScene(page)
    await page.keyboard.press('Escape')
    await writeSpeaker(page, card, 'Aubergiste')

    // Une pause d'au moins 1 s clôt l'étape d'annulation (nodeSlice UNDO_COALESCE_WINDOW_MS) :
    // sans elle, la réécriture se fond dans la même rafale que la saisie initiale.
    await page.waitForTimeout(1200)
    await writeSpeaker(page, card, 'Tavernier')
    const speakerInStore = (): Promise<string | undefined> =>
      readStore(page, (api) => api.getState().nodes.find((n) => n.type === 'dialogueNode')?.data.speaker)
    await expect.poll(speakerInStore).toBe('Tavernier')

    // Hors champ de saisie : c'est l'annulation du graphe qui est visée, pas celle du navigateur.
    await page.locator('body').press('Control+z')

    await expect.poll(speakerInStore).toBe('Aubergiste')
    await expect(card.getByTestId('dialogue-speaker-read')).toHaveText('Aubergiste')
  })
})
