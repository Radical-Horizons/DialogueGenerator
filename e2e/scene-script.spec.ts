/**
 * Story 20.6 lot A : vue Script d'une scène seedée — ALT+1, suivre une réponse, choisir une
 * issue, Écrire la suite (réplique vide reliée, enregistrée, retirée par CTRL+Z). Lot B : TAB
 * vers la suite vide suivante, CTRL+CLIC ouvre la réplique dans le graphe.
 * Story 18.5b : la réplique s'écrit dans son bloc (un clic, ÉCHAP) et survit au rechargement ;
 * « Écrire » ouvre le champ de la réplique créée. Story 18.6 : le texte d'une réponse aussi, sans
 * suivre la réponse ; lot B : « + Réponse » sous les réponses et la suppression, gardées au
 * rechargement. Story 18.7 : locuteur et titre dans l'en-tête du bloc. Story 20.9 lot A : « + »
 * d'une réponse ouvre le popover de mécaniques sans la suivre ; un test posé sur une réponse suivie
 * fait de sa suite l'issue « Réussite ». Aucun appel LLM.
 */
import { test, expect, type Page } from '@playwright/test'
import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'

type DocNode = { id: string; choices?: Array<Record<string, unknown>> }

async function storeNodes(page: Page): Promise<DocNode[]> {
  return page.evaluate(() => {
    const api = (window as unknown as {
      __graphStoreE2E?: { getState: () => { document: { nodes?: DocNode[] } | null } }
    }).__graphStoreE2E
    return api?.getState().document?.nodes ?? []
  })
}

test.describe('Vue Script (story 20.6)', () => {
  test.afterEach(async ({ request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-scene-script', testInfo)
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  })

  test('ALT+1, suivre une réponse, issue, Écrire puis CTRL+Z @smoke', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-scene-script', testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.2.0',
      title: `Script e2e ${id}`,
      nodes: [
        {
          id: 'START',
          speaker: 'Forgeron',
          line: 'Bienvenue à la forge. *Il essuie ses mains.*',
          choices: [
            { choiceId: 'c-1', text: 'Montrez-moi la lame.', targetNode: 'node-lame' },
            {
              choiceId: 'c-2',
              text: 'Je veux tenter le marteau.',
              test: 'Force+Artisanat:12',
              testSuccessNode: 'node-reussite',
              testFailureNode: 'node-echec',
            },
          ],
        },
        { id: 'node-lame', title: 'La lame', speaker: 'Forgeron', line: 'Elle chante encore.', choices: [{ choiceId: 'c-3', text: 'Belle.' }] },
        { id: 'node-reussite', title: 'Réussite', speaker: 'Forgeron', line: 'Joli coup.', choices: [{ choiceId: 'c-4', text: 'Merci.' }] },
        { id: 'node-echec', title: 'Échec', speaker: 'Forgeron', line: 'Raté.', choices: [{ choiceId: 'c-5', text: 'Encore.' }] },
      ],
    })

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=graphe`)
    await expect(page.getByTestId('scene-context-count')).toBeVisible({ timeout: E2E_MS.graphLoad })

    await page.keyboard.press('Alt+1')
    await expect(page).toHaveURL(/vue=script/)
    const opening = page.getByRole('article', { name: 'Réplique Ouverture de Forgeron' })
    await expect(opening).toBeVisible({ timeout: E2E_MS.ui })
    await expect(page.getByRole('article', { name: 'Réplique La lame de Forgeron' })).toBeVisible()
    await expect(page.getByTestId('script-crumb')).toHaveText('START › 01 › 01')
    await expect(page.getByRole('complementary', { name: 'Fil de la lecture' })).toBeVisible()

    // Suivre la réponse 02 (testée) : issue RÉUSSITE par défaut, puis ÉCHEC.
    await opening.getByRole('button', { name: 'Suivre la réponse 02', exact: true }).click()
    await expect(page.getByRole('article', { name: 'Réplique Réussite de Forgeron' })).toBeVisible()
    await expect(page.getByTestId('script-crumb')).toHaveText('START › 02 › RÉUSSITE › 01')
    const selector = opening.getByRole('group', { name: 'Issue du test à suivre' })
    await selector.getByRole('button', { name: 'ÉCHEC' }).click()
    await expect(page.getByRole('article', { name: 'Réplique Échec de Forgeron' })).toBeVisible()
    await expect(page.getByRole('article', { name: 'Réplique Réussite de Forgeron' })).toHaveCount(0)

    // Écrire : la suite de la réponse 01 de l'échec devient une réplique vide reliée.
    const slot = page.getByRole('region', { name: 'Suite à écrire' })
    await expect(slot).toContainText('SUITE DE LA RÉPONSE 01 — À ÉCRIRE')
    await slot.getByRole('button', { name: /Écrire la réplique de Forgeron…/ }).click()
    const created = page.getByRole('article', { name: 'Réplique Sans titre de Forgeron' })
    await expect(created).toBeVisible()
    // Story 18.5b : le champ de la réplique créée est ouvert, curseur posé.
    await expect(created.getByRole('textbox', { name: 'Réplique de Forgeron' })).toBeFocused()
    let newId = ''
    await expect
      .poll(async () => {
        const echec = (await storeNodes(page)).find((n) => n.id === 'node-echec')
        newId = String(echec?.choices?.[0]?.targetNode ?? '')
        return newId
      })
      .toMatch(/^manual-/)

    // Enregistré seul.
    await expect
      .poll(
        async () => {
          const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
          const body = (await res.json()) as { document?: { nodes?: DocNode[] } }
          return (body.document?.nodes ?? []).some((n) => n.id === newId)
        },
        { timeout: E2E_MS.graphLoad },
      )
      .toBe(true)

    // Un CTRL+Z la retire.
    await page.locator('body').click({ position: { x: 5, y: 300 } })
    await page.keyboard.press('Control+Z')
    await expect(page.getByRole('article', { name: 'Réplique Sans titre de Forgeron' })).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Suite à écrire' })).toBeVisible()
    expect((await storeNodes(page)).some((n) => n.id === newId)).toBe(false)

    // Le chemin survit au rechargement.
    await page.reload()
    await expect(page.getByRole('article', { name: 'Réplique Échec de Forgeron' })).toBeVisible({ timeout: E2E_MS.graphLoad })
    await expect(page.getByTestId('script-crumb')).toHaveText('START › 02 › ÉCHEC › 01')
  })

  test('écrire dans le bloc : un clic, la frappe, ÉCHAP, rechargement — le texte est gardé (18.5b) @smoke', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-scene-script', testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.2.0',
      title: `Script e2e ${id}`,
      nodes: [
        {
          id: 'START',
          speaker: 'Forgeron',
          line: 'Bienvenue à la forge.',
          choices: [{ choiceId: 'c-1', text: 'Montrez-moi la lame.', targetNode: 'node-lame' }],
        },
        { id: 'node-lame', title: 'La lame', speaker: 'Forgeron', line: 'Elle chante encore.', choices: [{ choiceId: 'c-2', text: 'Belle.' }] },
      ],
    })

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=script`)
    const block = page.getByRole('article', { name: 'Réplique La lame de Forgeron' })
    await expect(block).toBeVisible({ timeout: E2E_MS.graphLoad })

    await block.getByText('Elle chante encore.').click()
    const field = block.getByRole('textbox', { name: 'Réplique de Forgeron' })
    await expect(field).toBeFocused()
    await expect(block.getByText('EN ÉCRITURE')).toBeVisible()
    await page.keyboard.press('End')
    await page.keyboard.type(' Écoutez.')
    await page.keyboard.press('Escape')
    await expect(field).toHaveCount(0)
    await expect(block).toContainText('Elle chante encore. Écoutez.')

    await expect
      .poll(
        async () => {
          const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
          const body = (await res.json()) as { document?: { nodes?: Array<{ id: string; line?: string }> } }
          return body.document?.nodes?.find((n) => n.id === 'node-lame')?.line
        },
        { timeout: E2E_MS.graphLoad },
      )
      .toBe('Elle chante encore. Écoutez.')

    await page.reload()
    await expect(page.getByRole('article', { name: 'Réplique La lame de Forgeron' })).toContainText(
      'Elle chante encore. Écoutez.',
      { timeout: E2E_MS.graphLoad },
    )
  })

  test('écrire une réponse dans le bloc : un clic sans suivre, la frappe, ÉCHAP, rechargement — gardée (18.6)', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-scene-script', testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.2.0',
      title: `Script e2e ${id}`,
      nodes: [
        {
          id: 'START',
          speaker: 'Forgeron',
          line: 'Bienvenue à la forge.',
          choices: [
            { choiceId: 'c-1', text: 'Montrez-moi la lame.', targetNode: 'node-lame' },
            { choiceId: 'c-2', text: 'Au revoir.', targetNode: 'node-fin' },
          ],
        },
        { id: 'node-lame', title: 'La lame', speaker: 'Forgeron', line: 'Elle chante encore.', choices: [{ choiceId: 'c-3', text: 'Belle.' }] },
        { id: 'node-fin', title: 'Adieu', speaker: 'Forgeron', line: 'Bonne route.', choices: [{ choiceId: 'c-4', text: 'Merci.' }] },
      ],
    })

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=script`)
    const opening = page.getByRole('article', { name: /Réplique .* de Forgeron/ }).first()
    await expect(page.getByRole('article', { name: 'Réplique La lame de Forgeron' })).toBeVisible({ timeout: E2E_MS.graphLoad })

    await opening.getByText('Au revoir.').click()
    const field = opening.getByRole('textbox', { name: 'Réponse 02' })
    await expect(field).toBeFocused()
    await expect(opening.getByText('EN ÉCRITURE')).toBeVisible()
    // Le clic dans le texte ne suit pas la réponse : la lame reste le bloc suivant.
    await expect(page.getByRole('article', { name: 'Réplique La lame de Forgeron' })).toBeVisible()
    await page.keyboard.press('End')
    await page.keyboard.type(' À bientôt.')
    await page.keyboard.press('Escape')
    await expect(field).toHaveCount(0)
    await expect(opening).toContainText('Au revoir. À bientôt.')

    await expect
      .poll(
        async () => {
          const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
          const body = (await res.json()) as {
            document?: { nodes?: Array<{ id: string; choices?: Array<Record<string, unknown>> }> }
          }
          return body.document?.nodes?.find((n) => n.id === 'START')?.choices?.[1]
        },
        { timeout: E2E_MS.graphLoad },
      )
      .toEqual({ choiceId: 'c-2', text: 'Au revoir. À bientôt.', targetNode: 'node-fin' })
    const validation = await request.post(`${API_BASE}/api/v1/dialogues/${encodeURIComponent(id)}/validate-schema`)
    expect(validation.status()).toBe(200)
    expect(((await validation.json()) as { is_valid?: boolean }).is_valid).toBe(true)

    await page.reload()
    await expect(page.getByRole('article', { name: /Réplique .* de Forgeron/ }).first()).toContainText(
      'Au revoir. À bientôt.',
      { timeout: E2E_MS.graphLoad },
    )
  })

  test('mécaniques d’une réponse dans le bloc : « + » sans suivre, delta et test, ÉCHAP, relu par GET (20.9 lot A)', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-scene-script', testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.2.0',
      title: `Script e2e ${id}`,
      nodes: [
        {
          id: 'START',
          speaker: 'Forgeron',
          line: 'Bienvenue à la forge.',
          choices: [
            { choiceId: 'c-1', text: 'Montrez-moi la lame.', targetNode: 'node-lame' },
            { choiceId: 'c-2', text: 'Au revoir.', targetNode: 'node-fin' },
          ],
        },
        { id: 'node-lame', title: 'La lame', speaker: 'Forgeron', line: 'Elle chante encore.', choices: [{ choiceId: 'c-3', text: 'Belle.' }] },
        { id: 'node-fin', title: 'Adieu', speaker: 'Forgeron', line: 'Bonne route.', choices: [{ choiceId: 'c-4', text: 'Merci.' }] },
      ],
    })

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=script`)
    const opening = page.getByRole('article', { name: /Réplique .* de Forgeron/ }).first()
    await expect(page.getByRole('article', { name: 'Réplique La lame de Forgeron' })).toBeVisible({ timeout: E2E_MS.graphLoad })

    const add = opening.getByRole('button', { name: 'Ajouter une mécanique' }).nth(1)
    await add.click()
    const popover = page.getByRole('dialog', { name: 'Mécaniques de la réponse' })
    await expect(popover).toContainText(/réponse 02/i)
    // Le « + » ne suit pas la réponse : la lame reste le bloc suivant.
    await expect(page.getByRole('article', { name: 'Réplique La lame de Forgeron' })).toBeVisible()

    await popover.getByRole('button', { name: 'Ajouter : Influence' }).click()
    await popover.getByRole('spinbutton', { name: 'Influence' }).fill('-2')
    await expect(opening.getByRole('button', { name: 'INFLUENCE −2' })).toBeVisible()
    await popover.getByRole('button', { name: 'Ajouter : Test' }).click()
    await popover.getByLabel('Caractéristique').fill('Volonté')
    await popover.getByLabel('Compétence').fill('Commandement')
    await popover.getByLabel('Difficulté').fill('10')
    await page.keyboard.press('Escape')
    await expect(popover).toHaveCount(0)
    await expect(add).toBeFocused()
    // Dans le store, la réponse testée n'a pas de `targetNode` : sa suite est l'issue « Réussite ».
    expect((await storeNodes(page)).find((n) => n.id === 'START')?.choices?.[1]).toEqual({
      choiceId: 'c-2',
      text: 'Au revoir.',
      influenceDelta: -2,
      test: 'Volonté+Commandement:10',
      testSuccessNode: 'node-fin',
    })

    await expect
      .poll(
        async () => {
          const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
          const body = (await res.json()) as {
            document?: { nodes?: Array<{ id: string; choices?: Array<Record<string, unknown>> }> }
          }
          return body.document?.nodes?.find((n) => n.id === 'START')?.choices?.[1]
        },
        { timeout: E2E_MS.graphLoad },
      )
      // Le PUT de document normalise : toute réponse sans cible y reçoit `END` (`_clean_choice`), testée comprise.
      .toEqual({ choiceId: 'c-2', text: 'Au revoir.', targetNode: 'END', influenceDelta: -2, test: 'Volonté+Commandement:10', testSuccessNode: 'node-fin' })
  })

  test('locuteur et titre dans l’en-tête du bloc : suggestion cliquée, rechargement, CTRL+CLIC (18.7)', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-scene-script', testInfo)
    // Nom hors GDD : le catalogue, une fois chargé, remplacerait la graphie du dialogue par la sienne.
    const opening = {
      id: 'START',
      speaker: 'Forgeron',
      line: 'Bienvenue à la forge.',
      choices: [{ choiceId: 'c-1', text: 'Montrez-moi la lame.', targetNode: 'node-lame' }],
    }
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.2.0',
      title: `Script e2e ${id}`,
      nodes: [
        opening,
        { id: 'node-lame', title: 'La lame', speaker: "Brann T'sol", line: 'Elle chante encore.', choices: [{ choiceId: 'c-2', text: 'Belle.' }] },
      ],
    })

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=script`)
    const block = page.locator('[data-block="START"]')
    await expect(block).toBeVisible({ timeout: E2E_MS.graphLoad })

    await block.getByTestId('dialogue-speaker-read').click()
    await expect(block.getByRole('combobox', { name: 'Locuteur' })).toBeFocused()
    await expect(block.getByText('EN ÉCRITURE')).toBeVisible()
    await page.keyboard.press('Control+a')
    await page.keyboard.type('brann tsol')
    await page.getByRole('option', { name: "Brann T'sol" }).click()
    await expect(block.getByTestId('dialogue-speaker-read')).toHaveText("Brann T'sol")

    await expect(block.getByTestId('dialogue-title-read')).toHaveText('Ouverture')
    await block.getByTestId('dialogue-title-read').click()
    await expect(block.getByRole('textbox', { name: 'Titre' })).toHaveValue('')
    await page.keyboard.type('Seuil de la forge')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('article', { name: "Réplique Seuil de la forge de Brann T'sol" })).toBeVisible()

    await expect
      .poll(
        async () => {
          const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
          const body = (await res.json()) as { document?: { nodes?: DocNode[] } }
          return body.document?.nodes?.find((n) => n.id === 'START')
        },
        { timeout: E2E_MS.graphLoad },
      )
      .toEqual({ ...opening, speaker: "Brann T'sol", title: 'Seuil de la forge' })
    const validation = await request.post(`${API_BASE}/api/v1/dialogues/${encodeURIComponent(id)}/validate-schema`)
    expect(((await validation.json()) as { is_valid?: boolean }).is_valid).toBe(true)

    await page.reload()
    await expect(page.getByRole('article', { name: "Réplique Seuil de la forge de Brann T'sol" })).toBeVisible({
      timeout: E2E_MS.graphLoad,
    })

    await block.getByTestId('dialogue-title-read').click({ modifiers: ['Control'] })
    await expect(page).toHaveURL(/vue=graphe/)
    await expect(page.getByRole('textbox', { name: 'Titre' })).toHaveCount(0)
  })

  test('ajouter et supprimer une réponse dans le bloc, rechargement (18.6 lot B)', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-scene-script', testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.2.0',
      title: `Script e2e ${id}`,
      nodes: [
        {
          id: 'START',
          speaker: 'Forgeron',
          line: 'Bienvenue à la forge.',
          choices: [
            { choiceId: 'c-1', text: 'Montrez-moi la lame.', targetNode: 'node-lame' },
            { choiceId: 'c-2', text: 'Au revoir.', targetNode: 'node-fin' },
          ],
        },
        { id: 'node-lame', title: 'La lame', speaker: 'Forgeron', line: 'Elle chante encore.', choices: [{ choiceId: 'c-3', text: 'Belle.' }] },
        { id: 'node-fin', title: 'Adieu', speaker: 'Forgeron', line: 'Bonne route.', choices: [{ choiceId: 'c-4', text: 'Merci.' }] },
      ],
    })
    const startChoices = async () => {
      const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
      const body = (await res.json()) as {
        document?: { nodes?: Array<{ id: string; choices?: Array<Record<string, unknown>> }> }
      }
      return body.document?.nodes?.find((n) => n.id === 'START')?.choices
    }

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=script`)
    const opening = page.getByRole('article', { name: /Réplique .* de Forgeron/ }).first()
    await expect(page.getByRole('article', { name: 'Réplique La lame de Forgeron' })).toBeVisible({ timeout: E2E_MS.graphLoad })

    await opening.getByRole('button', { name: '+ Réponse' }).click()
    await expect(opening.getByRole('textbox', { name: 'Réponse 03' })).toBeFocused()
    await page.keyboard.type('Je reviendrai.')
    await page.keyboard.press('Escape')
    await expect(opening).toContainText('Je reviendrai.')
    // Le chemin suivi ne bouge pas : la lame reste le bloc suivant.
    await expect(page.getByRole('article', { name: 'Réplique La lame de Forgeron' })).toBeVisible()

    await opening.getByText('Au revoir.').hover()
    await opening.getByRole('button', { name: 'Supprimer la réponse 02' }).click()
    await expect(page.getByText('Réponse supprimée')).toBeVisible()
    await expect(opening.getByText('Au revoir.')).toHaveCount(0)
    await expect
      .poll(startChoices, { timeout: E2E_MS.graphLoad })
      .toEqual([
        { choiceId: 'c-1', text: 'Montrez-moi la lame.', targetNode: 'node-lame' },
        { choiceId: expect.stringMatching(/^choice_START_[0-9a-f]{8}$/), text: 'Je reviendrai.', targetNode: 'END' },
      ])

    await page.reload()
    const reloaded = page.getByRole('article', { name: /Réplique .* de Forgeron/ }).first()
    await expect(reloaded).toContainText('Je reviendrai.', { timeout: E2E_MS.graphLoad })
    await expect(reloaded.getByText('Au revoir.')).toHaveCount(0)
  })

  test('ouverte en vue Script, Écrire puis ALT+2 : la réplique est mesurée et dans le cadre du graphe', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-scene-script', testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.2.0',
      title: `Script e2e ${id}`,
      nodes: [
        {
          id: 'START',
          speaker: 'Forgeron',
          line: 'Bienvenue à la forge.',
          choices: [{ choiceId: 'c-1', text: 'Montrez-moi la lame.', targetNode: 'node-lame' }],
        },
        { id: 'node-lame', title: 'La lame', speaker: 'Forgeron', line: 'Elle chante encore.', choices: [{ choiceId: 'c-2', text: 'Belle.' }] },
      ],
    })

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=script`)
    const slot = page.getByRole('region', { name: 'Suite à écrire' })
    await expect(slot).toBeVisible({ timeout: E2E_MS.graphLoad })
    await slot.getByRole('button', { name: /Écrire la réplique de Forgeron…/ }).click()
    let newId = ''
    await expect
      .poll(async () => {
        const lame = (await storeNodes(page)).find((n) => n.id === 'node-lame')
        newId = String(lame?.choices?.[0]?.targetNode ?? '')
        return newId
      })
      .toMatch(/^manual-/)

    await page.locator('body').click({ position: { x: 5, y: 300 } })
    await page.keyboard.press('Alt+2')
    await expect(page).toHaveURL(/vue=graphe/)
    const pane = page.locator('.react-flow')
    const created = page.locator(`.react-flow__node[data-id="${newId}"]`)
    await expect(created).toBeVisible({ timeout: E2E_MS.ui })
    await expect
      .poll(async () => {
        const [box, frame] = await Promise.all([created.boundingBox(), pane.boundingBox()])
        if (!box || !frame || box.width === 0 || box.height === 0) return false
        return (
          box.x >= frame.x &&
          box.y >= frame.y &&
          box.x + box.width <= frame.x + frame.width &&
          box.y + box.height <= frame.y + frame.height
        )
      }, { timeout: E2E_MS.ui })
      .toBe(true)
  })

  test('TAB va à la suite vide suivante ; CTRL+CLIC ouvre la réplique centrée dans le graphe @smoke', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-scene-script', testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.2.0',
      title: `Script e2e ${id}`,
      nodes: [
        {
          id: 'START',
          speaker: 'Forgeron',
          line: 'Bienvenue à la forge.',
          choices: [
            { choiceId: 'c-1', text: 'Montrez-moi la lame.', targetNode: 'node-lame' },
            {
              choiceId: 'c-2',
              text: 'Je veux tenter le marteau.',
              test: 'Force+Artisanat:12',
              testSuccessNode: 'node-reussite',
              testFailureNode: 'node-echec',
            },
          ],
        },
        { id: 'node-lame', title: 'La lame', speaker: 'Forgeron', line: 'Elle chante encore.', choices: [{ choiceId: 'c-3', text: 'Belle.' }] },
        { id: 'node-reussite', title: 'Réussite', speaker: 'Forgeron', line: 'Joli coup.', choices: [{ choiceId: 'c-4', text: 'Merci.' }] },
        { id: 'node-echec', title: 'Échec', speaker: 'Forgeron', line: 'Raté.', choices: [{ choiceId: 'c-5', text: 'Encore.' }] },
      ],
    })

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=script`)
    await expect(page.getByRole('article', { name: 'Réplique La lame de Forgeron' })).toBeVisible({ timeout: E2E_MS.graphLoad })
    await expect(page.getByTestId('script-thread-keys')).toContainText('CTRL+CLIC · OUVRIR DANS LE GRAPHE')

    // Suites atteignables : START·02·É. CRIT, START·02·R. CRIT, lame·01 (fin actuelle), échec·01, réussite·01.
    await page.keyboard.press('Tab')
    await expect(page.getByRole('article', { name: 'Réplique Échec de Forgeron' })).toBeVisible()
    await expect(page.getByTestId('script-tab-banner')).toHaveText(/SUITE VIDE SUIVANTE\s*4 \/ 5/)
    await expect(page.getByRole('region', { name: 'Suite à écrire · 4 sur 5' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(page.getByTestId('script-tab-banner')).toContainText('5 / 5')

    // CTRL+CLIC sur la réplique d'ouverture : vue Graphe, nœud sélectionné et centré.
    await page.getByRole('article', { name: 'Réplique Ouverture de Forgeron' }).getByText('Bienvenue à la forge.').click({ modifiers: ['Control'] })
    await expect(page).toHaveURL(/vue=graphe/)
    const pane = page.locator('.react-flow')
    const node = page.locator('.react-flow__node[data-id="START"]')
    await expect(node).toHaveClass(/selected/, { timeout: E2E_MS.ui })
    await expect
      .poll(async () => {
        const [box, frame] = await Promise.all([node.boundingBox(), pane.boundingBox()])
        if (!box || !frame || box.width === 0) return Number.POSITIVE_INFINITY
        // Centré sur les deux axes : une carte non mesurée au moment du recentrage dériverait.
        return Math.max(
          Math.abs(box.x + box.width / 2 - (frame.x + frame.width / 2)),
          Math.abs(box.y + box.height / 2 - (frame.y + frame.height / 2)),
        )
      }, { timeout: E2E_MS.ui })
      .toBeLessThan(40)
  })
})
