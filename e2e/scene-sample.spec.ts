/**
 * Scène d'exemple (story 11.4) dans l'app : lue dans les trois vues et au téléphone, jouée jusqu'à
 * chacune de ses fins, dupliquée, masquée et réaffichée ; aucune écriture n'y part jamais.
 * Droits réels d'un compte et d'un invité : `auth.spec.ts`. Aucun appel LLM.
 */
import { test, expect, type Page } from '@playwright/test'

import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'
import { toastText } from './helpers/toast'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const SAMPLE_ID = 'exemple-passeur-du-gue-7c1f4e2a'
const SETTINGS_URL = `${API_BASE}/api/v1/users/me/settings/interface`
const documentUrl = (id: string) => `${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`

interface Choice {
  targetNode?: string
  testCriticalFailureNode?: string
  testFailureNode?: string
  testSuccessNode?: string
  testCriticalSuccessNode?: string
}
interface Reply {
  id: string
  line: string
  choices?: Choice[]
}
interface Step {
  key: string
  issue?: string
}

/** Chaque suite de touches qui mène de l'ouverture à une fin. */
function everyPath(nodes: Reply[], id = nodes[0]!.id): Step[][] {
  const reply = nodes.find((node) => node.id === id)!
  return (reply.choices ?? []).flatMap((choice, i) => {
    const key = String(i + 1)
    const exits: [Step, string | undefined][] = choice.testSuccessNode
      ? [
          [{ key, issue: 'É. CRIT' }, choice.testCriticalFailureNode],
          [{ key, issue: 'ÉCHEC' }, choice.testFailureNode],
          [{ key, issue: 'RÉUSSITE' }, choice.testSuccessNode],
          [{ key, issue: 'R. CRIT' }, choice.testCriticalSuccessNode],
        ]
      : [[{ key }, choice.targetNode]]
    return exits.flatMap(([step, target]) =>
      !target || target === 'END' ? [[step]] : everyPath(nodes, target).map((rest) => [step, ...rest]),
    )
  })
}

/** Écritures et refus qui touchent l'exemple, d'où qu'ils partent. */
function sampleWrites(page: Page): string[] {
  const calls: string[] = []
  page.on('request', (request) => {
    if (request.method() !== 'GET' && request.url().includes(SAMPLE_ID)) calls.push(`${request.method()} ${request.url()}`)
  })
  page.on('response', (response) => {
    if (response.status() === 403) calls.push(`403 ${response.url()}`)
  })
  return calls
}

const createdBy = (page: Page): string[] => {
  const ids: string[] = []
  page.on('response', async (response) => {
    if (response.status() === 201 && /\/documents\/[^/]+\/copy$/.test(new URL(response.url()).pathname))
      ids.push(((await response.json()) as { documentId: string }).documentId)
  })
  return ids
}

test.describe('Scène d’exemple', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let previous: unknown
  let toDelete: string[] = []

  test.beforeEach(async ({ request, page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    previous = ((await (await request.get(SETTINGS_URL)).json()) as Record<string, unknown>).sample_scene
    await request.put(SETTINGS_URL, { data: { sample_scene: { hidden: false } } })
    toDelete = []
  })

  test.afterEach(async ({ request }) => {
    // Le compte local est celui du poste : il retrouve son choix d'avant.
    await request.put(SETTINGS_URL, { data: { sample_scene: previous ?? { hidden: false } } })
    for (const id of toDelete) await request.delete(documentUrl(id))
  })

  test('trois vues lisibles : aucune carte superposée, aucun problème, puces au catalogue, rien n’est écrit', async ({ page, request }) => {
    const calls = sampleWrites(page)
    const nodes = ((await (await request.get(documentUrl(SAMPLE_ID))).json()) as { document: { nodes: Reply[] } }).document.nodes
    await page.goto('/')
    const sample = page.getByTestId('scene-home-sample')
    await expect(sample).toBeVisible({ timeout: E2E_MS.sceneList })
    await sample.getByTestId('scene-home-sample-open').click()
    await expect(page).toHaveURL(new RegExp(SAMPLE_ID), { timeout: E2E_MS.ui })
    await expect(page.getByTestId('scene-read-only-note')).toContainText("LECTURE SEULE · SCÈNE D'EXEMPLE", { timeout: E2E_MS.graphLoad })

    await page.keyboard.press('Alt+2')
    const cards = page.locator('.react-flow__node')
    await expect(cards.first()).toBeVisible({ timeout: E2E_MS.graphLoad })
    // La scène s'ouvre sur sa première réplique, à taille lisible : AJUSTER les montre toutes.
    await page.keyboard.press('Control+0')
    await expect(cards).toHaveCount(nodes.length)
    await expect(page.getByTestId('scene-health-button')).toContainText('AUCUN PROBLÈME')
    const boxes = await cards.evaluateAll((all) =>
      all.map((card) => {
        const { left, right, top, bottom } = card.getBoundingClientRect()
        return { id: card.getAttribute('data-id'), left, right, top, bottom }
      }),
    )
    const overlaps = boxes.flatMap((a, i) =>
      boxes
        .slice(i + 1)
        .filter((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)
        .map((b) => `${a.id} / ${b.id}`),
    )
    expect(overlaps).toEqual([])

    // CTRL+Z, Suppr et glisser : gestes sans bouton, donc sans avertissement visible.
    await cards.first().click({ position: { x: 20, y: 6 } })
    await page.keyboard.press('Delete')
    await page.keyboard.press('Control+z')
    await expect(cards).toHaveCount(nodes.length)

    await page.keyboard.press('Alt+1')
    await expect(page.getByText('Personne ne traverse avant demain.').filter({ visible: true }).first()).toBeVisible()
    await expect(page.locator('main, [data-testid="scene-shell"]').first()).not.toContainText(/hors catalogue/i)
    await expect(page.locator('[title*="ors catalogue"], [aria-label*="ors catalogue"]')).toHaveCount(0)
    expect(calls).toEqual([])
  })

  test('Jouer atteint chacune des fins ; chaque réponse a été testée', async ({ page, request }) => {
    const nodes = ((await (await request.get(documentUrl(SAMPLE_ID))).json()) as { document: { nodes: Reply[] } }).document.nodes
    const paths = everyPath(nodes)
    expect(paths).toHaveLength(17)
    await page.goto(`/scene?scene=${SAMPLE_ID}&vue=jouer`)
    const count = page.getByTestId('scene-play-count')
    await expect(count).toHaveText('PARTIE · AUCUNE RÉPONSE CHOISIE', { timeout: E2E_MS.graphLoad })
    for (const path of paths) {
      for (const [i, step] of path.entries()) {
        await page.keyboard.press(step.key)
        await expect(count).toHaveText(`PARTIE · ${i + 1} ${i > 0 ? 'RÉPONSES CHOISIES' : 'RÉPONSE CHOISIE'}`)
        if (step.issue) {
          const force = page.getByRole('button', { name: new RegExp(`^Forcer l'issue ${step.issue.replace('.', '\\.')}`) })
          if (await force.isEnabled()) await force.click()
        }
      }
      await expect(page.getByTestId('play-end')).toBeVisible()
      await page.keyboard.press('r')
      await expect(count).toHaveText('PARTIE · AUCUNE RÉPONSE CHOISIE')
    }
    await page.keyboard.press('2')
    await page.keyboard.press('2')
    await expect(page.getByTestId('play-end-coverage')).toHaveText(/RÉPONSES TESTÉES (\d+) \/ \1$/)
  })

  test('téléphone : la scène se lit, « Copier la scène » se touche', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/scene?scene=${SAMPLE_ID}&vue=script`)
    const copy = page.getByTestId('scene-read-only-copy')
    await expect(copy).toBeVisible({ timeout: E2E_MS.graphLoad })
    expect((await copy.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  })

  test('« Dupliquer la scène » : la copie part avec la phrase qui vient d’être tapée, et s’écrit à part', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-dupliquer', testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.2.0',
      title: `Forge ${id}`,
      nodes: [{ id: 'START', speaker: 'Grish', line: 'Entre.', choices: [{ choiceId: 'c1', text: 'Non.', targetNode: 'END' }] }],
    })
    toDelete.push(id)
    const created = createdBy(page)
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=script`)
    await page.getByTestId('scene-sheet').getByRole('button', { name: /déplier la fiche/ }).click({ timeout: E2E_MS.graphLoad })
    await page.getByRole('textbox', { name: 'Titre de la scène' }).fill(`Brasier ${id}`)
    await page.getByTestId('scene-sheet').getByRole('button', { name: 'fiche de scène' }).click()
    await page.getByRole('menuitem', { name: 'Dupliquer la scène' }).click()
    await expect(toastText(page, `Scène copiée : « Brasier ${id} (copie) ».`)).toBeVisible({ timeout: E2E_MS.graphLoad })
    await expect.poll(() => created.length).toBe(1)
    toDelete.push(...created)
    await expect(page).toHaveURL(new RegExp(created[0]!))
    await expect(page).toHaveURL(/vue=script/)

    const title = async (scene: string) =>
      ((await (await request.get(documentUrl(scene))).json()) as { document: { title: string } }).document.title
    expect(await title(id)).toBe(`Brasier ${id}`)
    const field = page.getByRole('textbox', { name: 'Titre de la scène' })
    if (!(await field.isVisible())) await page.getByTestId('scene-sheet').getByRole('button', { name: /déplier la fiche/ }).click()
    await field.fill(`Cendres ${id}`)
    await expect.poll(() => title(created[0]!), { timeout: E2E_MS.graphLoad }).toBe(`Cendres ${id}`)
    expect(await title(id)).toBe(`Brasier ${id}`)
  })

  test('masqué : absent après rechargement, réaffiché dans Réglages › Apparence', async ({ page, request }) => {
    await page.goto('/')
    const sample = page.getByTestId('scene-home-sample')
    await expect(sample).toBeVisible({ timeout: E2E_MS.sceneList })
    await page.getByTestId('scene-home-sample-hide').click()
    await expect(sample).toHaveCount(0)
    await expect(toastText(page, 'Exemple masqué. Pour le réafficher : Réglages › Apparence.')).toBeVisible()
    const stored = async () =>
      ((await (await request.get(SETTINGS_URL)).json()) as { sample_scene?: { hidden?: boolean } }).sample_scene?.hidden
    await expect.poll(stored).toBe(true)

    await page.reload()
    await expect(page.getByTestId('scene-home')).toBeVisible({ timeout: E2E_MS.sceneList })
    await expect(page.getByTestId('scene-home-summary').or(page.getByText("Aucune scène pour l'instant."))).toBeVisible()
    await expect(sample).toHaveCount(0)

    await page.goto('/reglages?section=apparence')
    await page.getByRole('radiogroup', { name: "Scène d'exemple" }).getByRole('radio', { name: 'Affichée' }).click()
    await expect.poll(stored).toBe(false)
    await page.goto('/')
    await expect(sample).toBeVisible({ timeout: E2E_MS.sceneList })
  })
})
