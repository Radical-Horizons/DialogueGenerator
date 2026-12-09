/**
 * Story 20.7 lot A : la vue Graphe d'une scène dessine les cartes de texte (360 px, flux
 * gauche → droite, liens sans étiquette, en-tête seul glissable) ; une carte à valider se
 * garde depuis son pied ; « De haut en bas (ordre d'avant) » range les cartes sous `nodesLR`
 * sans toucher aux positions du graphe historique, que `/graph-editor` continue d'afficher.
 * Aucun appel LLM.
 */
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS } from './timeouts'

const API_BASE = process.env.E2E_API_BASE ?? 'http://127.0.0.1:4243'
const PREFIX = 'e2e-scene-graph'

type Point = { x: number; y: number }
type Layout = { nodes?: Record<string, Point>; nodesLR?: Record<string, Point>; nodesLRDirection?: string }

const longLine = `${'Le forgeron parle longuement de la lame et de son histoire. '.repeat(40)}*Il se tait.*`

const document = (id: string) => ({
  schemaVersion: '1.2.0',
  title: `Graphe e2e ${id}`,
  nodes: [
    {
      id: 'START',
      speaker: 'Forgeron',
      line: longLine,
      choices: [
        { choiceId: 'c-1', text: 'Montrez-moi la lame.', targetNode: 'node-a' },
        { choiceId: 'c-2', text: 'Parlez-moi du marteau.', targetNode: 'node-b' },
      ],
    },
    { id: 'node-a', title: 'La lame', speaker: 'Forgeron', line: 'Elle chante encore.', choices: [{ choiceId: 'c-3', text: 'Belle.' }] },
    { id: 'node-b', title: 'Le marteau', speaker: 'Forgeron', line: 'Il pèse son poids.', choices: [{ choiceId: 'c-4', text: 'Merci.' }] },
  ],
})

/** Positions du graphe historique : `node-b` à gauche de `node-a`. */
const topToBottom: Record<string, Point> = {
  START: { x: 0, y: 0 },
  'node-a': { x: 400, y: 400 },
  'node-b': { x: -400, y: 400 },
}

async function seedLayout(request: APIRequestContext, id: string, layout: Layout): Promise<void> {
  let revision = 1
  for (let attempt = 0; attempt < 8; attempt++) {
    const res = await request.put(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}/layout`, {
      data: { layout, revision },
    })
    if (res.ok()) return
    if (res.status() !== 409) throw new Error(`Seed layout ${res.status()}: ${await res.text()}`)
    const body = (await res.json().catch(() => ({}))) as { revision?: number }
    revision = body.revision ?? revision + 1
  }
  throw new Error(`Seed layout: trop de conflits pour ${id}`)
}

async function serverLayout(request: APIRequestContext, id: string): Promise<Layout> {
  const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}/layout`)
  return ((await res.json()) as { layout?: Layout }).layout ?? {}
}

async function storePosition(page: Page, nodeId: string): Promise<Point | null> {
  return page.evaluate((id) => {
    const api = (window as unknown as {
      __graphStoreE2E?: { getState: () => { nodes: Array<{ id: string; position: Point }> } }
    }).__graphStoreE2E
    return api?.getState().nodes.find((n) => n.id === id)?.position ?? null
  }, nodeId)
}

/** Centre la vue sur une carte à 100 % : palier « écrire », carte rendue. */
async function focusAtFullZoom(page: Page, nodeId: string): Promise<void> {
  await page.evaluate((id) => {
    const view = (window as unknown as {
      __graphViewStoreE2E?: {
        getState: () => {
          reactFlowInstance: { fitView: (options: Record<string, unknown>) => void } | null
        }
      }
    }).__graphViewStoreE2E
    view?.getState().reactFlowInstance?.fitView({ nodes: [{ id }], minZoom: 1, maxZoom: 1 })
  }, nodeId)
  await expect(page.locator(`.react-flow__node[data-id="${nodeId}"] [data-card="text"]`)).toHaveAttribute(
    'data-tier',
    'write',
    { timeout: E2E_MS.ui },
  )
}

async function openSceneGraph(page: Page, request: APIRequestContext, id: string, layout?: Layout) {
  await seedDocumentWithRetry(request, API_BASE, id, document(id))
  if (layout) await seedLayout(request, id, layout)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=graphe`)
  await expect(page.locator('.react-flow__node[data-id="START"] [data-card="text"]')).toBeVisible({
    timeout: E2E_MS.graphLoad,
  })
}

test.describe('Graphe de la scène — cartes de texte (story 20.7)', () => {
  test.afterEach(async ({ request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  })

  test('cartes de 360 px de gauche à droite ; seul l’en-tête glisse ; /graph-editor garde ses positions', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openSceneGraph(page, request, id, { nodes: topToBottom })

    const start = page.locator('.react-flow__node[data-id="START"] [data-card="text"]')
    expect(await start.evaluate((el) => (el as HTMLElement).offsetWidth)).toBe(360)
    await expect(page.locator('.react-flow__edge-text')).toHaveCount(0)

    // Première ouverture : disposition des cartes rangée sous `nodesLR`, `nodes` intact.
    await expect
      .poll(async () => Boolean((await serverLayout(request, id)).nodesLR?.START), { timeout: E2E_MS.graphLoad })
      .toBe(true)
    const opened = await serverLayout(request, id)
    expect(opened.nodes).toMatchObject(topToBottom)
    expect(opened.nodesLR?.['node-a']?.x).toBeGreaterThan((opened.nodesLR?.START?.x ?? 0) + 360)

    // L'ouverture sélectionne START : sa réplique défile, sans fondu ; désélectionnée, le fondu revient.
    await focusAtFullZoom(page, 'START')
    await expect(start.getByTestId('text-card-grip')).toHaveText('⋮⋮')
    await expect(start.getByTestId('text-card-line')).toHaveCSS('overflow-y', 'auto')
    await expect(start.getByTestId('text-card-read-all')).toHaveCount(0)
    await page.locator('.react-flow__pane').click({ position: { x: 8, y: 8 } })
    await expect(start.getByTestId('text-card-read-all')).toHaveText('▾ LIRE TOUT · CLIC')

    await focusAtFullZoom(page, 'node-a')
    const card = page.locator('.react-flow__node[data-id="node-a"]')
    const before = (await storePosition(page, 'node-a')) as Point

    // Glisser dans le texte : la carte ne bouge pas.
    const line = (await card.getByTestId('text-card-line').boundingBox())!
    await page.mouse.move(line.x + 20, line.y + line.height / 2)
    await page.mouse.down()
    await page.mouse.move(line.x + 220, line.y + line.height / 2 + 80, { steps: 10 })
    await page.mouse.up()
    expect(await storePosition(page, 'node-a')).toEqual(before)

    // Glisser sur une réponse (loin de son port) : la carte ne bouge pas non plus.
    const choice = (await card.getByTestId('text-card-choice').first().boundingBox())!
    await page.mouse.move(choice.x + 40, choice.y + choice.height / 2)
    await page.mouse.down()
    await page.mouse.move(choice.x + 240, choice.y + choice.height / 2 + 80, { steps: 10 })
    await page.mouse.up()
    expect(await storePosition(page, 'node-a')).toEqual(before)

    // Glisser par l'en-tête : la carte bouge et l'enregistrement suit, sous `nodesLR`.
    const header = (await card.getByTestId('text-card-header').boundingBox())!
    await page.mouse.move(header.x + 40, header.y + header.height / 2)
    await page.mouse.down()
    await page.mouse.move(header.x + 240, header.y + header.height / 2 + 120, { steps: 12 })
    await page.mouse.up()
    await expect.poll(async () => (await storePosition(page, 'node-a'))?.x).toBeGreaterThan(before.x + 100)
    const moved = (await storePosition(page, 'node-a')) as Point
    await expect
      .poll(async () => (await serverLayout(request, id)).nodesLR?.['node-a'], { timeout: E2E_MS.graphLoad })
      .toEqual(moved)
    expect((await serverLayout(request, id)).nodes).toMatchObject(topToBottom)

    // Même dialogue hors scène : graphe historique, positions `nodes`.
    await page.goto(`/graph-editor/${encodeURIComponent(id)}`)
    await expect(page.locator('.react-flow__node[data-id="START"]')).toBeVisible({ timeout: E2E_MS.graphLoad })
    await expect(page.locator('[data-card="text"]')).toHaveCount(0)
    await expect.poll(() => storePosition(page, 'node-a')).toEqual(topToBottom['node-a'])
  })

  test('carte à valider : « Garder » depuis son pied', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openSceneGraph(page, request, id)

    // L'état « à valider » naît d'une génération (LLM) : posé ici directement dans le store.
    await page.evaluate(() => {
      const api = (window as unknown as {
        __graphStoreE2E?: {
          getState: () => { nodes: Array<{ id: string; data: Record<string, unknown> }> }
          setState: (partial: Record<string, unknown>) => void
        }
      }).__graphStoreE2E
      const nodes = api?.getState().nodes ?? []
      api?.setState({
        nodes: nodes.map((n) => (n.id === 'node-a' ? { ...n, data: { ...n.data, status: 'pending' } } : n)),
      })
    })
    await focusAtFullZoom(page, 'node-a')

    const card = page.locator('.react-flow__node[data-id="node-a"] [data-card="text"]')
    await expect(card).toHaveAttribute('data-status', 'pending')
    const footer = card.getByTestId('text-card-pending-actions')
    await expect(footer.getByRole('button')).toHaveText(['Garder', 'Régénérer', 'Rejeter'])

    await footer.getByRole('button', { name: 'Garder' }).click()
    await expect(card).toHaveAttribute('data-status', 'accepted', { timeout: E2E_MS.ui })
    await expect(footer).toHaveCount(0)
  })

  test("« De haut en bas (ordre d'avant) » : frères rangés comme avant, sous nodesLR", async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openSceneGraph(page, request, id, { nodes: topToBottom })
    await expect
      .poll(async () => Boolean((await serverLayout(request, id)).nodesLR?.START), { timeout: E2E_MS.graphLoad })
      .toBe(true)

    await page.getByRole('button', { name: 'Auto-layout (Dagre) — choisir la direction' }).click()
    const listbox = page.getByRole('listbox', { name: 'Direction du layout' })
    await expect(listbox.getByRole('option', { name: 'De gauche à droite' })).toBeVisible()
    await expect(listbox.getByRole('option', { name: /^(TB|BT|RL) / })).toHaveCount(0)
    await listbox.getByRole('option', { name: "De haut en bas (ordre d'avant)" }).click()

    await expect
      .poll(async () => {
        const [s, a, b] = await Promise.all(['START', 'node-a', 'node-b'].map((n) => storePosition(page, n)))
        return Boolean(s && a && b && a.y > s.y && b.y > s.y && b.x + 360 <= a.x)
      })
      .toBe(true)
    const laidOut = (await storePosition(page, 'node-a')) as Point
    await expect
      .poll(async () => (await serverLayout(request, id)).nodesLR?.['node-a'], { timeout: E2E_MS.graphLoad })
      .toEqual(laidOut)
    expect((await serverLayout(request, id)).nodes).toMatchObject(topToBottom)
    expect((await serverLayout(request, id)).nodesLRDirection).toBe('TB')

    // Réouverture : « Disposer ▾ » montre la direction enregistrée.
    await page.reload()
    await expect(page.locator('.react-flow__node[data-id="START"] [data-card="text"]')).toBeVisible({
      timeout: E2E_MS.graphLoad,
    })
    await page.getByRole('button', { name: 'Auto-layout (Dagre) — choisir la direction' }).click()
    await expect(
      page
        .getByRole('listbox', { name: 'Direction du layout' })
        .getByRole('option', { name: "De haut en bas (ordre d'avant)" })
    ).toHaveAttribute('aria-selected', 'true', { timeout: E2E_MS.graphLoad })
  })
})
