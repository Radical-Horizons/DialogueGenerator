/**
 * Story 20.24 lot A : vue Jouer d'une scène seedée — ALT+3 ouvre la partie à l'ouverture sans
 * aucun champ ; un test se résout sans dé sur les scores du rail, une issue se force, on revient
 * d'un choix ; un choix masqué reste grisé et sa touche ne fait rien ; après trois choix, ALT+1
 * montre le Script sur le chemin joué, et le document n'a pas bougé. Aucun appel LLM.
 *
 * Lot B : flag posé par l'ouverture (ligne de début, rail « POSÉ · OUVERTURE ») ; une réponse
 * verrouillée par un trait s'ouvre quand on monte le trait dans le rail, se joue, et les deltas
 * de respect vont au PJ possédé de la fiche, quel que soit le locuteur (story 11.3) ; le trait survit à l'aller-retour Script, le document non.
 *
 * Lot C : P depuis le Script, l'onglet JOUER et « Jouer » de Qualités ▾
 * ouvrent la vue Jouer ; l'issue imposée aux tests à venir donne la branche Échec ;
 * J va à une réplique (plus court chemin), G l'ouvre dans le graphe ; à 375 px, ni rail ni
 * outils, choix au bas de l'écran de 44 px au moins. Le document ne bouge pas.
 */
import { test, expect, type APIRequestContext } from '@playwright/test'
import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'

async function readDocument(request: APIRequestContext, id: string) {
  const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  expect(res.ok()).toBe(true)
  return (await res.json()) as { revision: number; document: { nodes: unknown[] } }
}

test.describe('Vue Jouer (story 20.24)', () => {
  test.afterEach(async ({ request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-scene-play', testInfo)
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  })

  test('ALT+3, choisir, résoudre, forcer, revenir, puis le Script suit la partie @smoke', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-scene-play', testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.2.0',
      title: `Jouer e2e ${id}`,
      nodes: [
        {
          id: 'START',
          speaker: 'Grish',
          line: '*Il lève les yeux de l’enclume.* Ah. Une présence.',
          choices: [
            {
              choiceId: 'c-1',
              text: 'Suturer sans effacer.',
              test: 'Raison+Artisanat:12',
              testCriticalFailureNode: 'node-ecrit',
              testFailureNode: 'node-echec',
              testSuccessNode: 'node-reussite',
              testCriticalSuccessNode: 'node-rcrit',
            },
            { choiceId: 'c-2', text: 'Répare la caravane.', targetNode: 'node-echec' },
            {
              choiceId: 'c-3',
              text: 'Je me souviens de toi.',
              targetNode: 'node-echec',
              visibilityConditions: {
                combinator: 'AND',
                items: [{ kind: 'flag_bool', flagId: 'MetGrish', equals: true }],
              },
            },
          ],
        },
        { id: 'node-ecrit', title: 'Échec critique', speaker: 'Grish', line: 'Le fil casse.', choices: [{ choiceId: 'c-4', text: 'Arrachez.' }] },
        { id: 'node-echec', title: 'Échec', speaker: 'Grish', line: 'Pas comme ça.', choices: [{ choiceId: 'c-5', text: 'J’accepte.' }] },
        { id: 'node-rcrit', title: 'Réussite critique', speaker: 'Grish', line: 'Parfait.', choices: [{ choiceId: 'c-6', text: 'Merci.' }] },
        {
          id: 'node-reussite',
          title: 'Réussite',
          speaker: 'Grish',
          line: 'La cicatrice tient.',
          choices: [{ choiceId: 'c-7', text: 'Et maintenant ?', targetNode: 'node-suite' }],
        },
        {
          id: 'node-suite',
          title: 'Suite',
          speaker: 'Grish',
          line: 'Maintenant, tu paies.',
          choices: [{ choiceId: 'c-8', text: 'Combien ?', targetNode: 'node-fin' }],
        },
        { id: 'node-fin', title: 'Fin', speaker: 'Grish', line: 'Assez.' },
      ],
    })

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=graphe`)
    await expect(page.getByTestId('scene-context-count')).toBeVisible({ timeout: E2E_MS.graphLoad })
    const before = await readDocument(request, id)

    await page.keyboard.press('Alt+3')
    await expect(page).toHaveURL(/vue=jouer/)
    const current = page.getByTestId('play-current')
    await expect(current).toContainText('Ah. Une présence.', { timeout: E2E_MS.ui })
    await expect(page.getByTestId('play-scroller').locator('textarea, input')).toHaveCount(0)
    await expect(page.getByTestId('scene-play-count')).toHaveText('PARTIE · AUCUNE RÉPONSE CHOISIE')

    // Choix masqué : grisé, la variable et sa valeur attendue ; sa touche ne fait rien.
    const locked = page.getByTestId('play-choice').nth(2)
    await expect(locked).toHaveAttribute('data-status', 'locked')
    await expect(locked).toContainText('MetGrish = true')
    await expect(locked).toContainText('VERROUILLÉE')
    await page.keyboard.press('3')
    await expect(page.getByTestId('scene-play-count')).toHaveText('PARTIE · AUCUNE RÉPONSE CHOISIE')

    // Scores du test : Raison 8 + Artisanat 6 contre DD 12.
    const rail = page.getByTestId('play-rail')
    await rail.getByRole('spinbutton', { name: 'Attribut Raison' }).fill('8')
    await rail.getByRole('spinbutton', { name: 'Compétence Artisanat' }).fill('6')
    await page.getByTestId('play-scroller').click({ position: { x: 5, y: 5 } })

    await page.keyboard.press('1')
    await expect(page.getByTestId('play-resolution-line')).toContainText(
      'TEST ARTISANAT · DD 12 — SCORE 14 (RAISON 8 + ARTISANAT 6) · RÉUSSITE',
    )
    await expect(current).toContainText('La cicatrice tient.')
    await expect(page.getByTestId('play-crumb')).toHaveText('START › 01 › RÉUSSITE')
    await expect(page.getByTestId('scene-play-count')).toHaveText('PARTIE · 1 RÉPONSE CHOISIE')

    // Forcer l'échec critique : la partie repart de cette issue.
    await page.getByRole('button', { name: /Forcer l'issue É\. CRIT/ }).click()
    await expect(page.getByTestId('play-resolution-line')).toContainText('› ÉCHEC CRITIQUE, ISSUE FORCÉE')
    await expect(current).toContainText('Le fil casse.')

    // Revenir à la réponse précédente : retour à l'ouverture.
    await page.keyboard.press('Backspace')
    await expect(page.getByTestId('scene-play-count')).toHaveText('PARTIE · AUCUNE RÉPONSE CHOISIE')
    await expect(current).toContainText('Ah. Une présence.')

    // Trois choix jusqu'à la fin de la scène.
    await page.keyboard.press('1')
    await expect(current).toContainText('La cicatrice tient.')
    await page.keyboard.press('1')
    await expect(current).toContainText('Maintenant, tu paies.')
    await page.keyboard.press('1')
    await expect(page.getByTestId('play-end')).toContainText('FIN DE LA SCÈNE')
    await expect(page.getByTestId('scene-play-count')).toHaveText('PARTIE · 3 RÉPONSES CHOISIES')

    // Le Script suit le chemin joué.
    await page.keyboard.press('Alt+1')
    await expect(page).toHaveURL(/vue=script/)
    await expect(page.getByTestId('script-crumb')).toContainText('START › 01 › RÉUSSITE › 01 › 01', { timeout: E2E_MS.ui })
    await expect(page.getByRole('article', { name: 'Réplique Suite de Grish' })).toBeVisible()
    await expect(page.getByRole('article', { name: 'Réplique Fin de Grish' })).toBeVisible()

    // La partie reprend telle quelle au retour.
    await page.keyboard.press('Alt+3')
    await expect(page.getByTestId('play-end')).toBeVisible()
    await expect(page.getByTestId('scene-play-count')).toHaveText('PARTIE · 3 RÉPONSES CHOISIES')

    const after = await readDocument(request, id)
    expect(after.revision).toBe(before.revision)
    expect(after.document.nodes).toEqual(before.document.nodes)
  })

  test('lot B : flag d’ouverture, réponse à trait déverrouillée depuis le rail, respect du PJ possédé', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-scene-play', testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.2.0',
      title: `Jouer lot B e2e ${id}`,
      scene: {
        npcs: [{ name: 'Grish', entryId: null }],
        pc: { name: 'Uresaïr', entryId: null },
        place: null,
        linkedEntries: [],
        brief: '',
        tones: [],
      },
      nodes: [
        {
          id: 'START',
          speaker: 'Grish',
          line: 'Ah. Une présence.',
          consequences: { flag: 'MET_GRISH' },
          choices: [
            {
              choiceId: 'c-1',
              text: 'Suturer avec douceur.',
              // Au-dessus de toute valeur de départ de la base « Axes de caractère ».
              traitRequirements: [{ trait: 'Empathique', minValue: 50 }],
              respectDelta: 2,
              targetNode: 'node-suite',
            },
            {
              choiceId: 'c-2',
              text: 'Je me souviens de toi.',
              targetNode: 'node-suite',
              visibilityConditions: {
                combinator: 'AND',
                items: [{ kind: 'flag_bool', flagId: 'MET_GRISH', equals: true }],
              },
            },
          ],
        },
        {
          id: 'node-suite',
          title: 'Suite',
          speaker: 'Grish',
          line: 'La cicatrice tient.',
          choices: [{ choiceId: 'c-3', text: 'Merci.', respectDelta: -1, targetNode: 'node-fin' }],
        },
        { id: 'node-fin', title: 'Fin', speaker: 'Grish', line: 'Assez.' },
      ],
    })

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=graphe`)
    await expect(page.getByTestId('scene-context-count')).toBeVisible({ timeout: E2E_MS.graphLoad })
    const before = await readDocument(request, id)

    await page.keyboard.press('Alt+3')
    await expect(page).toHaveURL(/vue=jouer/)
    const current = page.getByTestId('play-current')
    await expect(current).toContainText('Ah. Une présence.', { timeout: E2E_MS.ui })

    // Flag posé par l'ouverture : ligne de début, rail, et la condition qui le lit s'ouvre.
    await expect(page.getByTestId('play-marker').first()).toHaveText('DÉBUT DE LA SCÈNE · FLAG MET_GRISH POSÉ')
    const rail = page.getByTestId('play-rail')
    await expect(rail.getByTestId('play-flag-state').first()).toHaveText('POSÉ · OUVERTURE')
    await expect(page.getByTestId('play-choice').nth(1)).toHaveAttribute('data-status', 'playable')

    // Réponse à trait verrouillée ; sa touche ne fait rien.
    const traitChoice = page.getByTestId('play-choice').first()
    await expect(traitChoice).toHaveAttribute('data-status', 'locked')
    await expect(traitChoice.getByTestId('play-choice-reason')).toContainText('EMPATHIQUE ≥ 50')
    await expect(rail.getByTestId('play-trait-note')).toHaveText('VERROUILLE 1 RÉPONSE ICI')
    await page.keyboard.press('1')
    await expect(page.getByTestId('scene-play-count')).toHaveText('PARTIE · AUCUNE RÉPONSE CHOISIE')

    // Monter le trait dans le rail : jouable sans recharger, la note disparaît.
    await rail.getByRole('spinbutton', { name: 'Trait Empathique' }).fill('60')
    await expect(traitChoice).toHaveAttribute('data-status', 'playable')
    await expect(traitChoice).toContainText('EMPATHIQUE ≥ 50 ✓')
    await expect(rail.getByTestId('play-trait-note')).toHaveCount(0)
    await page.getByTestId('play-scroller').click({ position: { x: 5, y: 5 } })
    await page.keyboard.press('1')
    await expect(current).toContainText('La cicatrice tient.')
    await expect(rail.getByTestId('play-relation')).toContainText("URESAÏR — ENVERS L'ÉTHÉRÉE")
    await expect(rail.getByRole('spinbutton', { name: 'Respect' })).toHaveValue('2')

    // Aller-retour par le Script : trait et partie intacts.
    await page.keyboard.press('Alt+1')
    await expect(page).toHaveURL(/vue=script/)
    // Le Script doit être rendu avant ALT+3, comme au lot A : sinon la touche part trop tôt.
    await expect(page.getByRole('article', { name: 'Réplique Suite de Grish' })).toBeVisible({ timeout: E2E_MS.ui })
    await page.keyboard.press('Alt+3')
    await expect(page).toHaveURL(/vue=jouer/)
    await expect(page.getByTestId('play-current')).toContainText('La cicatrice tient.', { timeout: E2E_MS.ui })
    await expect(page.getByTestId('play-rail').getByRole('spinbutton', { name: 'Trait Empathique' })).toHaveValue('60')
    await expect(page.getByTestId('play-rail').getByTestId('play-flag-state').first()).toHaveText('POSÉ · OUVERTURE')

    const after = await readDocument(request, id)
    expect(after.revision).toBe(before.revision)
    expect(after.document.nodes).toEqual(before.document.nodes)
  })

  test('lot C : P, onglet JOUER, « Jouer » de Qualités ▾, issue imposée, J, G, puis téléphone 375 px', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-scene-play', testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.2.0',
      title: `Jouer lot C ${id}`,
      nodes: [
        {
          id: 'START',
          speaker: 'Grish',
          line: 'Ah. Une présence.',
          choices: [
            {
              choiceId: 'c-1',
              text: 'Suturer sans effacer.',
              test: 'Raison+Artisanat:12',
              testCriticalFailureNode: 'node-echec',
              testFailureNode: 'node-echec',
              testSuccessNode: 'node-reussite',
              testCriticalSuccessNode: 'node-reussite',
            },
            { choiceId: 'c-2', text: 'Répare la caravane.', targetNode: 'node-suite' },
          ],
        },
        { id: 'node-echec', title: 'Échec', speaker: 'Grish', line: 'Pas comme ça.', choices: [{ choiceId: 'c-3', text: 'J’accepte.' }] },
        {
          id: 'node-reussite',
          title: 'Réussite',
          speaker: 'Grish',
          line: 'La cicatrice tient.',
          choices: [{ choiceId: 'c-4', text: 'Et maintenant ?', targetNode: 'node-suite' }],
        },
        {
          id: 'node-suite',
          title: 'Suite',
          speaker: 'Grish',
          line: 'Maintenant, tu paies.',
          choices: [
            { choiceId: 'c-5', text: 'Combien ?' },
            { choiceId: 'c-6', text: 'Rien du tout.' },
          ],
        },
      ],
    })

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=script`)
    await expect(page.getByTestId('scene-context-count')).toBeVisible({ timeout: E2E_MS.graphLoad })
    const before = await readDocument(request, id)

    // P depuis le Script (hors champ) : la vue Jouer.
    await page.getByTestId('scene-status-bar').click({ position: { x: 2, y: 2 } })
    await page.keyboard.press('p')
    await expect(page).toHaveURL(/vue=jouer/)
    await expect(page.getByTestId('play-view')).toBeVisible()

    // Onglet JOUER depuis le graphe, puis « Jouer » de Qualités ▾.
    await page.keyboard.press('Alt+2')
    await expect(page).toHaveURL(/vue=graphe/)
    await expect(page.getByTestId('play-view')).toBeHidden()
    await page.getByTestId('scene-view-bar').getByRole('button', { name: /^JOUER/ }).click()
    await expect(page).toHaveURL(/vue=jouer/)
    await expect(page.getByTestId('play-view')).toBeVisible()
    await page.keyboard.press('Alt+2')
    await expect(page).toHaveURL(/vue=graphe/)
    await page.getByTestId('btn-quality-dropdown').click()
    await page.getByTestId('btn-dialogue-preview').click()
    await expect(page).toHaveURL(/vue=jouer/)
    await expect(page.getByTestId('play-view')).toBeVisible()

    // Issue imposée : ÉCHEC contre une RÉUSSITE calculée (8 + 6 contre DD 12).
    const rail = page.getByTestId('play-rail')
    const current = page.getByTestId('play-current')
    await rail.getByRole('spinbutton', { name: 'Attribut Raison' }).fill('8')
    await rail.getByRole('spinbutton', { name: 'Compétence Artisanat' }).fill('6')
    await page.getByTestId('play-forced-issue').selectOption({ label: 'ÉCHEC' })
    await page.getByTestId('play-scroller').click({ position: { x: 5, y: 5 } })
    await page.keyboard.press('1')
    await expect(page.getByTestId('play-resolution-line')).toContainText('ISSUE FORCÉE')
    await expect(current).toContainText('Pas comme ça.')

    // J : la réplique « Suite » ; la partie suit le plus court chemin (réponse 2).
    await page.keyboard.press('r')
    await page.keyboard.press('j')
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('combobox').fill('node-suite')
    await dialog.getByRole('option').first().click()
    await expect(current).toContainText('Maintenant, tu paies.')
    await expect(page.getByTestId('play-crumb')).toHaveText('START › 02')
    await expect(page.getByTestId('play-coverage')).toContainText('RÉPLIQUES VUES')

    // G : la réplique en cours dans le graphe.
    await page.getByTestId('play-scroller').click({ position: { x: 5, y: 5 } })
    await page.keyboard.press('g')
    await expect(page).toHaveURL(/vue=graphe/)

    // Téléphone : ni rail ni outils de barre, choix au bas de l'écran, cibles de 44 px au moins.
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=jouer`)
    const pinned = page.getByTestId('play-pinned')
    await expect(pinned).toBeVisible({ timeout: E2E_MS.graphLoad })
    await expect(page.getByTestId('play-rail')).toHaveCount(0)
    await expect(page.getByTestId('scene-play-notice')).toHaveText("PARTIE · N'ÉCRIT RIEN DANS LA SCÈNE")
    const viewport = page.viewportSize()
    const box = await pinned.boundingBox()
    expect(box && viewport ? box.y + box.height : 0).toBeGreaterThan((viewport?.height ?? 0) - 80)
    for (const row of await pinned.getByTestId('play-choice').all()) {
      const rowBox = await row.locator('button').first().boundingBox()
      expect(rowBox?.height ?? 0).toBeGreaterThanOrEqual(44)
    }
    for (const name of ['Rejouer la partie', "Revenir à la réponse précédente"]) {
      const buttonBox = await page.getByRole('button', { name }).boundingBox()
      expect(buttonBox?.height ?? 0).toBeGreaterThanOrEqual(44)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)

    const after = await readDocument(request, id)
    expect(after.revision).toBe(before.revision)
    expect(after.document.nodes).toEqual(before.document.nodes)
  })
})
