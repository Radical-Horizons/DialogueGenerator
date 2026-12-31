/**
 * Story 20.26 lot A : Accueil des scènes. On ouvre une scène en vue Jouer, on revient à
 * l'Accueil : sa ligne montre extrait, comptes et distribution, « REPRENDRE » la nomme avec sa
 * position, et ↵ la rouvre dans la vue où elle a été laissée. Lot B : barre « Filtrer et
 * trier » (recherche, aucun résultat, « Retirer les filtres », pied de la barre d'état).
 * Lot C : `/unity-dialogues` redirige vers l'Accueil ; cocher deux scènes, créer une collection
 * avec elles, la filtrer, la supprimer. Aucun appel LLM.
 */
import { test, expect } from '@playwright/test'
import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'

test.describe('Accueil des scènes (story 20.26 lot A)', () => {
  test.afterEach(async ({ request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-scene-home', testInfo)
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(`${id}-autre`)}`)
  })

  test('ouvrir une scène, revenir à l’Accueil : « REPRENDRE » la nomme, ↵ y ramène', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-scene-home', testInfo)
    const title = `Accueil e2e ${id}`
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.2.0',
      title,
      nodes: [
        {
          id: 'START',
          speaker: 'Forgeron',
          line: 'Bienvenue à la forge, voyageuse.',
          choices: [
            { choiceId: 'c-1', text: 'Montrez-moi la lame.', targetNode: 'node-lame' },
            { choiceId: 'c-2', text: '' },
          ],
        },
        { id: 'node-lame', title: 'La lame', speaker: 'Forgeron', line: 'Elle chante.', choices: [] },
      ],
    })

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=jouer`)
    await expect(page.getByTestId('play-view')).toBeVisible({ timeout: E2E_MS.graphLoad })

    await page.getByTestId('scene-header').getByRole('link', { name: 'TOUTES LES SCÈNES' }).click()
    const home = page.getByTestId('scene-home')
    await expect(home).toBeVisible()
    await expect(home.getByTestId('scene-home-summary')).toContainText(/SCÈNES? · \d[\d ]* RÉPLIQUES?/)

    const row = home.getByTestId('scene-home-item').filter({ hasText: title })
    await expect(row.getByTestId('scene-home-excerpt')).toHaveText('« Bienvenue à la forge, voyageuse. »')
    // Vue Couvertures par défaut (story 20.20 lot C) : comptes à côté des visages, le reste dessous.
    await expect(row.getByTestId('scene-home-counts')).toHaveText('2 RÉPLIQUES')
    await expect(row.getByTestId('scene-home-meta')).toContainText(/^1 SUITE À ÉCRIRE · 1 RÉPONSE VIDE · MODIFIÉE /)
    await expect(row.getByTestId('scene-home-cast').getByRole('img', { name: 'Forgeron, PNJ' })).toBeVisible()

    const resume = home.getByTestId('scene-home-resume')
    await expect(resume).toContainText(title)
    await expect(resume).toContainText('réponse 01, fin')
    await expect(resume).toContainText(/LAISSÉE À \d\d:\d\d/)

    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(new RegExp(`scene=${id}&vue=jouer`))
    await expect(page.getByTestId('play-view')).toBeVisible({ timeout: E2E_MS.graphLoad })
  })

  test('chercher un titre, aucun résultat, « Retirer les filtres »', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-scene-home', testInfo)
    const title = `Filtres e2e ${id}`
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.2.0',
      title,
      nodes: [{ id: 'START', speaker: 'Korga', line: 'La voûte sonne creux.', choices: [] }],
    })
    // Une seconde scène : la recherche doit en écarter au moins une.
    await seedDocumentWithRetry(request, API_BASE, `${id}-autre`, {
      schemaVersion: '1.2.0',
      title: `Autre e2e ${id}`,
      nodes: [{ id: 'START', speaker: 'Grish', line: 'Rien à voir.', choices: [] }],
    })

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/scene')
    const home = page.getByTestId('scene-home')
    const bar = home.getByRole('group', { name: 'Filtrer et trier' })
    const shown = page.getByTestId('scene-home-shown')
    await expect(bar).toBeVisible({ timeout: E2E_MS.graphLoad })
    await expect(shown).toHaveText('TOUTES LES SCÈNES AFFICHÉES')
    const summary = await home.getByTestId('scene-home-summary').textContent()

    const search = bar.getByPlaceholder('Titre, personnage, réplique…')
    await search.fill(title.toUpperCase())
    await expect(home.getByTestId('scene-home-item')).toHaveCount(1)
    await expect(home.getByTestId('scene-home-item')).toContainText(title)
    await expect(shown).toHaveText(/^1 SUR \d[\d ]* AFFICHÉES$/)
    await expect(home.getByTestId('scene-home-summary')).toHaveText(summary ?? '')

    // ↵ dans le champ ne reprend aucune scène.
    await search.press('Enter')
    await expect(page).not.toHaveURL(/[?&]scene=/)
    await expect(home).toBeVisible()

    await search.fill(`${id}-aucune-scene-ne-porte-ce-nom`)
    await expect(home.getByText('Aucune scène ne correspond.')).toBeVisible()
    await expect(shown).toHaveText(/^0 SUR \d[\d ]* AFFICHÉES$/)

    await home.getByRole('button', { name: 'Retirer les filtres' }).click()
    await expect(search).toHaveValue('')
    await expect(shown).toHaveText('TOUTES LES SCÈNES AFFICHÉES')
    await expect(home.getByTestId('scene-home-item').filter({ hasText: title })).toHaveCount(1)
  })
})

test.describe('Accueil des scènes — fonctions de la liste (story 20.26 lot C)', () => {
  test.afterEach(async ({ request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-scene-home-c', testInfo)
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(`${id}-a`)}`)
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(`${id}-b`)}`)
    const res = await request.get(`${API_BASE}/api/v1/collections`)
    if (res.ok()) {
      const collections = (await res.json()) as Array<{ id: string; name: string }>
      for (const collection of collections.filter((c) => c.name === `Collection ${id}`)) {
        await request.delete(`${API_BASE}/api/v1/collections/${encodeURIComponent(collection.id)}`)
      }
    }
  })

  test('`/unity-dialogues` mène à l’Accueil, sans entrée d’historique', async ({ page }) => {
    await page.goto('/usage')
    await page.goto('/unity-dialogues')
    // L'Accueil corrige ensuite l'adresse sans vue (`?vue=graphe`), lui aussi sans entrée d'historique.
    await expect(page).toHaveURL(/\/scene(\?vue=graphe)?$/)
    await expect(page.getByTestId('scene-home')).toBeVisible({ timeout: E2E_MS.graphLoad })
    await page.goBack()
    await expect(page).toHaveURL(/\/usage$/)
  })

  test('cocher deux scènes, créer une collection avec elles, la filtrer, la supprimer', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-scene-home-c', testInfo)
    const collectionName = `Collection ${id}`
    for (const suffix of ['a', 'b']) {
      await seedDocumentWithRetry(request, API_BASE, `${id}-${suffix}`, {
        schemaVersion: '1.2.0',
        title: `Lot C ${suffix.toUpperCase()} ${id}`,
        nodes: [{ id: 'START', speaker: 'Korga', line: `Réplique ${suffix}.`, choices: [] }],
      })
    }

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/scene')
    const home = page.getByTestId('scene-home')
    const search = home.getByTestId('scene-home-search')
    await expect(search).toBeVisible({ timeout: E2E_MS.graphLoad })
    await search.fill(id)
    await expect(home.getByTestId('scene-home-item')).toHaveCount(2)

    await expect(home.getByTestId('scene-home-selection')).toHaveCount(0)
    await home.getByRole('checkbox', { name: `Sélectionner « Lot C A ${id} »` }).check()
    await home.getByRole('checkbox', { name: `Sélectionner « Lot C B ${id} »` }).check()
    const selection = home.getByRole('group', { name: 'Scènes sélectionnées' })
    await expect(selection.getByTestId('scene-home-selection-count')).toHaveText('2 SÉLECTIONNÉES')

    const collection = home.getByRole('combobox', { name: 'Collection', exact: true })
    await collection.selectOption({ label: 'Nouvelle collection…' })
    const form = page.getByRole('dialog', { name: 'Nouvelle collection' })
    await form.getByTestId('collection-form-name').fill(collectionName)
    await form.getByTestId('collection-form-submit').click()
    await expect(form).toBeHidden()

    await search.fill('')
    await collection.selectOption({ label: collectionName })
    await expect(home.getByTestId('scene-home-collection-skin')).toContainText(collectionName)
    await expect(home.getByTestId('scene-home-item')).toHaveCount(2)
    await expect(home.getByTestId('scene-home-item').filter({ hasText: `Lot C A ${id}` })).toHaveCount(1)

    await collection.selectOption({ label: `Supprimer « ${collectionName} »…` })
    await page.getByRole('alertdialog', { name: 'Supprimer la collection' }).getByTestId('confirm-dialog-confirm').click()
    await expect(home.getByTestId('scene-home-collection-skin')).toContainText('toutes')
    await expect(collection.locator('option', { hasText: collectionName })).toHaveCount(0)
    const res = await request.get(`${API_BASE}/api/v1/collections`)
    const names = ((await res.json()) as Array<{ name: string }>).map((c) => c.name)
    expect(names).not.toContain(collectionName)
  })
})
