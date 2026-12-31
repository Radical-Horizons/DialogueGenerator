/**
 * Demander depuis la palette (story 20.22) sur client factice : CTRL+K, question, « Demander au
 * GDD », tiroir prérempli avec ses extraits et le coût, CTRL+↵, réponse et puce SOURCES qui mène
 * à l'écran Fiches ; puis « Demander comment faire dans l'outil », réponse citant un guide qui
 * s'ouvre sur la vraie page d'aide. Aucun appel LLM (`helpers/ask.ts`) ; fiches et guides réels.
 */
import { test, expect } from '@playwright/test'

import { gotoSceneGraphAndWaitForDocument, seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { mockAsk, type AskSource } from './helpers/ask'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
/** Preuve UI : dossier où poser des captures (absent : aucune capture). */
const CAPTURES_DIR = process.env.ASK_CAPTURES_DIR

const FIXTURE_DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      title: 'Ouverture',
      speaker: 'Grish',
      line: 'Je répare toute la caravane, Maîtresse.',
      choices: [{ choiceId: 'e2e_a', text: 'Et la lame ?', targetNode: 'END' }],
    },
  ],
}

type FichesList = { categories: Array<{ key: string; label: string; fiches: Array<{ id: string; name: string }> }> }

test.describe('Demander depuis la palette', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let fixtureId = ''

  test.beforeEach(async ({ request }, testInfo) => {
    fixtureId = uniqueE2EDocumentId('e2e-scene-ask', testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, FIXTURE_DOC)
  })

  test.afterEach(async ({ request }) => {
    const res = await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`)
    if (!res.ok() && res.status() !== 404) {
      throw new Error(`Cleanup DELETE failed ${res.status()}: ${await res.text().catch(() => '')}`)
    }
  })

  test('« Demander au GDD » : tiroir prérempli, extraits, coût ; CTRL+↵ ; puce SOURCES vers la fiche', async ({ page, request }) => {
    const listResponse = await request.get(`${API_BASE}/api/v1/gdd-fiches`)
    expect(listResponse.ok()).toBeTruthy()
    const list = (await listResponse.json()) as FichesList
    const category = list.categories.find((c) => c.fiches.length > 0)
    test.skip(!category, 'Aucune fiche du GDD sur disque')
    const fiche = category!.fiches[0]!
    const source: AskSource = {
      key: '1',
      kind: 'fiche',
      name: fiche.name,
      category: category!.key,
      category_label: category!.label,
      entry_id: fiche.id,
      guide_id: null,
      section_id: null,
    }
    const mock = await mockAsk(page, {
      sources: [source],
      answer: `${fiche.name} est la seule fiche qui en parle [1].`,
      cited: [source],
      answerCostUsd: 0.002,
    })
    const question = `Que sait-on de ${fiche.name} ?`

    await page.setViewportSize({ width: 1440, height: 900 })
    await gotoSceneGraphAndWaitForDocument(page, fixtureId)
    await expect(page.getByTestId('scene-header-search')).toHaveText(/Rechercher, aller à, demander…\s*CTRL\+K/, { timeout: E2E_MS.ui })

    await page.keyboard.press('Control+K')
    const palette = page.getByRole('dialog', { name: 'Chercher, aller à, demander' })
    await expect(palette).toBeVisible()
    await palette.getByTestId('scene-palette-input').fill(question)
    const ask = palette.getByRole('group', { name: 'DEMANDER' })
    await expect(ask.getByRole('option').first()).toContainText('Demander au GDD')
    await expect(ask.getByRole('option').first()).toHaveAttribute('aria-selected', 'true')
    await expect(palette).toContainText('↵ DEMANDER')
    await expect(palette).toContainText('COÛT AFFICHÉ DANS LE TIROIR AVANT L’ENVOI')
    if (CAPTURES_DIR) await palette.screenshot({ path: `${CAPTURES_DIR}/ask-palette.png` })
    await page.keyboard.press('Enter')

    const drawer = page.getByTestId('scene-ask-drawer')
    await expect(drawer).toBeVisible()
    await expect(drawer).toContainText('QUESTION AU GDD')
    await expect(page.getByTestId('ask-field')).toHaveValue(question)
    await expect(page.getByTestId('ask-field')).toBeFocused()
    await expect(page.getByTestId('ask-subline')).toContainText(/SUJET GDD · 1 FICHE TROUVÉE · GPT-6.LUNA/)
    await expect(page.getByTestId('ask-extracts')).toContainText('EXTRAITS ENVOYÉS AU MODÈLE · 1 FICHE')
    await expect(page.getByTestId('ask-cost')).toContainText('≈ 6 000 TOKENS')
    // Rien n'a encore été demandé au modèle : seul l'aperçu est parti (le GET est la liste des discussions de la scène).
    expect(mock.calls.filter((c) => c.startsWith('POST') && c !== 'POST /preview')).toEqual([])
    expect(mock.subjects[0]).toEqual({ kind: 'gdd_query', question })
    if (CAPTURES_DIR) await drawer.screenshot({ path: `${CAPTURES_DIR}/ask-drawer-first.png` })

    await page.keyboard.press('Control+Enter')
    const answer = page.getByTestId('ask-answer')
    await expect(answer).toContainText('est la seule fiche qui en parle', { timeout: E2E_MS.ui })
    await expect(answer).toContainText('0,0019 €')
    expect(mock.questions).toEqual([question])
    if (CAPTURES_DIR) await drawer.screenshot({ path: `${CAPTURES_DIR}/ask-drawer-answer.png` })

    await answer.getByTestId('ask-sources').getByRole('link', { name: new RegExp(fiche.name) }).click()
    await expect(page).toHaveURL(new RegExp(`/fiches\\?cat=${category!.key}&fiche=${fiche.id}`))
    await expect(page.getByTestId('fiches-breadcrumb-name')).toHaveText(fiche.name, { timeout: E2E_MS.ui })
  })

  test('« Demander comment faire » : écran ouvert, réponse qui cite un guide, page d’aide à sa section', async ({ page }) => {
    const guide: AskSource = {
      key: '1',
      kind: 'guide',
      name: 'Choisir la portée',
      category: null,
      category_label: 'Lot et revue en série',
      entry_id: null,
      guide_id: 'lot-et-revue',
      section_id: 'choisir-la-portee',
    }
    const mock = await mockAsk(page, {
      sources: [guide],
      answer: 'Ouvrez le tiroir Lot (CTRL+MAJ+↵) puis choisissez la portée [1].',
      cited: [guide],
      answerCostUsd: 0.001,
      screenLabel: 'Scène — vue Graphe',
    })
    await page.setViewportSize({ width: 1440, height: 900 })
    await gotoSceneGraphAndWaitForDocument(page, fixtureId)

    await page.keyboard.press('Control+K')
    const palette = page.getByRole('dialog', { name: 'Chercher, aller à, demander' })
    await palette.getByTestId('scene-palette-input').fill('Comment lancer un lot ?')
    await palette.getByRole('group', { name: 'DEMANDER' }).getByRole('option', { name: /Demander comment faire/ }).click()

    const drawer = page.getByTestId('scene-ask-drawer')
    await expect(drawer).toContainText('QUESTION SUR L’OUTIL')
    await expect(page.getByTestId('ask-screen')).toContainText('SCÈNE — VUE GRAPHE')
    expect(mock.subjects[0]).toMatchObject({ kind: 'ui_help', question: 'Comment lancer un lot ?', screen: 'scene.graphe' })
    expect((mock.subjects[0]!.shortcuts as string[]).length).toBeGreaterThan(0)

    await page.getByTestId('ask-send').click()
    const answer = page.getByTestId('ask-answer')
    await expect(answer).toContainText('choisissez la portée', { timeout: E2E_MS.ui })
    await answer.getByTestId('ask-sources').getByRole('link', { name: /Choisir la portée/ }).click()
    await expect(page).toHaveURL(/\/aide\?guide=lot-et-revue#choisir-la-portee/)
    await expect(page.getByTestId('help-section-choisir-la-portee')).toHaveAttribute('aria-current', 'location', { timeout: E2E_MS.ui })
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lot et revue en série')
    if (CAPTURES_DIR) await page.getByTestId('help-section-choisir-la-portee').screenshot({ path: `${CAPTURES_DIR}/ask-help-page.png` })
  })
})
