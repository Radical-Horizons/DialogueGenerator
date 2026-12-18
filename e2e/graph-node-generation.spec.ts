/**
 * Tests E2E pour la génération de nœuds depuis le graphe (Story 0.5.5, repris en 20.11 lot D).
 *
 * Depuis le retrait de la modale de génération (20.11 lot D), tout geste « générer » du graphe ouvre
 * l'emplacement à écrire de la carte (consigne, CTRL+↵, job diffusé) :
 * - AC#1 : Actions ▾ › « Générer nœud » → emplacement de la 1re réponse libre → nœud relié au choix
 * - AC#2 : formulaire de l'onglet Édition (NodeEditorPanel, section Graphe de `/`), appel direct
 * - AC#3 : réponses libres écrites l'une après l'autre (plus de lot « pour tous les choix » ici)
 * - AC#5 : nextNode (réplique sans réponse) par l'emplacement « SUITE »
 * - AC#7 : targetNode et nextNode pointent vers des nœuds existants
 * - AC#8 : seules les réponses libres proposent d'être écrites ; rien à écrire → message, aucun appel
 * - pied de l'inspecteur de la section Graphe de `/` : mène à la scène, emplacement ouvert
 *
 * Chaque test sème son propre dialogue (`seedDocumentWithRetry`). Les jobs (`generate-node/jobs`)
 * et l'appel direct de l'onglet Édition sont simulés au contrat de l'API : ce qui est testé ici est
 * le parcours UI et la liaison parent → nœud, responsabilité du front — pas la qualité du texte LLM
 * (couverte par `@e2e-llm`).
 */
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test'

import {
  gotoSceneGraphAndWaitForDocument,
  showCardAtFullZoom,
  openDashboardGraphTabAndSelectDocument,
  openNodeEditor,
  seedDocumentWithRetry,
  uniqueE2EDocumentId,
} from './helpers'
import {
  completeEvent,
  draftEvent,
  mockWriteSlotJobs,
  singleNodeResult,
  type WriteSlotJobMock,
} from './helpers/writeSlotJob'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'
import { triggerGraphSave } from './trigger-graph-save'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const FIXTURE_PREFIX = 'e2e-graph-node-gen'

const ROOT_ID = 'START'
const LINEAR_ID = 'node-e2e-linear'
const FULL_ID = 'node-e2e-full'
const LINKED_CHOICE_INDEX = 2

const FIXTURE_DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: ROOT_ID,
      speaker: 'E2E',
      line: 'Racine avec trois réponses.',
      choices: [
        { choiceId: 'e2e_free_a', text: 'Première réponse libre' },
        { choiceId: 'e2e_free_b', text: 'Deuxième réponse libre' },
        { choiceId: 'e2e_linked', text: 'Réponse déjà reliée', targetNode: LINEAR_ID },
      ],
    },
    {
      id: LINEAR_ID,
      speaker: 'E2E',
      line: 'Nœud linéaire sans réponse.',
    },
    {
      id: FULL_ID,
      speaker: 'E2E',
      line: 'Nœud dont tout est relié.',
      choices: [{ choiceId: 'e2e_full', text: 'Retour', targetNode: LINEAR_ID }],
    },
  ],
}

interface UnityChoice {
  choiceId?: string
  text?: string
  targetNode?: string
}

interface UnityNode {
  id: string
  nextNode?: string
  choices?: UnityChoice[]
}

interface GenerateNodeCall {
  parent_node_id: string
  parent_node_content?: { choices?: UnityChoice[] }
  target_choice_index?: number | null
  generate_all_choices?: boolean
}

/** Réplique du nœud simulé n° `n` (pour la retrouver dans l'inspecteur). */
function generatedLine(n: number): string {
  return `Réplique générée E2E ${n}`
}

/**
 * Simule `POST /graph/generate-node` au contrat de l'API et enregistre chaque requête.
 * Ids `node-e2e-gen-1`, `-2`… dans l'ordre des nœuds renvoyés.
 */
async function mockGenerateNode(page: Page): Promise<GenerateNodeCall[]> {
  const calls: GenerateNodeCall[] = []
  let seq = 0
  const makeNode = () => {
    seq += 1
    return { id: `node-e2e-gen-${seq}`, speaker: 'E2E', line: generatedLine(seq), choices: [] }
  }
  await page.route('**/api/v1/unity-dialogues/graph/generate-node', async (route) => {
    const body = route.request().postDataJSON() as GenerateNodeCall
    calls.push(body)
    const parentId = body.parent_node_id
    const choices = body.parent_node_content?.choices ?? []

    if (body.generate_all_choices) {
      const free = choices
        .map((choice, index) => ({ choice, index }))
        .filter(({ choice }) => !choice.targetNode || choice.targetNode === 'END')
      const nodes = free.map(() => makeNode())
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          node: nodes[0] ?? null,
          nodes: nodes.length > 1 ? nodes : null,
          suggested_connections: free.map(({ index }, k) => ({
            from: parentId,
            to: nodes[k].id,
            via_choice_index: index,
            connection_type: 'choice',
          })),
          parent_node_id: parentId,
          batch_count: nodes.length,
          generated_choices_count: nodes.length,
          connected_choices_count: choices.length - free.length,
          failed_choices_count: 0,
          total_choices_count: choices.length,
        }),
      })
      return
    }

    const node = makeNode()
    const connection =
      typeof body.target_choice_index === 'number'
        ? { from: parentId, to: node.id, via_choice_index: body.target_choice_index, connection_type: 'choice' }
        : { from: parentId, to: node.id, connection_type: 'nextNode' }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ node, suggested_connections: [connection], parent_node_id: parentId }),
    })
  })
  return calls
}

async function loginIfNeeded(page: Page): Promise<void> {
  await page.goto('/scene')
  const onLogin = await page
    .getByRole('heading', { name: /connexion/i })
    .isVisible({ timeout: E2E_MS.probe })
    .catch(() => false)
  if (onLogin) {
    await page.getByLabel(/nom d'utilisateur/i).fill('admin')
    await page.getByLabel(/mot de passe/i).fill('admin123')
    await page.getByRole('button', { name: /se connecter/i }).click()
    await expect(page).toHaveURL(/\/scene(\?|$)/, { timeout: E2E_MS.authRedirect })
  }
}

/**
 * Jobs diffusés simulés : le job n° `n` écrit `node-e2e-gen-n`, relié à la réponse visée par la
 * requête (`target_choice_index`) ou à `nextNode`.
 */
async function mockGenerationJobs(page: Page): Promise<WriteSlotJobMock> {
  return mockWriteSlotJobs(page, {
    events: (index, request) => {
      const n = index + 1
      const choiceIndex = typeof request.target_choice_index === 'number' ? request.target_choice_index : null
      return [
        draftEvent(generatedLine(n), { tokens: 6 }),
        completeEvent(
          singleNodeResult(
            String(request.parent_node_id),
            { id: `node-e2e-gen-${n}`, line: generatedLine(n) },
            { choiceIndex },
          ),
        ),
      ]
    },
  })
}

/** Actions ▾ › « Générer nœud » : ouvre l'emplacement à écrire de la carte sélectionnée. */
async function openSlotFromActions(page: Page, nodeId: string): Promise<Locator> {
  const actions = page.getByTestId('btn-actions-dropdown')
  await expect(actions).toBeEnabled({ timeout: E2E_MS.graphCanvas })
  await actions.click()
  await page.getByRole('menuitem', { name: /Générer nœud/i }).click()
  const slot = graphNode(page, nodeId).getByTestId('card-write-slot')
  await expect(slot).toBeVisible({ timeout: E2E_MS.control })
  return slot
}

/** Consigne, CTRL+↵ : le job part. */
async function writeSlot(slot: Locator, instructions: string): Promise<void> {
  await slot.getByTestId('write-slot-instructions').fill(instructions)
  await slot.getByTestId('write-slot-instructions').press('Control+Enter')
}

/** Cible d'un lien, `null` si le lien est libre (`END` ou absent : deux écritures du même « rien »). */
function linkTarget(target: string | undefined): string | null {
  return target && target !== 'END' ? target : null
}

async function readPersistedNodes(request: APIRequestContext, documentId: string): Promise<UnityNode[]> {
  const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(documentId)}`)
  if (!res.ok()) return []
  const body = (await res.json()) as { document?: { nodes?: UnityNode[] } }
  return body.document?.nodes ?? []
}

function graphNode(page: Page, nodeId: string): Locator {
  return page.getByTestId('graph-editor').locator(`.react-flow__node[data-id="${nodeId}"]`)
}

/** Clic sur un nœud du canvas, puis attente de sa sélection. */
async function selectNode(page: Page, nodeId: string): Promise<void> {
  const node = graphNode(page, nodeId)
  await expect(node).toBeVisible({ timeout: E2E_MS.graphCanvas })
  await node.click()
  await expect(node).toHaveClass(/selected/, { timeout: E2E_MS.short })
}

/**
 * Scène : la carte à 100 % (palier « écrire », seule vue qui garde le canvas rendu autour d'elle
 * après un recentrage sur une carte générée), puis sélection par son en-tête.
 */
async function selectSceneCard(page: Page, nodeId: string): Promise<void> {
  const card = await showCardAtFullZoom(page, nodeId)
  await card.getByTestId('text-card-header').click()
  await expect(card).toHaveClass(/selected/, { timeout: E2E_MS.short })
}

/** Section « Génération IA » du formulaire de nœud, dépliée. */
async function expandEditorGeneration(inspector: Locator): Promise<void> {
  await inspector.getByRole('button', { name: 'Afficher', exact: true }).click()
  await expect(inspector.getByPlaceholder(/Décrivez ce que vous voulez générer/i)).toBeVisible({
    timeout: E2E_MS.control,
  })
}

test.describe('Graph Node Generation (Story 0.5.5)', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let fixtureId = ''
  let generateCalls: GenerateNodeCall[] = []
  let jobs: WriteSlotJobMock

  test.beforeAll(async ({ request }) => {
    // Même garde que la suite @e2e-llm : `checkBudget` bloque la génération à 100 %,
    // même quand la réponse est simulée.
    const budgetRes = await request.get(`${API_BASE}/api/v1/costs/budget`)
    expect(budgetRes.ok(), 'Budget illisible (API). Voir docs/troubleshooting/e2e-llm.md.').toBe(true)
    const budget = (await budgetRes.json()) as { quota: number; percentage: number }
    if (budget.quota <= 0 || budget.percentage >= 100) {
      const putRes = await request.put(`${API_BASE}/api/v1/costs/budget`, { data: { quota: 50 } })
      expect(putRes.ok(), 'Budget épuisé et remise à 50 impossible.').toBe(true)
    }
  })

  test.beforeEach(async ({ page, request }, testInfo) => {
    fixtureId = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, FIXTURE_DOC)
    generateCalls = await mockGenerateNode(page)
    jobs = await mockGenerationJobs(page)
  })

  test.afterEach(async ({ request }) => {
    const res = await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`)
    if (!res.ok() && res.status() !== 404) {
      const text = await res.text().catch(() => '')
      throw new Error(`Cleanup DELETE failed ${res.status()}: ${text}`)
    }
  })

  /** Scène du dialogue, vue Graphe : les trois cartes sont dans le canvas. */
  async function openScene(page: Page): Promise<void> {
    await gotoSceneGraphAndWaitForDocument(page, fixtureId)
    for (const id of [ROOT_ID, LINEAR_ID, FULL_ID]) {
      await expect(graphNode(page, id)).toBeVisible({ timeout: E2E_MS.graphCanvas })
    }
  }

  /**
   * Section Graphe de `/` (réglage « Ancien éditeur » posé par le helper, story 20.15) : dialogue
   * ouvert, nœuds dans le canvas.
   */
  async function openGraphSection(page: Page): Promise<void> {
    await loginIfNeeded(page)
    await openDashboardGraphTabAndSelectDocument(page, fixtureId)
    await expect(graphNode(page, ROOT_ID)).toBeVisible({ timeout: E2E_MS.graphCanvas })
    await expect(graphNode(page, LINEAR_ID)).toBeVisible({ timeout: E2E_MS.graphCanvas })
  }

  test('AC#1: « Générer nœud » ouvre l’emplacement de la première réponse libre, le nœud généré y est relié', async ({
    page,
    request,
  }) => {
    await openScene(page)
    await selectSceneCard(page, ROOT_ID)
    const slot = await openSlotFromActions(page, ROOT_ID)
    await expect(slot).toContainText('SUITE · RÉP. 01')
    await writeSlot(slot, 'Continue la conversation de manière naturelle')

    await expect.poll(() => jobs.requests.length, { timeout: E2E_MS.graphCanvas }).toBe(1)
    expect(jobs.requests[0]).toMatchObject({ parent_node_id: ROOT_ID, target_choice_index: 0 })
    expect(String(jobs.requests[0].user_instructions)).toContain('Continue la conversation de manière naturelle')
    expect(generateCalls).toHaveLength(0)
    await expect(graphNode(page, 'node-e2e-gen-1')).toBeVisible({ timeout: E2E_MS.graphFlow })

    await expect
      .poll(async () => {
        const root = (await readPersistedNodes(request, fixtureId)).find((n) => n.id === ROOT_ID)
        return root?.choices?.map((c) => linkTarget(c.targetNode))
      }, { timeout: E2E_MS.savePut })
      .toEqual(['node-e2e-gen-1', null, LINEAR_ID])
  })

  test('AC#2: Génération depuis éditeur de dialogue (NodeEditorPanel)', async ({ page, request }) => {
    await openGraphSection(page)
    await selectNode(page, LINEAR_ID)
    const inspector = await openNodeEditor(page)
    await expandEditorGeneration(inspector)
    await inspector.getByPlaceholder(/Décrivez ce que vous voulez générer/i).fill('Génère la suite de ce dialogue')
    await inspector.getByRole('button', { name: 'Générer la suite (nextNode)', exact: true }).click()

    await expect(page.getByText('Nœud généré avec succès')).toBeVisible({ timeout: E2E_MS.graphFlow })
    expect(generateCalls).toHaveLength(1)
    expect(generateCalls[0].parent_node_id).toBe(LINEAR_ID)
    expect(generateCalls[0].target_choice_index ?? null).toBeNull()
    // Le nouveau nœud est sélectionné et centré (focusNode).
    await expect(graphNode(page, 'node-e2e-gen-1')).toHaveClass(/selected/, { timeout: E2E_MS.short })

    await triggerGraphSave(page)
    await expect
      .poll(async () => {
        const linear = (await readPersistedNodes(request, fixtureId)).find((n) => n.id === LINEAR_ID)
        return linkTarget(linear?.nextNode)
      }, { timeout: E2E_MS.savePut })
      .toBe('node-e2e-gen-1')
  })

  test('AC#3: les réponses libres s’écrivent l’une après l’autre, chaque génération reliée à sa réponse', async ({
    page,
    request,
  }) => {
    await openScene(page)
    for (const [round, choiceIndex] of [0, 1].entries()) {
      await selectSceneCard(page, ROOT_ID)
      const slot = await openSlotFromActions(page, ROOT_ID)
      await expect(slot).toContainText(`SUITE · RÉP. 0${choiceIndex + 1}`)
      await writeSlot(slot, 'Continue pour tous les choix')
      await expect.poll(() => jobs.requests.length, { timeout: E2E_MS.graphCanvas }).toBe(round + 1)
      expect(jobs.requests[round]).toMatchObject({ parent_node_id: ROOT_ID, target_choice_index: choiceIndex })
      await expect(graphNode(page, `node-e2e-gen-${round + 1}`)).toBeVisible({ timeout: E2E_MS.graphFlow })
    }

    await expect
      .poll(async () => {
        const root = (await readPersistedNodes(request, fixtureId)).find((n) => n.id === ROOT_ID)
        return root?.choices?.map((c) => linkTarget(c.targetNode))
      }, { timeout: E2E_MS.savePut })
      .toEqual(['node-e2e-gen-1', 'node-e2e-gen-2', LINEAR_ID])
  })

  test('AC#5: Génération nextNode (navigation linéaire) par l’emplacement « SUITE »', async ({ page, request }) => {
    await openScene(page)
    await selectSceneCard(page, LINEAR_ID)
    const slot = await openSlotFromActions(page, LINEAR_ID)
    await expect(slot).toContainText('SUITE')
    await writeSlot(slot, 'Continue la conversation linéairement')

    await expect.poll(() => jobs.requests.length, { timeout: E2E_MS.graphCanvas }).toBe(1)
    expect(jobs.requests[0].parent_node_id).toBe(LINEAR_ID)
    expect(jobs.requests[0].target_choice_index ?? null).toBeNull()
    await expect(graphNode(page, 'node-e2e-gen-1')).toBeVisible({ timeout: E2E_MS.graphFlow })

    await expect
      .poll(async () => {
        const linear = (await readPersistedNodes(request, fixtureId)).find((n) => n.id === LINEAR_ID)
        return linkTarget(linear?.nextNode)
      }, { timeout: E2E_MS.savePut })
      .toBe('node-e2e-gen-1')
  })

  test('AC#7: Validation que targetNode et nextNode pointent vers des nœuds existants', async ({ page, request }) => {
    // Une génération par type de lien : nextNode (réplique sans réponse) puis choix (emplacement).
    await openScene(page)
    await selectSceneCard(page, LINEAR_ID)
    await writeSlot(await openSlotFromActions(page, LINEAR_ID), 'Suite linéaire')
    await expect(graphNode(page, 'node-e2e-gen-1')).toBeVisible({ timeout: E2E_MS.graphFlow })

    await selectSceneCard(page, ROOT_ID)
    await writeSlot(await openSlotFromActions(page, ROOT_ID), 'Première réponse')
    await expect(graphNode(page, 'node-e2e-gen-2')).toBeVisible({ timeout: E2E_MS.graphFlow })
    expect(jobs.requests).toHaveLength(2)

    // La sauvegarde relance la validation serveur (`persistenceSlice` → POST /graph/validate).
    const validateAfterSave = page.waitForResponse(
      (r) =>
        r.url().includes('/api/v1/unity-dialogues/graph/validate') &&
        r.request().method() === 'POST',
      { timeout: E2E_MS.savePut }
    )
    await triggerGraphSave(page)
    const validation = (await (await validateAfterSave).json()) as {
      errors: Array<{ type: string; node_id?: string; target?: string }>
      warnings: Array<{ type: string }>
    }
    expect(validation.errors.filter((e) => e.type === 'broken_reference')).toEqual([])

    // Le document écrit ne référence que des nœuds existants.
    await expect
      .poll(async () => {
        const nodes = await readPersistedNodes(request, fixtureId)
        const ids = new Set(nodes.map((n) => n.id))
        const refs = nodes
          .flatMap((n) => [n.nextNode, ...(n.choices ?? []).map((c) => c.targetNode)])
          .map(linkTarget)
          .filter((ref): ref is string => ref !== null)
        return {
          refs: refs.sort(),
          dangling: refs.filter((ref) => !ids.has(ref)),
        }
      }, { timeout: E2E_MS.savePut })
      .toEqual({
        refs: [LINEAR_ID, LINEAR_ID, 'node-e2e-gen-1', 'node-e2e-gen-2'].sort(),
        dangling: [],
      })
  })

  test('AC#8: seules les réponses libres s’écrivent (la reliée est sautée) ; rien à écrire → message, aucun appel', async ({
    page,
  }) => {
    await openScene(page)
    // Les deux réponses libres de START passent l'une après l'autre ; la 3e, déjà reliée, jamais.
    for (const [round, choiceIndex] of [0, 1].entries()) {
      await selectSceneCard(page, ROOT_ID)
      const slot = await openSlotFromActions(page, ROOT_ID)
      await expect(slot).toContainText(`SUITE · RÉP. 0${choiceIndex + 1}`)
      await writeSlot(slot, 'Une réponse libre')
      await expect.poll(() => jobs.requests.length, { timeout: E2E_MS.graphCanvas }).toBe(round + 1)
      expect(jobs.requests[round].target_choice_index).toBe(choiceIndex)
      await expect(graphNode(page, `node-e2e-gen-${round + 1}`)).toBeVisible({ timeout: E2E_MS.graphFlow })
    }

    // Plus aucune réponse libre sur START, ni rien d'ouvert sur la carte « tout relié » : le geste
    // n'ouvre rien et aucun appel ne part.
    for (const id of [ROOT_ID, FULL_ID]) {
      await selectSceneCard(page, id)
      await page.getByTestId('btn-actions-dropdown').click()
      await page.getByRole('menuitem', { name: /Générer nœud/i }).click()
      await expect(page.getByText('Rien à écrire sur cette réplique').last()).toBeVisible({ timeout: E2E_MS.toastUi })
      await expect(page.getByTestId('card-write-slot')).toHaveCount(0)
    }
    expect(jobs.requests).toHaveLength(2)
    expect(generateCalls).toHaveLength(0)
  })

  test('Génération depuis ChoiceEditor dans NodeEditorPanel', async ({ page, request }) => {
    await openGraphSection(page)
    await selectNode(page, ROOT_ID)
    const inspector = await openNodeEditor(page)
    // « Générer » n'est proposé que sur les choix libres (#1, #2), pas sur le choix relié.
    const choiceGenerate = inspector.getByTitle('Générer la suite pour ce choix')
    await expect(choiceGenerate).toHaveCount(2)
    await choiceGenerate.first().click()

    await expect(page.getByText('Nœud généré avec succès')).toBeVisible({ timeout: E2E_MS.graphFlow })
    expect(generateCalls).toHaveLength(1)
    expect(generateCalls[0].parent_node_id).toBe(ROOT_ID)
    expect(generateCalls[0].target_choice_index).toBe(0)
    // Focus automatique : le nouveau nœud est sélectionné et l'inspecteur montre sa réplique.
    await expect(graphNode(page, 'node-e2e-gen-1')).toHaveClass(/selected/, { timeout: E2E_MS.short })
    await expect(page.getByTestId('graph-inspector')).toContainText(generatedLine(1))

    await triggerGraphSave(page)
    await expect
      .poll(async () => {
        const root = (await readPersistedNodes(request, fixtureId)).find((n) => n.id === ROOT_ID)
        return linkTarget(root?.choices?.[0]?.targetNode)
      }, { timeout: E2E_MS.savePut })
      .toBe('node-e2e-gen-1')
  })

  test('« Générer la suite » du pied de l’inspecteur (section Graphe de `/`) mène à la scène, emplacement ouvert', async ({
    page,
    request,
  }) => {
    await openGraphSection(page)
    await selectNode(page, ROOT_ID)
    await page.getByTestId('graph-inspector').getByRole('button', { name: /Générer la suite/ }).first().click()

    await expect(page).toHaveURL(/\/scene\?.*vue=graphe/, { timeout: E2E_MS.graphField })
    const slot = graphNode(page, ROOT_ID).getByTestId('card-write-slot')
    await expect(slot).toBeVisible({ timeout: E2E_MS.documentLoad })
    await expect(slot).toContainText('SUITE · RÉP. 01')
    await writeSlot(slot, 'Depuis l’inspecteur')

    await expect.poll(() => jobs.requests.length, { timeout: E2E_MS.graphCanvas }).toBe(1)
    expect(jobs.requests[0]).toMatchObject({ parent_node_id: ROOT_ID, target_choice_index: 0 })
    await expect
      .poll(async () => {
        const root = (await readPersistedNodes(request, fixtureId)).find((n) => n.id === ROOT_ID)
        return linkTarget(root?.choices?.[0]?.targetNode)
      }, { timeout: E2E_MS.savePut })
      .toBe('node-e2e-gen-1')
  })
})
