/**
 * Stories 15.4 et 15.5 : chercher les fiches utiles à la scène depuis le tiroir Contexte, puis les
 * régler (COMPLET, garder, écarter). La réponse de la recherche est donnée par le test (aucun appel
 * LLM) ; fiche de scène, aperçu du prompt, export et GDD sont ceux du vrai serveur.
 */
import { test, expect, type APIRequestContext, type Page, type Route } from '@playwright/test'
import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const CAPTURES_DIR = process.env.E2E_CAPTURES_DIR
const PROOF = 'Le passage cité par la recherche e2e'

const sceneDoc = (title: string) => ({
  schemaVersion: '1.2.0',
  title,
  scene: {
    npcs: [{ name: 'Forgeron e2e', entryId: null }],
    pc: { name: 'Uresaïr', entryId: null },
    place: null,
    brief: 'Une rencontre au bord de la route.',
    linkedEntries: [],
  },
  nodes: [
    {
      id: 'START',
      speaker: 'Forgeron e2e',
      line: 'Bonjour, voyageuse.',
      choices: [{ text: 'Bonjour.', targetNode: 'END' }],
    },
  ],
})

interface Species {
  name: string
  id: string
}

/** Première espèce du GDD qui a une page Notion. */
async function anySpecies(request: APIRequestContext): Promise<Species> {
  const res = await request.get(`${API_BASE}/api/v1/context/species`)
  const { species } = (await res.json()) as { species: Array<{ name: string; data?: Record<string, unknown> }> }
  const found = species.find((entry) => typeof entry.data?.notion_page_id === 'string')
  if (!found) throw new Error('Aucune espèce au GDD du serveur e2e')
  return { name: found.name, id: found.data?.notion_page_id as string }
}

interface SectionedSpecies extends Species {
  /** Section envoyée par la recherche, et une autre, que seule la fiche entière porte. */
  sent: { key: string; text: string }
  other: { key: string; text: string }
}

/** Les plus courtes espèces dont au moins deux sections portent un passage qu'aucune autre n'a. */
async function sectionedSpecies(request: APIRequestContext, wanted: number): Promise<SectionedSpecies[]> {
  const res = await request.get(`${API_BASE}/api/v1/context/species`)
  const { species } = (await res.json()) as { species: Array<{ name: string; data?: Record<string, unknown> }> }
  const texts = species.map(({ data }) => JSON.stringify(data?.sections ?? {}))
  const found = species.flatMap(({ name, data }, index) => {
    const id = data?.notion_page_id
    if (typeof id !== 'string') return []
    const probes = Object.entries((data?.sections ?? {}) as Record<string, unknown>).flatMap(([key, value]) => {
      const passages = String(value).match(/\p{L}[\p{L} ,']{24,}/gu) ?? []
      const text = passages.map((passage) => passage.trim()).find((passage) => {
        const holders = texts.filter((other) => other.includes(passage))
        return holders.length === 1 && holders[0].split(passage).length === 2
      })
      return text ? [{ key, text }] : []
    })
    return probes.length >= 2 ? [{ name, id, sent: probes[0], other: probes[1], size: texts[index].length }] : []
  })
  if (found.length < wanted) throw new Error(`${found.length} espèces à sections au GDD du serveur e2e, ${wanted} voulues`)
  return found.sort((a, b) => a.size - b.size).slice(0, wanted)
}

const sectionsAnswer = (species: SectionedSpecies[]) => ({
  selected_elements: {
    species: Object.fromEntries(
      species.map(({ name, id, sent }) => [
        name,
        {
          id,
          mode: 'excerpt',
          section_filters: { include: ['Nom', `sections.${sent.key}`], exclude: [], reason: null },
          justification: { reason: 'mentioned_explicitly', proof: PROOF, search_trace: [] },
          sections: [{ path: `sections.${sent.key}`, title: 'Section e2e', added: true }],
          sections_chosen: true,
        },
      ]),
    ),
  },
  trace: { fallback_reason: null },
  cost_eur: 0.012,
})

const answer = ({ name, id }: Species) => ({
  selected_elements: {
    species: {
      [name]: {
        id,
        mode: 'full',
        section_filters: null,
        justification: { reason: 'mentioned_explicitly', proof: PROOF, search_trace: [] },
        sections: [],
        sections_chosen: false,
      },
    },
  },
  trace: { fallback_reason: null },
  cost_eur: 0.012,
})

/** Navigation interne : la page n'est pas rechargée, la recherche continue. */
async function navigate(page: Page, href: string) {
  await page.evaluate((url) => {
    window.history.pushState({}, '', url)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, href)
}

async function openDrawer(page: Page) {
  const context = page.getByTestId('scene-context-count')
  await expect(context).toBeVisible({ timeout: E2E_MS.graphLoad })
  await context.click()
  const drawer = page.getByRole('dialog', { name: 'Contexte de génération' })
  await expect(drawer).toBeVisible()
  return drawer
}

test.describe('Recherche de fiches (story 15.4)', () => {
  let id = ''
  let otherId = ''

  test.beforeEach(async ({ page, request }, testInfo) => {
    id = uniqueE2EDocumentId('e2e-context-search', testInfo)
    otherId = `${id}-autre`
    await seedDocumentWithRetry(request, API_BASE, id, sceneDoc('Recherche e2e'))
    await seedDocumentWithRetry(request, API_BASE, otherId, sceneDoc('Autre scène e2e'))
    await page.setViewportSize({ width: 1440, height: 900 })
  })

  test.afterEach(async ({ request }) => {
    for (const documentId of [id, otherId]) {
      await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(documentId)}`)
    }
  })

  const savedScene = async (request: APIRequestContext, documentId: string) => {
    const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(documentId)}`)
    return ((await res.json()) as { document: { scene?: Record<string, unknown> } }).document.scene
  }

  test('chercher, lire la raison, voir le prompt, recharger, effacer', async ({ page, request }) => {
    const species = await anySpecies(request)
    await page.route('**/api/v1/context/select-context', (route) => route.fulfill({ json: answer(species) }))
    await page.goto(`/scene?scene=${encodeURIComponent(id)}`)
    const count = page.getByTestId('scene-context-count')
    const drawer = await openDrawer(page)
    const before = await count.textContent()
    const search = drawer.getByRole('region', { name: 'Recherche dans le GDD' })
    await expect(search.getByTestId('context-search-cost')).toHaveText(/^AU PLUS 0,\d\d €$/)

    const sent = page.waitForRequest('**/api/v1/context/select-context')
    const preview = page.waitForResponse(
      (response) =>
        response.url().includes('/graph/prompt-preview') && Boolean(response.request().postData()?.includes('gdd_search')),
      { timeout: E2E_MS.graphLoad },
    )
    await search.getByRole('button', { name: 'Chercher les fiches utiles' }).click()
    const body = (await sent).postDataJSON() as { user_instructions: string; hints: unknown; max_tokens_target: number }
    expect(body.user_instructions).toContain('Une rencontre au bord de la route.')
    expect(body.hints).toEqual({ characters: ['Forgeron e2e', 'Uresaïr'] })
    expect(body.max_tokens_target).toBe(15000)

    await expect(search).toContainText('1 fiche choisie.')
    await expect(drawer.getByText('CHOISIES PAR LA RECHERCHE · 1')).toBeVisible({ timeout: E2E_MS.graphLoad })
    await expect(count).not.toHaveText(before ?? '')
    await drawer.getByRole('button', { name: 'Espèce · Citée dans le brief' }).click()
    await expect(drawer.getByTestId('context-search-reason-panel')).toContainText(PROOF)
    await expect(drawer.getByRole('button', { name: 'OPTIMISER' })).toBeDisabled()
    if (CAPTURES_DIR) await drawer.screenshot({ path: `${CAPTURES_DIR}/recherche.png` })

    await drawer.getByRole('button', { name: 'Voir le prompt complet' }).click()
    await expect(page.getByTestId('context-prompt-modal')).toContainText('SPECIES')
    expect(((await (await preview).json()) as { raw_prompt: string }).raw_prompt).toContain(species.name)
    await page.keyboard.press('Escape')

    await expect.poll(() => savedScene(request, id), { timeout: E2E_MS.graphLoad }).toHaveProperty('gddSearch')
    const exported = await request.get(`${API_BASE}/api/v1/dialogues/${encodeURIComponent(id)}/preview-export`)
    expect(exported.ok()).toBe(true)
    expect(await exported.text()).not.toMatch(/gddSearch|gdd_search|select/i)

    await page.reload()
    const reopened = await openDrawer(page)
    await expect(reopened.getByTestId('context-search-status')).toHaveText(/^\d\d:\d\d · 0,01 €$/)
    await expect(reopened.getByText('CHOISIES PAR LA RECHERCHE · 1')).toBeVisible({ timeout: E2E_MS.graphLoad })

    await reopened.getByRole('button', { name: 'Effacer la recherche' }).click()
    await expect(reopened.getByText('CHOISIES PAR LA RECHERCHE · 1')).toHaveCount(0, { timeout: E2E_MS.graphLoad })
    await expect(count).toHaveText(before ?? '')
    await expect.poll(() => savedScene(request, id), { timeout: E2E_MS.graphLoad }).not.toHaveProperty('gddSearch')
  })

  test('régler : COMPLET, garder, écarter, relancer, recharger, effacer, remettre (15.5)', async ({ page, request }) => {
    test.slow()
    const [full, kept, dropped, gone, fresh] = await sectionedSpecies(request, 5)
    let results = sectionsAnswer([full, kept, dropped, gone])
    const bodies: Array<{ hints: Record<string, string[]>; exclude?: string[] }> = []
    await page.route('**/api/v1/context/select-context', (route) => {
      bodies.push(route.request().postDataJSON())
      return route.fulfill({ json: results })
    })
    await page.goto(`/scene?scene=${encodeURIComponent(id)}`)
    const drawer = await openDrawer(page)
    const button = (name: string) => drawer.getByRole('button', { name, exact: true })
    // Le prompt que « Voir le prompt complet » affiche : le dernier aperçu rendu par le serveur.
    let prompt = ''
    page.on('response', async (response) => {
      if (!response.url().includes('/graph/prompt-preview') || !response.ok()) return
      prompt = ((await response.json().catch(() => null)) as { raw_prompt: string } | null)?.raw_prompt ?? prompt
    })
    const promptText = () => prompt

    await button('Chercher les fiches utiles').click()
    await expect(drawer.getByText('CHOISIES PAR LA RECHERCHE · 4')).toBeVisible({ timeout: E2E_MS.graphLoad })
    await expect.poll(promptText, { timeout: E2E_MS.graphLoad }).toContain(dropped.sent.text)
    const sections = prompt
    for (const { sent } of [full, kept, dropped, gone]) expect(sections).toContain(sent.text)
    expect(sections).not.toContain(full.other.text)

    await button(`${full.name} : passer en complet`).click()
    await button(`Garder ${kept.name}`).click()
    await button(`Écarter ${dropped.name}`).click()
    await expect(drawer.getByText('CHOISIES PAR LA RECHERCHE · 3')).toBeVisible()
    await expect(drawer.getByRole('group', { name: 'Fiches écartées' })).toContainText(dropped.name)
    await expect.poll(promptText, { timeout: E2E_MS.graphLoad }).toContain(full.other.text)
    await expect.poll(promptText, { timeout: E2E_MS.graphLoad }).not.toContain(dropped.sent.text)
    const settled = prompt
    expect(settled).toContain(full.other.text)
    expect(settled).toContain(kept.sent.text)
    expect(settled).not.toContain(kept.other.text)

    // Relance : le modèle ne rend plus la gardée ni une autre, rend l'écartée malgré tout, et une nouvelle.
    results = sectionsAnswer([full, dropped, fresh])
    await button('Refaire la recherche').click()
    const changes = drawer.getByRole('group', { name: 'Changements depuis la recherche précédente' })
    await expect(changes).toHaveText(`AJOUTÉE${fresh.name}PARTIE${gone.name}`)
    expect(bodies[1].hints.species).toEqual([kept.id])
    expect(bodies[1].exclude).toEqual([dropped.id])
    await expect(drawer.getByText('CHOISIES PAR LA RECHERCHE · 3')).toBeVisible({ timeout: E2E_MS.graphLoad })
    await expect(button(`${full.name} : revenir aux sections`)).toBeVisible()
    if (CAPTURES_DIR) {
      await page.setViewportSize({ width: 1280, height: 1040 })
      await drawer.screenshot({ path: `${CAPTURES_DIR}/relance.png` })
    }

    await expect
      .poll(async () => (await savedScene(request, id))?.gddSearch, { timeout: E2E_MS.graphLoad })
      .toHaveProperty('changes', { added: [fresh.name], removed: [gone.name] })
    const exported = await request.get(`${API_BASE}/api/v1/dialogues/${encodeURIComponent(id)}/preview-export`)
    expect(await exported.text()).not.toMatch(/gddSearch|gddKept|gddDropped|gddFull/)

    await page.reload()
    await openDrawer(page)
    await expect(button(`Ne plus garder ${kept.name}`)).toBeVisible({ timeout: E2E_MS.graphLoad })
    await expect(button(`${full.name} : revenir aux sections`)).toBeVisible()
    await expect(button(`Remettre ${dropped.name}`)).toBeVisible()

    await button('Effacer la recherche').click()
    await expect(drawer.getByText('GARDÉES · 1')).toBeVisible({ timeout: E2E_MS.graphLoad })
    await expect(button('Chercher les fiches utiles')).toBeVisible()
    await expect(button('OPTIMISER')).toBeEnabled()
    await expect(button(`Remettre ${dropped.name}`)).toBeVisible()
    await expect.poll(promptText, { timeout: E2E_MS.graphLoad }).not.toContain(full.sent.text)
    expect(prompt).toContain(kept.sent.text)
    if (CAPTURES_DIR) await drawer.screenshot({ path: `${CAPTURES_DIR}/efface.png` })

    await button(`Remettre ${dropped.name}`).click()
    await expect(drawer.getByText('GARDÉES · 2')).toBeVisible({ timeout: E2E_MS.graphLoad })
    await expect(drawer.getByRole('group', { name: 'Fiches écartées' })).toHaveCount(0)
    await expect.poll(promptText, { timeout: E2E_MS.graphLoad }).toContain(dropped.sent.text)

    await button(`Ne plus garder ${kept.name}`).click()
    await button(`Écarter ${dropped.name}`).click()
    await expect(drawer.getByText(/^GARDÉES/)).toHaveCount(0)
    await expect
      .poll(async () => Object.keys((await savedScene(request, id)) ?? {}), { timeout: E2E_MS.graphLoad })
      .not.toContain('gddKept')
    expect(bodies).toHaveLength(2)
  })

  test('autre scène ouverte pendant la recherche : intacte, le résultat est posé au retour', async ({ page, request }) => {
    const species = await anySpecies(request)
    let held: Route | null = null
    await page.route('**/api/v1/context/select-context', (route) => {
      held = route
    })
    await page.goto(`/scene?scene=${encodeURIComponent(id)}`)
    const drawer = await openDrawer(page)
    await drawer.getByRole('button', { name: 'Chercher les fiches utiles' }).click()
    await expect(drawer.getByText('Recherche en cours…')).toBeVisible()
    await page.keyboard.press('Escape')

    await navigate(page, `/scene?scene=${encodeURIComponent(otherId)}`)
    await expect(page.getByText('Autre scène e2e').first()).toBeVisible({ timeout: E2E_MS.documentLoad })
    await expect.poll(() => held).not.toBeNull()
    await (held as unknown as Route).fulfill({ json: answer(species) })
    const other = await openDrawer(page)
    await expect(other.getByRole('button', { name: 'Chercher les fiches utiles' })).toBeVisible()
    await page.keyboard.press('Escape')

    await navigate(page, `/scene?scene=${encodeURIComponent(id)}`)
    await expect.poll(() => savedScene(request, id), { timeout: E2E_MS.documentLoad }).toHaveProperty('gddSearch')
    expect(await savedScene(request, otherId)).not.toHaveProperty('gddSearch')
    await expect((await openDrawer(page)).getByText('1 fiche choisie.', { exact: false })).toBeVisible()
  })

  test('interrompre : le serveur est prévenu, la scène ne change pas', async ({ page, request }) => {
    await page.route('**/api/v1/context/select-context', () => undefined)
    await page.goto(`/scene?scene=${encodeURIComponent(id)}`)
    const drawer = await openDrawer(page)
    const sent = page.waitForRequest('**/api/v1/context/select-context')
    await drawer.getByRole('button', { name: 'Chercher les fiches utiles' }).click()
    const { search_id: searchId } = (await sent).postDataJSON() as { search_id: string }

    const cancelled = page.waitForResponse(`**/api/v1/context/select-context/${searchId}/cancel`)
    await drawer.getByRole('button', { name: 'Interrompre' }).click()
    expect((await cancelled).status()).toBe(204)
    await expect(drawer.getByRole('button', { name: 'Chercher les fiches utiles' })).toBeVisible()
    expect(await savedScene(request, id)).not.toHaveProperty('gddSearch')
  })
})
