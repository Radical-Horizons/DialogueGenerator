/**
 * Story 20.24 lot A : vue Jouer d'une scène seedée — ALT+3 ouvre la partie à l'ouverture sans
 * aucun champ ; un test se résout sans dé sur les scores du rail, une issue se force, on revient
 * d'un choix ; un choix masqué reste grisé et sa touche ne fait rien ; après trois choix, ALT+1
 * montre le Script sur le chemin joué, et le document n'a pas bougé. Aucun appel LLM.
 *
 * Lot B : flag posé par l'ouverture (ligne de début, rail « POSÉ · OUVERTURE ») ; une réponse
 * verrouillée par un trait s'ouvre quand on monte le trait dans le rail, se joue, et les deltas
 * de respect arrivent chez le locuteur ; le trait survit à l'aller-retour Script, le document non.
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
    await expect(page.getByTestId('scene-play-count')).toHaveText('PARTIE · AUCUN CHOIX')

    // Choix masqué : grisé, la variable et sa valeur attendue ; sa touche ne fait rien.
    const locked = page.getByTestId('play-choice').nth(2)
    await expect(locked).toHaveAttribute('data-status', 'locked')
    await expect(locked).toContainText('MetGrish = true')
    await expect(locked).toContainText('VERROUILLÉE')
    await page.keyboard.press('3')
    await expect(page.getByTestId('scene-play-count')).toHaveText('PARTIE · AUCUN CHOIX')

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
    await expect(page.getByTestId('scene-play-count')).toHaveText('PARTIE · 1 CHOIX')

    // Forcer l'échec critique : la partie repart de cette issue.
    await page.getByRole('button', { name: /Forcer l'issue É\. CRIT/ }).click()
    await expect(page.getByTestId('play-resolution-line')).toContainText('› ÉCHEC CRITIQUE, ISSUE FORCÉE')
    await expect(current).toContainText('Le fil casse.')

    // Revenir d'un choix : retour à l'ouverture.
    await page.keyboard.press('Backspace')
    await expect(page.getByTestId('scene-play-count')).toHaveText('PARTIE · AUCUN CHOIX')
    await expect(current).toContainText('Ah. Une présence.')

    // Trois choix jusqu'à la fin de la scène.
    await page.keyboard.press('1')
    await expect(current).toContainText('La cicatrice tient.')
    await page.keyboard.press('1')
    await expect(current).toContainText('Maintenant, tu paies.')
    await page.keyboard.press('1')
    await expect(page.getByTestId('play-end')).toContainText('FIN DE LA SCÈNE')
    await expect(page.getByTestId('scene-play-count')).toHaveText('PARTIE · 3 CHOIX')

    // Le Script suit le chemin joué.
    await page.keyboard.press('Alt+1')
    await expect(page).toHaveURL(/vue=script/)
    await expect(page.getByTestId('script-crumb')).toContainText('START › 01 › RÉUSSITE › 01 › 01', { timeout: E2E_MS.ui })
    await expect(page.getByRole('article', { name: 'Réplique Suite de Grish' })).toBeVisible()
    await expect(page.getByRole('article', { name: 'Réplique Fin de Grish' })).toBeVisible()

    // La partie reprend telle quelle au retour.
    await page.keyboard.press('Alt+3')
    await expect(page.getByTestId('play-end')).toBeVisible()
    await expect(page.getByTestId('scene-play-count')).toHaveText('PARTIE · 3 CHOIX')

    const after = await readDocument(request, id)
    expect(after.revision).toBe(before.revision)
    expect(after.document.nodes).toEqual(before.document.nodes)
  })

  test('lot B : flag d’ouverture, réponse à trait déverrouillée depuis le rail, respect du locuteur', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-scene-play', testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.2.0',
      title: `Jouer lot B e2e ${id}`,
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
    await expect(page.getByTestId('scene-play-count')).toHaveText('PARTIE · AUCUN CHOIX')

    // Monter le trait dans le rail : jouable sans recharger, la note disparaît.
    await rail.getByRole('spinbutton', { name: 'Trait Empathique' }).fill('60')
    await expect(traitChoice).toHaveAttribute('data-status', 'playable')
    await expect(traitChoice).toContainText('EMPATHIQUE ≥ 50 ✓')
    await expect(rail.getByTestId('play-trait-note')).toHaveCount(0)
    await page.getByTestId('play-scroller').click({ position: { x: 5, y: 5 } })
    await page.keyboard.press('1')
    await expect(current).toContainText('La cicatrice tient.')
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
})
