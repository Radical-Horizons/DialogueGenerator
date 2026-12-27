/**
 * Tests E2E du streaming de génération dans l'emplacement à écrire (story 20.11, lots A à D).
 *
 * Le flux se lit dans l'emplacement pointillé de la carte : le brouillon
 * s'affiche au fil de l'eau, la trace se déplie (`TRACE ▸`), « Interrompre » coupe la génération
 * (POST …/cancel), le résultat est un nœud exploitable.
 *
 * Le job diffusé est simulé (`helpers/writeSlotJob.ts`, flux progressif par reconnexion, un
 * événement par réponse) : aucun appel LLM, plus de garde `E2E_FULL_GENERATION`.
 */
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'

import { gotoSceneGraphAndWaitForDocument, seedDocumentWithRetry, showCardAtFullZoom, uniqueE2EDocumentId } from './helpers'
import {
  completeEvent,
  draftEvent,
  mockWriteSlotJobs,
  traceEvent,
  type WriteSlotJobMock,
} from './helpers/writeSlotJob'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const FIXTURE_PREFIX = 'e2e-slot-stream'
const BRIEF =
  "Vessine demande au patient d'où vient sa greffe. Ton retenu, phrases courtes, deux réponses possibles."

const FIRST_DRAFT = 'Vessine ajuste ses gants.'
const SECOND_DRAFT = 'Vessine ajuste ses gants. « D’où vient cette greffe ? »'
const TRACE = 'Elle pose la question sans détour.'
const FINAL_LINE = 'Vessine ajuste ses gants. « D’où vient cette greffe, exactement ? »'
const GENERATED_ID = 'node-stream-e2e'

const FIXTURE_DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      speaker: 'Vessine',
      line: 'Le patient se redresse.',
      choices: [{ choiceId: 'e2e_ask', text: 'Demander d’où vient la greffe' }],
    },
  ],
}

const streamingEvents = [
  draftEvent(FIRST_DRAFT, { tokens: 8, costUsd: 0.001 }),
  traceEvent(TRACE),
  draftEvent(SECOND_DRAFT, { tokens: 20, costUsd: 0.002 }),
]

const completionOf = (parentNodeId: string) =>
  completeEvent(
    {
      node: {
        id: GENERATED_ID,
        speaker: 'Vessine',
        line: FINAL_LINE,
        choices: [{ choiceId: 'e2e_a', text: 'De l’arrière-pays.' }, { choiceId: 'e2e_b', text: 'Je ne sais plus.' }],
      },
      suggested_connections: [
        { from: parentNodeId, to: GENERATED_ID, via_choice_index: 0, connection_type: 'choice' },
      ],
      parent_node_id: parentNodeId,
    },
    { costUsd: 0.004 },
  )

test.describe('Génération — streaming dans l’emplacement à écrire', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let fixtureId = ''
  let jobs: WriteSlotJobMock

  test.beforeEach(async ({ page, request }, testInfo) => {
    // À 720 px de haut, la barre de zoom recouvre le pied de l'emplacement (polices de la CI).
    await page.setViewportSize({ width: 1440, height: 900 })
    fixtureId = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, FIXTURE_DOC)
    // Flux tenu après le brouillon et la trace : l'état intermédiaire se lit à loisir, puis
    // `jobs.append` envoie `complete` (ou l'interruption arrive).
    jobs = await mockWriteSlotJobs(page, {
      progressive: true,
      hold: true,
      events: () => [...streamingEvents],
      // Le serveur rend le brouillon qu'il avait reçu à l'arrêt, que l'emplacement garde.
      cancelResponse: {
        success: true,
        draft: { title: '', line: SECOND_DRAFT, choices: [] },
        cost_engaged_usd: 0.002,
      },
    })
  })

  test.afterEach(async ({ request }) => {
    const res = await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`)
    if (!res.ok() && res.status() !== 404) {
      throw new Error(`Cleanup DELETE failed ${res.status()}: ${await res.text().catch(() => '')}`)
    }
  })

  /** Scène ouverte, emplacement de START ouvert (Actions ▾ › « Générer nœud »), consigne, CTRL+↵. */
  async function askGeneration(page: Page) {
    await gotoSceneGraphAndWaitForDocument(page, fixtureId)
    const card = await showCardAtFullZoom(page, 'START')
    await card.getByTestId('text-card-header').click()
    await page.getByTestId('btn-actions-dropdown').click()
    await page.getByRole('menuitem', { name: /Générer nœud/i }).click()
    const slot = card.getByTestId('card-write-slot')
    await expect(slot).toBeVisible({ timeout: E2E_MS.control })
    await slot.getByTestId('write-slot-instructions').fill(BRIEF)
    await slot.getByTestId('write-slot-instructions').press('Control+Enter')
    return { card, slot }
  }

  async function startGeneration(page: Page) {
    const asked = await askGeneration(page)
    await expect(asked.slot).toHaveAttribute('data-slot-status', 'streaming', { timeout: E2E_MS.ui })
    return asked
  }

  /** Lecture du lot de la scène tenue jusqu'à l'appel de la fonction rendue. */
  async function holdLotReading(page: Page): Promise<() => void> {
    let release = () => {}
    const released = new Promise<void>((resolve) => (release = resolve))
    await page.route(
      (url) => url.pathname.endsWith('/graph/scene-lots') && url.searchParams.get('dialogue_id') === fixtureId,
      async (route) => {
        await released
        await route.continue()
      },
    )
    return release
  }

  test('CTRL+↵ avant que le lot de la scène soit lu : la demande est gardée, puis part seule', async ({ page }) => {
    const release = await holdLotReading(page)
    const { slot } = await askGeneration(page)
    await expect(slot).toHaveAttribute('data-slot-status', 'held', { timeout: E2E_MS.ui })
    await expect(slot.getByTestId('write-slot-blocked')).toContainText('la génération part dès qu’elle est finie')
    await slot.getByTestId('write-slot-instructions').press('Control+Enter')
    expect(jobs.requests).toHaveLength(0)

    release()
    await expect(slot).toHaveAttribute('data-slot-status', 'streaming', { timeout: E2E_MS.ui })
    expect(jobs.requests).toHaveLength(1)
    expect(String(jobs.requests[0].user_instructions)).toContain(BRIEF)
  })

  test('ÉCHAP pendant la lecture du lot : la demande est retirée, la consigne reste', async ({ page }) => {
    const release = await holdLotReading(page)
    const { slot } = await askGeneration(page)
    await expect(slot).toHaveAttribute('data-slot-status', 'held', { timeout: E2E_MS.ui })
    await slot.getByTestId('write-slot-instructions').press('Escape')
    await expect(slot).toHaveAttribute('data-slot-status', 'rest')

    const read = page.waitForResponse((response) => response.url().includes('/graph/scene-lots?'))
    release()
    await read
    await page.waitForTimeout(E2E_MS.viewSettle)
    expect(jobs.requests).toHaveLength(0)
    await expect(slot.getByTestId('write-slot-instructions')).toHaveValue(BRIEF)
  })

  test('AC#1: le brouillon s’écrit au fil du flux, la trace se déplie, puis le résultat devient la réplique', async ({
    page,
    request,
  }) => {
    const { card, slot } = await startGeneration(page)
    expect(jobs.requests).toHaveLength(1)
    expect(String(jobs.requests[0].user_instructions)).toContain(BRIEF)

    // Le brouillon arrive progressivement (un événement par réponse), avant `complete`.
    await expect(slot.getByTestId('write-slot-draft')).toContainText(SECOND_DRAFT, { timeout: E2E_MS.graphField })
    await expect(slot.getByTestId('write-slot-caret')).toBeVisible()
    await expect(slot.getByTestId('write-slot-live')).toHaveText('EN ÉCRITURE')
    await expect(slot.getByTestId('write-slot-received')).toContainText('20')
    await expect(slot.getByTestId('write-slot-interrupt')).toBeVisible()

    // TRACE ▸ : absente tant qu'aucune trace n'est arrivée, repliée par défaut, se déplie.
    const toggle = slot.getByTestId('write-slot-trace-toggle')
    await expect(toggle).toHaveText('TRACE ▸')
    await expect(slot.getByTestId('write-slot-trace')).toHaveCount(0)
    await toggle.click()
    await expect(toggle).toHaveText('TRACE ▾')
    await expect(slot.getByTestId('write-slot-trace')).toContainText(TRACE)

    // Le flux reste ouvert entre deux événements : aucune perte de flux.
    await expect(slot).toHaveAttribute('data-slot-status', 'streaming')

    // Le serveur envoie `complete` : la réplique générée est posée, reliée à la réponse, et arrive
    // en attente de validation dans l'emplacement ; le document garde la réplique et ses réponses.
    jobs.append(0, completionOf('START'))
    const generated = page.locator(`.react-flow__node[data-id="${GENERATED_ID}"]`)
    await expect(generated).toBeVisible({ timeout: E2E_MS.graphField })
    await expect(generated).toContainText('D’où vient cette greffe, exactement ?')
    await expect(generated).toContainText('De l’arrière-pays.')
    await expect(card.getByTestId('card-write-slot')).toHaveCount(0)
    await expect
      .poll(async () => (await persistedNode(request, fixtureId, GENERATED_ID))?.line, { timeout: E2E_MS.savePut })
      .toBe(FINAL_LINE)
    const persisted = await persistedNode(request, fixtureId, GENERATED_ID)
    expect(persisted?.choices?.map((c) => c.text)).toEqual(['De l’arrière-pays.', 'Je ne sais plus.'])
  })

  test('AC#2: « Interrompre » coupe la génération : cancel envoyé, texte reçu gardé, rien n’est écrit', async ({
    page,
    request,
  }) => {
    const { slot } = await startGeneration(page)
    await expect(slot.getByTestId('write-slot-draft')).toContainText(SECOND_DRAFT, { timeout: E2E_MS.graphField })

    await slot.getByTestId('write-slot-interrupt').click()
    await expect.poll(() => jobs.cancelled.length, { timeout: E2E_MS.graphField }).toBe(1)
    expect(jobs.cancelled[0]).toBe(jobs.jobIds[0])

    await expect(slot).toHaveAttribute('data-slot-status', 'interrupted', { timeout: E2E_MS.short })
    await expect(slot.getByTestId('write-slot-interrupt')).toHaveCount(0)
    await expect(slot.getByTestId('write-slot-draft')).toContainText(SECOND_DRAFT)
    await expect(slot.getByTestId('write-slot-discard')).toBeVisible()
    await expect(page.locator(`.react-flow__node[data-id="${GENERATED_ID}"]`)).toHaveCount(0)
    expect(await persistedNode(request, fixtureId, GENERATED_ID)).toBeUndefined()

    // « Retirer » vide l'écrit : l'emplacement ouvert revient au repos, consigne comprise.
    await slot.getByTestId('write-slot-discard').click()
    await expect(slot).toHaveAttribute('data-slot-status', 'rest')
    await expect(slot.getByTestId('write-slot-generate')).toBeVisible()
  })

  test('ÉCHAP dans l’emplacement interrompt aussi la génération', async ({ page }) => {
    const { slot } = await startGeneration(page)
    await expect(slot.getByTestId('write-slot-draft')).toContainText(FIRST_DRAFT, { timeout: E2E_MS.graphField })
    await slot.getByTestId('write-slot-interrupt').focus()
    await page.keyboard.press('Escape')
    await expect.poll(() => jobs.cancelled.length, { timeout: E2E_MS.graphField }).toBe(1)
    await expect(slot).toHaveAttribute('data-slot-status', 'interrupted', { timeout: E2E_MS.short })
  })
})

interface PersistedStreamNode {
  id: string
  line?: string
  choices?: Array<{ text?: string }>
}

async function persistedNode(
  request: APIRequestContext,
  documentId: string,
  nodeId: string,
): Promise<PersistedStreamNode | undefined> {
  const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(documentId)}`)
  if (!res.ok()) return undefined
  const body = (await res.json()) as { document?: { nodes?: PersistedStreamNode[] } }
  return body.document?.nodes?.find((n) => n.id === nodeId)
}
