import { test, expect } from '@playwright/test'

import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const documentUrl = (id: string) => `${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`

test.describe('Authentification', { tag: '@smoke' }, () => {
  test('cold /login : bouton Se connecter actif (pas coincé sur Connexion...)', async ({ page }) => {
    await page.goto('/login')

    await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible()
    // Régression prod : isLoading restait true si initialize() n'était pas appelé hors ProtectedRoute
    await expect(page.getByRole('button', { name: /se connecter/i })).toBeEnabled({
      timeout: E2E_MS.ui,
    })
    await expect(page.getByRole('button', { name: /connexion\.\.\./i })).toHaveCount(0)
    await expect(page.getByTestId('continue-as-guest')).toBeEnabled()
  })

  test('doit afficher le formulaire de connexion', async ({ page }) => {
    await page.goto('/login')

    await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible()
    await expect(page.getByLabel(/nom d'utilisateur/i)).toBeVisible()
    await expect(page.getByLabel(/mot de passe/i)).toBeVisible()
    await expect(page.getByRole('button', { name: /se connecter/i })).toBeVisible()
  })

  test('doit se connecter avec les bonnes credentials', async ({ page }) => {
    await page.goto('/login')
    await expect(page.getByRole('button', { name: /se connecter/i })).toBeEnabled({
      timeout: E2E_MS.ui,
    })

    await page.getByLabel(/nom d'utilisateur/i).fill('admin')
    await page.getByLabel(/mot de passe/i).fill('admin123')
    await page.getByRole('button', { name: /se connecter/i }).click()
    await expect(page).toHaveURL(/\/scene(\?|$)/, { timeout: E2E_MS.authRedirect })

    const userMenuButton = page.getByRole('button', { name: /menu utilisateur admin/i })
    await expect(userMenuButton).toBeVisible()
    await userMenuButton.click()
    await expect(page.getByText(/connecté en tant que/i)).toBeVisible()
    await expect(page.getByText(/^admin$/i)).toBeVisible()
  })

  test('doit afficher une erreur avec de mauvaises credentials', async ({ page }) => {
    await page.goto('/login')
    await expect(page.getByRole('button', { name: /se connecter/i })).toBeEnabled({
      timeout: E2E_MS.ui,
    })
    await page.getByLabel(/nom d'utilisateur/i).fill('wrong')
    await page.getByLabel(/mot de passe/i).fill('wrong')
    await page.getByRole('button', { name: /se connecter/i }).click()

    await expect(
      page.getByText(/nom d'utilisateur ou mot de passe incorrect|401|incorrect/i)
    ).toBeVisible({ timeout: E2E_MS.ui })
  })
})

test.describe('Authentification, jetons exigés comme en production', () => {
  test.skip(process.env.E2E_STRICT_AUTH !== '1', 'Serveur sans contrôle de jeton : jouer `npm run test:e2e:auth`.')

  test('sans compte : l’Accueil s’ouvre en invité, l’API refuse d’écrire', async ({ page, request }) => {
    await page.goto('/')
    const home = page.getByTestId('scene-home')
    await expect(home).toBeVisible({ timeout: E2E_MS.graphLoad })
    await expect(page.getByTestId('header-login-button')).toBeVisible()
    await expect(home.getByRole('button', { name: 'Nouvelle scène' })).toHaveCount(0)

    const body = { document: { schemaVersion: '1.2.0', nodes: [] }, revision: 1 }
    expect((await request.put(documentUrl('e2e-sans-jeton'), { data: body })).status()).toBe(401)
    const guest = await page.evaluate(() => localStorage.getItem('access_token'))
    const asGuest = await request.put(documentUrl('e2e-invite'), {
      data: body,
      headers: { Authorization: `Bearer ${guest}` },
    })
    expect(asGuest.status()).toBe(403)
  })

  test('avec un compte : une scène créée et écrite est toujours là après rechargement', async ({ page, request }) => {
    await page.goto('/login')
    await expect(page.getByRole('button', { name: /se connecter/i })).toBeEnabled({ timeout: E2E_MS.ui })
    await page.getByLabel(/nom d'utilisateur/i).fill('admin')
    await page.getByLabel(/mot de passe/i).fill('admin123')
    await page.getByRole('button', { name: /se connecter/i }).click()

    await page.getByTestId('scene-home').getByRole('button', { name: 'Nouvelle scène' }).click()
    await expect(page).toHaveURL(/\/scene\?scene=scene_[0-9a-f]{8}/, { timeout: E2E_MS.ui })
    const id = new URL(page.url()).searchParams.get('scene') as string
    const authorized = async () => ({
      Authorization: `Bearer ${await page.evaluate(() => localStorage.getItem('access_token'))}`,
    })
    try {
      await page.getByRole('textbox', { name: 'Titre de la scène' }).fill('Sous vrai jeton')
      const storedTitle = async () => {
        const stored = await request.get(documentUrl(id), { headers: await authorized() })
        return stored.ok() ? (await stored.json()).document.title : null
      }
      await expect.poll(storedTitle, { timeout: E2E_MS.graphLoad }).toBe('Sous vrai jeton')
      expect((await request.get(documentUrl(id))).status()).toBe(401)

      await page.reload()
      await expect(page.getByText('Sous vrai jeton').first()).toBeVisible({ timeout: E2E_MS.graphLoad })
    } finally {
      await request.delete(documentUrl(id), { headers: await authorized() })
    }
  })

  test('scène ouverte en invité, puis connexion : elle se relit et s’écrit sans recharger', async ({ page, request }) => {
    test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)
    const login = await request.post(`${API_BASE}/api/v1/auth/login`, { data: { username: 'admin', password: 'admin123' } })
    const headers = { Authorization: `Bearer ${(await login.json()).access_token}` }
    const id = `e2e-invite-puis-compte-${Date.now().toString(36)}`
    const title = `Lue puis écrite ${id.slice(-6)}`
    const document = {
      schemaVersion: '1.2.0',
      title,
      nodes: [{ id: 'START', title: 'Ouverture', speaker: 'Grish', line: 'Approchez.', nextNode: 'END' }],
    }
    expect((await request.put(documentUrl(id), { data: { document, revision: 1 }, headers })).ok()).toBe(true)
    try {
      await page.goto(`/scene?scene=${id}&vue=script`)
      const sheet = page.getByTestId('scene-sheet')
      await expect(sheet.getByText('Lecture seule')).toBeVisible({ timeout: E2E_MS.graphLoad })

      // Navigation interne jusqu'au bout : un rechargement masquerait le défaut.
      await page.evaluate(() => Object.assign(window, { samePage: true }))
      await page.getByTestId('header-login-button').click()
      await page.getByLabel(/nom d'utilisateur/i).fill('admin')
      await page.getByLabel(/mot de passe/i).fill('admin123')
      await page.getByRole('button', { name: /se connecter/i }).click()
      await page.getByTestId('scene-home-item').filter({ hasText: title }).click()
      await expect(sheet).toContainText(title, { timeout: E2E_MS.graphLoad })
      await expect(sheet.getByText('Lecture seule')).toHaveCount(0)
      expect(await page.evaluate(() => 'samePage' in window)).toBe(true)

      await sheet.getByRole('button', { name: /déplier la fiche/ }).click()
      await page.getByRole('textbox', { name: 'Titre de la scène' }).fill('Écrite après connexion')
      await expect
        .poll(async () => (await (await request.get(documentUrl(id), { headers })).json()).document.title, {
          timeout: E2E_MS.graphLoad,
        })
        .toBe('Écrite après connexion')
    } finally {
      await request.delete(documentUrl(id), { headers })
    }
  })
})
