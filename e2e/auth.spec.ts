import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'

import { test, expect, type APIRequestContext, type Page } from '@playwright/test'

import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'
import { toastText } from './helpers/toast'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const documentUrl = (id: string) => `${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`

const SAMPLE_ID = 'exemple-passeur-du-gue-7c1f4e2a'

/** Un pixel suffit : le serveur en tire un portrait de 192 px. */
const PORTRAIT_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

type Headers = Record<string, string>

async function adminHeaders(request: APIRequestContext): Promise<Headers> {
  const login = await request.post(`${API_BASE}/api/v1/auth/login`, { data: { username: 'admin', password: 'admin123' } })
  return { Authorization: `Bearer ${(await login.json()).access_token}` }
}

/** Scène à deux répliques, fermée aux invités comme toute nouvelle scène ; `npcId` : fiche liée de son PNJ. */
async function createScene(request: APIRequestContext, headers: Headers, id: string, title: string, npcId?: string) {
  const document = {
    schemaVersion: '1.2.0',
    title,
    ...(npcId && { scene: { npcs: [{ name: 'Grish', entryId: npcId }] } }),
    nodes: [
      { id: 'START', title: 'Ouverture', speaker: 'Grish', line: `${title}, première réplique.`, nextNode: 'SUITE' },
      { id: 'SUITE', title: 'Suite', speaker: 'Grish', line: 'Approchez.', nextNode: 'END' },
    ],
  }
  expect((await request.put(documentUrl(id), { data: { document, revision: 1 }, headers })).ok()).toBe(true)
}

async function openToGuests(request: APIRequestContext, headers: Headers, id: string) {
  const url = `${API_BASE}/api/v1/dialogues/${encodeURIComponent(id)}/guest-visibility`
  expect((await request.put(url, { data: { visible: true }, headers })).ok()).toBe(true)
}

const WRITER = { username: 'e2e-auteur-exemple', password: 'e2e-exemple-123', email: 'e2e-auteur-exemple@example.com' }

/** Compte auteur sans scène ni réglage. Un compte ne se supprime pas : le même sert à chaque passage, désactivé entre deux. */
async function openWriterAccount(request: APIRequestContext, headers: Headers): Promise<{ id: string }> {
  const url = `${API_BASE}/api/v1/users`
  const created = await request.post(url, { headers, data: WRITER })
  if (created.ok()) return await created.json()
  expect(created.status()).toBe(409)
  const accounts = (await (await request.get(url, { headers })).json()) as { id: string; username: string }[]
  const account = accounts.find((user) => user.username === WRITER.username)!
  expect((await request.patch(`${url}/${account.id}`, { headers, data: { is_active: true } })).ok()).toBe(true)
  return account
}

/** Appels de la page que le serveur refuse faute de droit : un écran d'invité n'en envoie aucun. */
function refusedCalls(page: Page): string[] {
  const refused: string[] = []
  page.on('response', (response) => {
    if (response.status() === 403) refused.push(`${response.request().method()} ${new URL(response.url()).pathname}`)
  })
  return refused
}

async function signIn(page: Page, username = 'admin', password = 'admin123') {
  await page.getByLabel(/nom d'utilisateur/i).fill(username)
  await page.getByLabel(/mot de passe/i).fill(password)
  await page.getByRole('button', { name: /se connecter/i }).click()
}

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

    await signIn(page)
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
    await signIn(page)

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

  test('invité : il lit la scène qu’on lui a ouverte, et rien ne dit qu’une autre existe', async ({ page, request }) => {
    test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)
    const headers = await adminHeaders(request)
    const stamp = Date.now().toString(36)
    const [open, closed] = [`e2e-invite-ouverte-${stamp}`, `e2e-invite-fermee-${stamp}`]
    const [openTitle, closedTitle] = [`Forge ouverte ${stamp}`, `Forge close ${stamp}`]
    await createScene(request, headers, open, openTitle)
    await createScene(request, headers, closed, closedTitle)
    await openToGuests(request, headers, open)
    const refused = refusedCalls(page)
    try {
      await page.goto('/')
      const home = page.getByTestId('scene-home')
      await expect(home.getByTestId('scene-home-item').filter({ hasText: openTitle })).toBeVisible({ timeout: E2E_MS.sceneList })
      await expect(home.getByTestId('scene-home-item').filter({ hasText: closedTitle })).toHaveCount(0)

      await home.getByTestId('scene-home-item').filter({ hasText: openTitle }).click()
      await expect(page.getByTestId('scene-read-only-note')).toBeVisible({ timeout: E2E_MS.graphLoad })
      const line = `${openTitle}, première réplique.`
      for (const vue of ['script', 'graphe', 'jouer']) {
        await page.goto(`/scene?scene=${open}&vue=${vue}`)
        await expect(page.getByText(line).filter({ visible: true }).first()).toBeVisible({ timeout: E2E_MS.graphLoad })
      }
      await page.keyboard.press('Control+k')
      await page.getByRole('combobox', { name: 'Chercher ou aller à' }).fill('Forge')
      await expect(page.getByRole('option', { name: new RegExp(openTitle) }).first()).toBeVisible({ timeout: E2E_MS.ui })
      await expect(page.getByRole('option', { name: new RegExp(closedTitle) })).toHaveCount(0)

      const missing: string[] = []
      for (const id of [closed, `e2e-jamais-ecrite-${stamp}`]) {
        await page.goto(`/scene?scene=${id}`)
        const alert = page.getByRole('alert').filter({ hasText: 'introuvable' })
        await expect(alert).toBeVisible({ timeout: E2E_MS.graphLoad })
        missing.push(await alert.innerText())
      }
      expect(missing[0]).toBe(missing[1])
      await expect(page.getByText(closedTitle)).toHaveCount(0)
      expect(refused).toEqual([])

      const token = await page.evaluate(() => localStorage.getItem('access_token'))
      const asGuest = { headers: { Authorization: `Bearer ${token}` } }
      expect((await request.get(documentUrl(open), asGuest)).status()).toBe(200)
      expect((await request.get(documentUrl(closed), asGuest)).status()).toBe(404)
      const listing = await (await request.get(`${API_BASE}/api/v1/unity-dialogues`, asGuest)).text()
      expect(listing).toContain(openTitle)
      expect(listing).not.toContain(closed)
    } finally {
      for (const id of [open, closed]) await request.delete(documentUrl(id), { headers })
    }
  })

  test('invité sur un écran réservé aux comptes : une phrase, et la connexion y ramène', async ({ page }) => {
    const refused = refusedCalls(page)
    for (const path of ['/fiches', '/reglages', '/profils', '/aide', '/admin', '/usage']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { name: 'Cet écran demande un compte.' })).toBeVisible({ timeout: E2E_MS.ui })
    }
    expect(refused).toEqual([])

    await page.getByRole('link', { name: 'Connexion' }).click()
    await signIn(page)
    await expect(page).toHaveURL(/\/usage$/, { timeout: E2E_MS.authRedirect })
    await expect(page.getByTestId('account-required')).toHaveCount(0)
  })

  test('scène lue en invité, puis connexion : retour à la scène, qui s’écrit sans recharger', async ({ page, request }) => {
    test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)
    const headers = await adminHeaders(request)
    const id = `e2e-invite-puis-compte-${Date.now().toString(36)}`
    const title = `Lue puis écrite ${id.slice(-6)}`
    await createScene(request, headers, id, title)
    await openToGuests(request, headers, id)
    try {
      await page.goto(`/scene?scene=${id}&vue=script`)
      const note = page.getByTestId('scene-read-only-note')
      await expect(note).toBeVisible({ timeout: E2E_MS.graphLoad })

      // Navigation interne jusqu'au bout : un rechargement masquerait le défaut.
      await page.evaluate(() => Object.assign(window, { samePage: true }))
      await note.getByRole('link').click()
      await signIn(page)
      await expect(page).toHaveURL(new RegExp(`/scene\\?scene=${id}&vue=script$`), { timeout: E2E_MS.authRedirect })
      const sheet = page.getByTestId('scene-sheet')
      await expect(sheet).toContainText(title, { timeout: E2E_MS.graphLoad })
      await expect(note).toHaveCount(0)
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

  test('Accueil lu en invité, puis avec un compte, puis en invité : images et filtres suivent le lecteur', async ({ page, request }) => {
    test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)
    const headers = await adminHeaders(request)
    const stamp = Date.now().toString(36)
    const [open, closed] = [`e2e-portrait-ouverte-${stamp}`, `e2e-portrait-fermee-${stamp}`]
    const npcIds = [randomBytes(16).toString('hex'), randomBytes(16).toString('hex')]
    const imageUrl = (entryId: string) => `${API_BASE}/api/v1/gdd-images/${entryId}`
    const portraitOf = (id: string) =>
      page.getByTestId('scene-home-row').filter({ hasText: `Portrait ${id}` }).getByTestId('scene-cover-portrait')
    try {
      for (const [i, id] of [open, closed].entries()) {
        await createScene(request, headers, id, `Portrait ${id}`, npcIds[i])
        const file = { name: 'portrait.png', mimeType: 'image/png', buffer: PORTRAIT_PNG }
        expect((await request.put(imageUrl(npcIds[i]!), { headers, multipart: { file } })).ok()).toBe(true)
      }
      await openToGuests(request, headers, open)
      const refused = refusedCalls(page)
      await page.goto('/')
      await expect(portraitOf(open)).toHaveJSProperty('naturalWidth', 192, { timeout: E2E_MS.sceneList })

      // Navigation interne jusqu'au bout : un rechargement masquerait le défaut.
      await page.evaluate(() => Object.assign(window, { samePage: true }))
      await page.getByTestId('header-login-button').click()
      await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible()
      await expect(page.getByRole('navigation', { name: 'Autour des scènes' })).toHaveCount(0)
      await signIn(page)
      await expect(portraitOf(closed)).toHaveJSProperty('naturalWidth', 192, { timeout: E2E_MS.sceneList })

      await page.getByTestId('scene-home-chip-pending').click()
      await page.getByRole('button', { name: /menu utilisateur admin/i }).click()
      await page.getByRole('menuitem', { name: 'Déconnexion' }).click()
      await expect(page.getByTestId('header-login-button')).toBeVisible({ timeout: E2E_MS.sceneList })
      await expect(portraitOf(open)).toHaveJSProperty('naturalWidth', 192, { timeout: E2E_MS.sceneList })
      await expect(portraitOf(closed)).toHaveCount(0)
      expect(await page.evaluate(() => 'samePage' in window)).toBe(true)
      expect(refused).toEqual([])
    } finally {
      for (const entryId of npcIds) await request.delete(imageUrl(entryId), { headers })
      for (const id of [open, closed]) await request.delete(documentUrl(id), { headers })
    }
  })

  test('déconnexion sur une scène fermée : son texte quitte l’écran, la connexion la rend', async ({ page, request }) => {
    test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)
    const headers = await adminHeaders(request)
    const id = `e2e-deconnexion-${Date.now().toString(36)}`
    const title = `Fermée ${id.slice(-6)}`
    await createScene(request, headers, id, title)
    const line = page.getByText(`${title}, première réplique.`).filter({ visible: true })
    try {
      await page.goto('/login')
      await signIn(page)
      await expect(page).not.toHaveURL(/\/login/, { timeout: E2E_MS.authRedirect })
      await page.goto(`/scene?scene=${id}&vue=script`)
      await expect(line.first()).toBeVisible({ timeout: E2E_MS.graphLoad })

      const refused = refusedCalls(page)
      await page.getByRole('button', { name: /menu utilisateur admin/i }).click()
      await page.getByRole('menuitem', { name: 'Déconnexion' }).click()
      await expect(page.getByRole('alert').filter({ hasText: 'demande un compte' })).toBeVisible({ timeout: E2E_MS.graphLoad })
      await expect(page.getByText(title).filter({ visible: true })).toHaveCount(0)
      expect(refused).toEqual([])

      await page.getByRole('link', { name: 'Connexion' }).first().click()
      await signIn(page)
      await expect(line.first()).toBeVisible({ timeout: E2E_MS.graphLoad })
    } finally {
      await request.delete(documentUrl(id), { headers })
    }
  })

  test('session expirée en pleine saisie : le bandeau mène à la connexion, et la saisie s’enregistre au retour', async ({ page, request }) => {
    test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)
    const headers = await adminHeaders(request)
    const id = `e2e-session-expiree-${Date.now().toString(36)}`
    await createScene(request, headers, id, `Expirée ${id.slice(-6)}`)
    const savedTitle = async () => (await (await request.get(documentUrl(id), { headers })).json()).document.title
    try {
      await page.goto('/login')
      await signIn(page)
      await expect(page).not.toHaveURL(/\/login/, { timeout: E2E_MS.authRedirect })
      await page.goto(`/scene?scene=${id}&vue=script`)
      const sheet = page.getByTestId('scene-sheet')
      await sheet.getByRole('button', { name: /déplier la fiche/ }).click({ timeout: E2E_MS.graphLoad })

      // Jeton refusé et cookie de renouvellement perdu : la session d'un compte absent sept jours.
      await page.context().clearCookies()
      await page.evaluate(() => localStorage.setItem('access_token', `h.${btoa(JSON.stringify({ role: 'admin' }))}.s`))
      await page.getByRole('textbox', { name: 'Titre de la scène' }).fill('Écrite session expirée')
      const banner = page.getByTestId('session-expired-banner')
      await expect(banner).toBeVisible({ timeout: E2E_MS.graphLoad })
      expect(await savedTitle()).not.toBe('Écrite session expirée')

      await banner.getByRole('link', { name: 'Se reconnecter' }).click()
      await signIn(page)
      await expect(page).toHaveURL(new RegExp(`/scene\\?scene=${id}&vue=script$`), { timeout: E2E_MS.authRedirect })
      await expect(banner).toHaveCount(0)
      await expect.poll(savedTitle, { timeout: E2E_MS.graphLoad }).toBe('Écrite session expirée')
    } finally {
      await request.delete(documentUrl(id), { headers })
    }
  })

  test('compte neuf : il ouvre l’exemple, le joue, le copie, modifie et exporte la copie ; l’exemple ne bouge pas', async ({ page, request }) => {
    test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)
    const headers = await adminHeaders(request)
    const account = await openWriterAccount(request, headers)
    const sampleText = async () => await (await request.get(documentUrl(SAMPLE_ID), { headers })).text()
    const before = await sampleText()
    const refused = refusedCalls(page)
    let copyId = ''
    try {
      await page.goto('/login')
      await signIn(page, WRITER.username, WRITER.password)
      const sample = page.getByTestId('scene-home-sample')
      // Grand encart sur un Accueil vide, carte sous les scènes de l'équipe, qu'un compte neuf voit aussi.
      await expect(sample.getByRole('button', { name: 'Copier la scène' })).toBeVisible({ timeout: E2E_MS.sceneList })
      await sample.getByTestId('scene-home-sample-open').click()
      await expect(page.getByTestId('scene-read-only-note')).toContainText("SCÈNE D'EXEMPLE", { timeout: E2E_MS.graphLoad })

      await page.keyboard.press('Alt+3')
      await page.getByTestId('play-choice').nth(1).getByRole('button').click({ timeout: E2E_MS.graphLoad })
      await page.getByTestId('play-choice').nth(1).getByRole('button').click()
      await expect(page.getByTestId('play-end')).toBeVisible()

      await page.keyboard.press('Alt+2')
      await page.getByTestId('scene-read-only-copy').click()
      await expect(toastText(page, 'Scène copiée : « Le passeur du gué (copie) ».')).toBeVisible({ timeout: E2E_MS.graphLoad })
      await expect(page).not.toHaveURL(new RegExp(SAMPLE_ID))
      copyId = new URL(page.url()).searchParams.get('scene') as string
      await expect(page).toHaveURL(/vue=graphe/)
      await expect(page.getByTestId('scene-read-only-note')).toHaveCount(0)
      // La copie s'ouvre sur sa première réplique : CTRL+0 montre les onze.
      await expect(page.locator('.react-flow__node').first()).toBeVisible({ timeout: E2E_MS.graphLoad })
      await page.keyboard.press('Control+0')
      await expect(page.locator('.react-flow__node')).toHaveCount(11, { timeout: E2E_MS.graphLoad })

      await page.getByTestId('scene-sheet').getByRole('button', { name: /déplier la fiche/ }).click()
      await page.getByRole('textbox', { name: 'Titre de la scène' }).fill('Le gué, à ma façon')
      const copyTitle = async () => (await (await request.get(documentUrl(copyId), { headers })).json()).document.title
      await expect.poll(copyTitle, { timeout: E2E_MS.graphLoad }).toBe('Le gué, à ma façon')

      await page.getByTestId('btn-actions-dropdown').click()
      await page.getByTestId('btn-export-unity').click()
      const banner = page.getByTestId('export-download-banner')
      await expect(banner).toBeVisible({ timeout: E2E_MS.graphField })
      const download = page.waitForEvent('download', { timeout: E2E_MS.graphField })
      await banner.getByTestId('export-download-button').click()
      const exported = JSON.parse(await readFile(await (await download).path(), 'utf-8')) as { nodes: unknown[] }
      expect(exported.nodes).toHaveLength(11)

      await page.goto('/')
      await expect(page.getByTestId('scene-home-item').filter({ hasText: 'Le gué, à ma façon' })).toHaveCount(1, { timeout: E2E_MS.sceneList })
      await expect(page.getByTestId('scene-home-sample')).toContainText('Le passeur du gué')
      expect(await sampleText()).toBe(before)
      expect(refused).toEqual([])
    } finally {
      if (copyId) await request.delete(documentUrl(copyId), { headers })
      await request.patch(`${API_BASE}/api/v1/users/${account.id}`, { headers, data: { is_active: false } })
    }
  })

  test('invité : il ouvre et joue l’exemple, sans pouvoir le copier ni l’écrire', async ({ page, request }) => {
    test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)
    const refused = refusedCalls(page)
    await page.goto('/')
    const sample = page.getByTestId('scene-home-sample')
    await expect(sample).toBeVisible({ timeout: E2E_MS.sceneList })
    await expect(sample.getByRole('button', { name: /Copier la scène|Masquer/ })).toHaveCount(0)
    await sample.getByTestId('scene-home-sample-open').click()
    const note = page.getByTestId('scene-read-only-note')
    await expect(note).toContainText("LECTURE SEULE · SCÈNE D'EXEMPLE", { timeout: E2E_MS.graphLoad })
    await expect(note.getByRole('link', { name: 'Se connecter pour écrire' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Copier la scène' })).toHaveCount(0)
    await page.keyboard.press('Alt+3')
    await page.getByTestId('play-choice').nth(1).getByRole('button').click({ timeout: E2E_MS.graphLoad })
    await page.getByTestId('play-choice').nth(1).getByRole('button').click()
    await expect(page.getByTestId('play-end')).toBeVisible()
    expect(refused).toEqual([])

    const token = await page.evaluate(() => localStorage.getItem('access_token'))
    const headers = { Authorization: `Bearer ${token}` }
    expect((await request.post(`${documentUrl(SAMPLE_ID)}/copy`, { headers })).status()).toBe(403)
    const body = { document: { schemaVersion: '1.2.0', nodes: [] }, revision: 1 }
    expect((await request.put(documentUrl(SAMPLE_ID), { headers, data: body })).status()).toBe(403)
  })
})
