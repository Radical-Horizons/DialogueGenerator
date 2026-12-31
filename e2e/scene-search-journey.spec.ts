/**
 * Parcours entier de la recherche dans le GDD (story 15.6), sur le vrai serveur : recherche, contrôle
 * des fiches, prompt et génération sont les siens ; seul le modèle est joué (`DUMMY_TOOL_SCRIPT`).
 * `node scripts/e2e-dummy-llm.cjs e2e/scene-search-journey.spec.ts`
 */
import { test, expect, type Page } from '@playwright/test'
import { gotoSceneGraphAndWaitForDocument, seedDocumentWithRetry, showCardAtFullZoom, uniqueE2EDocumentId } from './helpers'
import { forgetPlayedSearch, openDrawer, playSearch, sceneDoc, sectionedSpecies } from './helpers/gddSearch'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const CAPTURES_DIR = process.env.E2E_CAPTURES_DIR

interface SentRequest {
  context_selections?: { gdd_search?: { selected_elements: Record<string, Record<string, { id: string }>> } }
}
/** Espèces choisies jointes à la génération ; les fiches de la scène y sont sous leur propre type. */
const sentSpecies = (request: SentRequest) =>
  Object.values(request.context_selections?.gdd_search?.selected_elements.species ?? {})
    .map((element) => element.id)
    .sort()

test.describe('Savoir quand refaire la recherche (story 15.6)', () => {
  test.skip(process.env.E2E_DUMMY_LLM !== '1', 'Vrai serveur au client factice seulement')
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)
  let id = ''

  test.beforeEach(async ({ page }, testInfo) => {
    id = `${uniqueE2EDocumentId('e2e-search-journey', testInfo)}-${Date.now().toString(36)}`
    await page.setViewportSize({ width: 1440, height: 1000 })
  })
  test.afterEach(async ({ request }) => {
    await forgetPlayedSearch()
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  })

  /** Dernier prompt que le serveur a construit pour le tiroir. */
  function watchPrompt(page: Page): () => string {
    let prompt = ''
    page.on('response', async (response) => {
      if (!response.url().includes('/graph/prompt-preview') || !response.ok()) return
      prompt = ((await response.json().catch(() => null)) as { raw_prompt: string } | null)?.raw_prompt ?? prompt
    })
    return () => prompt
  }

  test('chercher, garder, écarter, générer, recharger, changer le brief, relancer', async ({ page, request }) => {
    const [kept, dropped, other, fresh] = await sectionedSpecies(request, 4)
    const brief1 = `Une rencontre : ${kept.name}, ${dropped.name} et ${other.name}.`
    const brief2 = `Le forgeron ne parle que de ${fresh.name}.`
    await seedDocumentWithRetry(request, API_BASE, id, sceneDoc('Parcours e2e', brief1))
    await playSearch([kept, dropped, other])
    const prompt = watchPrompt(page)
    const inPrompt = (text: string) => expect.poll(prompt, { timeout: E2E_MS.graphLoad }).toContain(text)
    const notInPrompt = (text: string) => expect.poll(prompt, { timeout: E2E_MS.graphLoad }).not.toContain(text)
    const context = page.getByTestId('scene-context-count')

    await gotoSceneGraphAndWaitForDocument(page, id)
    const drawer = await openDrawer(page)
    const button = (name: string) => drawer.getByRole('button', { name, exact: true })
    const notice = drawer.getByRole('group', { name: 'Recherche à refaire' })

    await button('Chercher les fiches utiles').click()
    await expect(drawer.getByText('Recherche en cours…')).toBeVisible()
    await expect(drawer.getByText('CHOISIES PAR LA RECHERCHE · 3')).toBeVisible({ timeout: E2E_MS.documentLoad })
    for (const { sent } of [kept, dropped, other]) await inPrompt(sent.text)
    expect(prompt()).not.toContain(other.other.text)

    // La ligne montre le texte envoyé, sous le titre de sa section.
    const keptRow = drawer.getByRole('listitem').filter({ hasText: kept.name })
    await expect(keptRow.getByText('PASSAGES', { exact: true })).toBeVisible()
    await keptRow.getByRole('button', { name: 'Espèce · Citée dans le brief' }).click()
    await expect(keptRow.getByRole('region', { name: /^Passages envoyés/ })).toContainText(kept.sent.text)

    await button(`Garder ${kept.name}`).click()
    await button(`Écarter ${dropped.name}`).click()
    await expect(drawer.getByRole('group', { name: 'Fiches écartées' })).toContainText(dropped.name)
    await notInPrompt(dropped.sent.text)
    expect(prompt()).toContain(kept.sent.text)
    // Régler les fiches n'est pas changer la scène.
    await expect(notice).toHaveCount(0)
    await expect(context).not.toContainText('À REFAIRE')
    await page.keyboard.press('Escape')

    const generation = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/generate-node/jobs'))
    const card = await showCardAtFullZoom(page, 'START')
    await page.evaluate(() => {
      const e2e = window as unknown as {
        __graphViewStoreE2E: { getState: () => { requestWriteSlot: (nodeId: string, choiceIndex: number) => void } }
      }
      e2e.__graphViewStoreE2E.getState().requestWriteSlot('START', 0)
    })
    const slot = card.getByTestId('card-write-slot')
    await slot.getByTestId('write-slot-instructions').press('Control+Enter')
    expect(sentSpecies((await generation).postDataJSON() as SentRequest)).toEqual([kept.id, other.id].sort())
    // Répliques du canvas, pas cartes dessinées : la vue se cadre sur la réplique reçue et START sort du rendu.
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const e2e = window as unknown as {
              __graphViewStoreE2E: { getState: () => { reactFlowInstance: { getNodes: () => unknown[] } } }
            }
            return e2e.__graphViewStoreE2E.getState().reactFlowInstance.getNodes().length
          }),
        { timeout: E2E_MS.documentLoad },
      )
      .toBe(2)
    await expect(context).not.toContainText('À REFAIRE')
    await expect
      .poll(
        async () => {
          const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
          const { document } = (await res.json()) as { document: { nodes: unknown[]; scene?: Record<string, unknown> } }
          return document.nodes.length === 2 && Boolean(document.scene?.gddKept && document.scene?.gddDropped)
        },
        { timeout: E2E_MS.graphLoad },
      )
      .toBe(true)

    await gotoSceneGraphAndWaitForDocument(page, id)
    await openDrawer(page)
    await expect(button(`Ne plus garder ${kept.name}`)).toBeVisible({ timeout: E2E_MS.graphLoad })
    await expect(button(`Remettre ${dropped.name}`)).toBeVisible()
    await expect(notice).toHaveCount(0)
    await inPrompt(other.sent.text)
    await page.keyboard.press('Escape')

    const sheet = page.getByTestId('scene-sheet')
    const unfold = sheet.getByRole('button', { name: /déplier la fiche/ })
    if (await unfold.isVisible()) await unfold.click()
    const brief = sheet.getByLabel('Brief de la scène')
    await brief.press('Enter')
    await brief.fill(brief2)
    await expect(context).toContainText('▲ À REFAIRE')
    await expect(page.getByTitle('Recherche à refaire : brief')).toBeVisible()
    await brief.fill(brief1)
    await expect(context).not.toContainText('À REFAIRE')
    await brief.fill(brief2)

    // À refaire, la recherche sert encore ; rien n'est parti seul.
    await openDrawer(page)
    await expect(notice).toContainText('RECHERCHE À REFAIREBRIEFmodifié')
    await inPrompt(brief2)
    expect(prompt()).toContain(other.sent.text)

    await playSearch([fresh])
    const relaunch = page.waitForRequest('**/api/v1/context/select-context')
    await button('Refaire la recherche').click()
    const body = (await relaunch).postDataJSON() as { user_instructions: string; hints: Record<string, string[]>; exclude: string[] }
    expect(body.user_instructions).toContain(brief2)
    expect(body.hints.species).toEqual([kept.id])
    expect(body.exclude).toEqual([dropped.id])
    await expect(drawer.getByRole('group', { name: 'Changements depuis la recherche précédente' })).toHaveText(
      `AJOUTÉE${fresh.name}PARTIE${other.name}`,
      { timeout: E2E_MS.documentLoad },
    )
    await expect(notice).toHaveCount(0)
    await expect(context).not.toContainText('À REFAIRE')
    await inPrompt(fresh.sent.text)
    await notInPrompt(other.sent.text)
    expect(prompt()).toContain(kept.sent.text)
  })

  test('fiche retirée du GDD et passages disparus : dites, omises ou en extrait, sans bloquer', async ({ page, request }) => {
    const [whole, emptied] = await sectionedSpecies(request, 2)
    const lostName = 'Artisans e2e retirés'
    const element = (ficheId: string, key: string, passages: Record<string, string[]> = {}) => ({
      id: ficheId,
      mode: 'excerpt',
      section_filters: { include: [`sections.${key}`], exclude: [], reason: null, passages },
      justification: { reason: 'mentioned_explicitly', proof: null },
      sections: [{ path: `sections.${key}`, title: 'Section e2e', added: true }],
      sections_chosen: true,
    })
    const doc = sceneDoc('Fiches perdues e2e')
    await seedDocumentWithRetry(request, API_BASE, id, {
      ...doc,
      scene: {
        ...doc.scene,
        gddSearch: {
          elements: {
            species: {
              [whole.name]: element(whole.id, whole.sent.key),
              [emptied.name]: element(emptied.id, emptied.sent.key, { [`sections.${emptied.sent.key}`]: ['Zyx wvut srqp onml.'] }),
            },
            communities: { [lostName]: element('e2e00000-0000-4000-8000-00000000dead', 'x') },
          },
          searchedAt: new Date(2026, 11, 24, 11, 24).toISOString(),
          costEur: 0.012,
          start: { npcs: doc.scene.npcs, pc: doc.scene.pc, place: { name: 'Caravane-atelier', entryId: null }, tones: [], brief: 'Avant.' },
        },
      },
    })
    const prompt = watchPrompt(page)
    await gotoSceneGraphAndWaitForDocument(page, id)
    const context = page.getByTestId('scene-context-count')
    await expect(page.getByTitle('Recherche à refaire : brief, lieu, fiche introuvable')).toBeVisible({ timeout: E2E_MS.ui })
    const drawer = await openDrawer(page)
    const lost = drawer.getByTestId('context-lost-fiche')
    await expect(lost).toContainText('INTROUVABLE')
    await expect(drawer.getByRole('group', { name: 'Recherche à refaire' })).toContainText(`INTROUVABLE${lostName}`)
    await expect(drawer.getByText('CHOISIES PAR LA RECHERCHE · 2')).toBeVisible({ timeout: E2E_MS.graphLoad })
    await expect(drawer.getByText('Les passages choisis n’existent plus : extrait habituel envoyé.')).toBeVisible()
    await expect.poll(prompt, { timeout: E2E_MS.graphLoad }).toContain(whole.sent.text)
    expect(prompt()).toContain(emptied.name)
    expect(prompt()).not.toContain(lostName)
    if (CAPTURES_DIR) {
      await drawer.screenshot({ path: `${CAPTURES_DIR}/perime-tiroir.png` })
      await page.getByTestId('scene-status-bar').screenshot({ path: `${CAPTURES_DIR}/perime-barre.png` })
    }

    const before = (await context.textContent())?.match(/\d+/)?.[0]
    await lost.getByRole('button', { name: `Retirer ${lostName}` }).click()
    await expect(lost).toHaveCount(0)
    await expect(page.getByTitle('Recherche à refaire : brief, lieu', { exact: true })).toBeVisible()
    // Elle n'était déjà plus comptée.
    expect((await context.textContent())?.match(/\d+/)?.[0]).toBe(before)
  })
})
