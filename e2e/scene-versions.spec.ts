/**
 * Journal d'édition et tiroir Versions (story 20.17) : une retouche dans le Script devient une
 * version (avec le texte d'origine avant elle), le journal survit au rechargement, la pastille
 * « VERSIONS · n » ouvre le tiroir, Restaurer remet le texte et ajoute « Restaurée » sans rien
 * retirer ; le journal n'est jamais dans le document. Aucun appel LLM.
 */
import { test, expect, type APIRequestContext } from '@playwright/test'

import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
/** Preuve UI : dossier où poser des captures (absent : aucune capture). */
const CAPTURES_DIR = process.env.VERSIONS_CAPTURES_DIR

const ORIGINAL = 'Elle chante encore.'
const RETOUCHED = 'Elle chante encore. Écoutez.'

type JournalBody = { journal: { entries: Record<string, { versions?: Array<{ kind: string; text: string }> }> }; revision: number }

async function journalOf(request: APIRequestContext, id: string): Promise<JournalBody> {
  const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}/journal`)
  expect(res.ok()).toBeTruthy()
  return (await res.json()) as JournalBody
}

async function lineOf(request: APIRequestContext, id: string, nodeId: string) {
  const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  const body = (await res.json()) as { document?: Record<string, unknown> & { nodes?: Array<{ id: string; line?: string }> } }
  return { line: body.document?.nodes?.find((n) => n.id === nodeId)?.line, document: body.document }
}

test.describe('Versions de la réplique', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let fixtureId = ''

  test.beforeEach(async ({ request }, testInfo) => {
    fixtureId = uniqueE2EDocumentId('e2e-scene-versions', testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, {
      schemaVersion: '1.2.0',
      title: `Versions e2e ${fixtureId}`,
      nodes: [
        {
          id: 'START',
          speaker: 'Forgeron',
          line: 'Bienvenue à la forge.',
          choices: [{ choiceId: 'c-1', text: 'Montrez-moi la lame.', targetNode: 'node-lame' }],
        },
        { id: 'node-lame', title: 'La lame', speaker: 'Forgeron', line: ORIGINAL, choices: [{ choiceId: 'c-2', text: 'Belle.' }] },
      ],
    })
  })

  test.afterEach(async ({ request }) => {
    const res = await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`)
    if (!res.ok() && res.status() !== 404) {
      throw new Error(`Cleanup DELETE failed ${res.status()}: ${await res.text().catch(() => '')}`)
    }
  })

  test('retouche → version ; rechargement ; tiroir, diff, Restaurer ; ÉCHAP rend le focus', async ({ page, request }) => {
    const capture = async (name: string) => {
      if (CAPTURES_DIR) await page.getByTestId('scene-versions-drawer').screenshot({ path: `${CAPTURES_DIR}/${name}.png` })
    }
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/scene?scene=${encodeURIComponent(fixtureId)}&vue=script`)
    const block = () => page.getByRole('article', { name: 'Réplique La lame de Forgeron' })
    await expect(block()).toBeVisible({ timeout: E2E_MS.graphLoad })
    // Aucune version : pas de pastille.
    await expect(block().getByTestId('versions-button')).toHaveCount(0)

    await block().getByText(ORIGINAL).click()
    const field = block().getByRole('textbox', { name: 'Réplique de Forgeron' })
    await expect(field).toBeFocused()
    await page.keyboard.press('End')
    await page.keyboard.type(' Écoutez.')
    await page.keyboard.press('Escape')
    await expect(field).toHaveCount(0)

    await expect(block().getByTestId('versions-button')).toHaveText('VERSIONS · 2')
    await expect
      .poll(async () => (await journalOf(request, fixtureId)).journal.entries['node-lame']?.versions?.map((v) => [v.kind, v.text]), {
        timeout: E2E_MS.graphLoad,
      })
      .toEqual([
        ['originale', ORIGINAL],
        ['retouchee', RETOUCHED],
      ])
    await expect.poll(async () => (await lineOf(request, fixtureId, 'node-lame')).line, { timeout: E2E_MS.graphLoad }).toBe(RETOUCHED)
    // Le journal n'entre jamais dans le document.
    expect(JSON.stringify((await lineOf(request, fixtureId, 'node-lame')).document)).not.toContain('journal')

    await page.reload()
    await expect(block()).toContainText(RETOUCHED, { timeout: E2E_MS.graphLoad })
    const pill = block().getByTestId('versions-button')
    await expect(pill).toHaveText('VERSIONS · 2', { timeout: E2E_MS.ui })

    await pill.click()
    const drawer = page.getByTestId('scene-versions-drawer')
    await expect(drawer).toBeVisible()
    await expect(drawer.getByRole('heading', { name: 'Versions de la réplique' })).toBeVisible()
    const rows = drawer.getByTestId('versions-row')
    await expect(rows).toHaveCount(2)
    await expect(rows.nth(0)).toContainText('Texte d’origine')
    await expect(rows.nth(1)).toContainText('Version actuelle')
    await expect(drawer.getByTestId('versions-diff-counts')).toContainText('−0 · +1 MOTS')
    await capture('versions-actuelle')

    await rows.nth(0).click()
    await expect(drawer.getByTestId('versions-restore')).toHaveText(/Restaurer cette version/)
    await capture('versions-ancienne')
    await drawer.getByTestId('versions-restore').click()
    await expect(block()).toContainText(ORIGINAL)
    await expect(block()).not.toContainText('Écoutez.')
    await expect(rows).toHaveCount(3)
    await expect(rows.nth(2)).toContainText('Version actuelle')
    await expect(rows.nth(2).getByTestId('versions-row-meta')).toContainText('RESTAURÉE · DEPUIS')

    await expect.poll(async () => (await lineOf(request, fixtureId, 'node-lame')).line, { timeout: E2E_MS.graphLoad }).toBe(ORIGINAL)
    await expect
      .poll(async () => (await journalOf(request, fixtureId)).journal.entries['node-lame']?.versions?.map((v) => v.kind), {
        timeout: E2E_MS.graphLoad,
      })
      .toEqual(['originale', 'retouchee', 'restauree'])

    await page.keyboard.press('Escape')
    await expect(drawer).toHaveCount(0)
    await expect(pill).toBeFocused()
  })
})
