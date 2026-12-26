/**
 * Store d'apparence (story 20.16) : local d'abord, compte en série, hydratation, système suivi.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { APPEARANCE_STORAGE_KEY, DEFAULT_APPEARANCE } from '../utils/appearance'

const putUserSettingsNamespace = vi.hoisted(() => vi.fn())
const getAllUserSettings = vi.hoisted(() => vi.fn())
vi.mock('../api/userSettings', () => ({ putUserSettingsNamespace, getAllUserSettings }))

type Listener = (event: { matches: boolean }) => void
const media = new Map<string, { matches: boolean; listeners: Set<Listener> }>()

function installMatchMedia(initial: Record<string, boolean>) {
  media.clear()
  window.matchMedia = ((query: string) => {
    let entry = media.get(query)
    if (!entry) {
      entry = { matches: initial[query] ?? false, listeners: new Set() }
      media.set(query, entry)
    }
    const current = entry
    return {
      get matches() {
        return current.matches
      },
      media: query,
      addEventListener: (_: string, listener: Listener) => current.listeners.add(listener),
      removeEventListener: (_: string, listener: Listener) => current.listeners.delete(listener),
    } as unknown as MediaQueryList
  }) as typeof window.matchMedia
}

function setSystem(query: string, matches: boolean) {
  const entry = media.get(query)
  if (!entry) throw new Error(`requête non suivie : ${query}`)
  entry.matches = matches
  entry.listeners.forEach((listener) => listener({ matches }))
}

async function loadStore() {
  vi.resetModules()
  const store = await import('./appearanceStore')
  const auth = await import('./authStore')
  const sync = await import('../utils/userSettingsSync')
  return { ...store, auth, sync }
}

const writer = { id: 'u1', username: 'auteur', role: 'writer' } as never
const root = document.documentElement

beforeEach(() => {
  localStorage.clear()
  putUserSettingsNamespace.mockReset()
  installMatchMedia({})
})

afterEach(() => {
  for (const name of ['data-theme', 'data-contrast', 'data-motion', 'data-density', 'data-ambiance']) root.removeAttribute(name)
  root.removeAttribute('style')
})

describe('appearanceStore', () => {
  it('avant le rendu : la copie locale sur <html>, valeur invalide ramenée au défaut champ par champ', async () => {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ theme: 'papier', fontSize: 99 }))
    const { applyInitialAppearance, useAppearanceStore } = await loadStore()
    applyInitialAppearance()
    expect(root.getAttribute('data-theme')).toBe('papier')
    expect(root.style.getPropertyValue('--dg-reading-size')).toBe('19px')
    expect(useAppearanceStore.getState().appearance).toEqual({ ...DEFAULT_APPEARANCE, theme: 'papier' })
  })

  it('choisir Papier : appliqué, gardé en local, envoyé au compte (interface.appearance)', async () => {
    putUserSettingsNamespace.mockResolvedValue({})
    const { useAppearanceStore, auth } = await loadStore()
    auth.useAuthStore.setState({ user: writer, isAuthenticated: true })

    useAppearanceStore.getState().update({ theme: 'papier' })

    expect(root.getAttribute('data-theme')).toBe('papier')
    expect(JSON.parse(localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? '{}').theme).toBe('papier')
    await vi.waitFor(() => expect(useAppearanceStore.getState().saveState.status).toBe('saved'))
    expect(putUserSettingsNamespace).toHaveBeenCalledWith('interface', {
      appearance: { ...DEFAULT_APPEARANCE, theme: 'papier' },
    })
  })

  it('Ambiance Aucune (story 20.20) : posée sur <html>, gardée en local, envoyée au compte, relue au rechargement', async () => {
    putUserSettingsNamespace.mockResolvedValue({})
    const first = await loadStore()
    first.auth.useAuthStore.setState({ user: writer, isAuthenticated: true })

    first.useAppearanceStore.getState().update({ ambiance: 'aucune' })

    expect(root.getAttribute('data-ambiance')).toBe('aucune')
    await vi.waitFor(() => expect(first.useAppearanceStore.getState().saveState.status).toBe('saved'))
    expect(putUserSettingsNamespace).toHaveBeenCalledWith('interface', {
      appearance: { ...DEFAULT_APPEARANCE, ambiance: 'aucune' },
    })

    const reloaded = await loadStore()
    expect(reloaded.useAppearanceStore.getState().appearance.ambiance).toBe('aucune')
  })

  it('Contraste Élevé (story 14.3) : posé sur <html>, gardé en local, envoyé au compte, relu au rechargement', async () => {
    putUserSettingsNamespace.mockResolvedValue({})
    const first = await loadStore()
    first.auth.useAuthStore.setState({ user: writer, isAuthenticated: true })

    first.useAppearanceStore.getState().update({ contrast: 'eleve' })

    expect(root.getAttribute('data-contrast')).toBe('eleve')
    await vi.waitFor(() => expect(first.useAppearanceStore.getState().saveState.status).toBe('saved'))
    expect(putUserSettingsNamespace).toHaveBeenCalledWith('interface', {
      appearance: { ...DEFAULT_APPEARANCE, contrast: 'eleve' },
    })

    root.removeAttribute('data-contrast')
    const reloaded = await loadStore()
    reloaded.applyInitialAppearance()
    expect(root.getAttribute('data-contrast')).toBe('eleve')
  })

  it('PUT en échec : réglage gardé, « NON ENREGISTRÉ »', async () => {
    putUserSettingsNamespace.mockRejectedValue(new Error('500'))
    const { useAppearanceStore, auth } = await loadStore()
    auth.useAuthStore.setState({ user: writer, isAuthenticated: true })

    useAppearanceStore.getState().update({ measure: 80 })

    await vi.waitFor(() => expect(useAppearanceStore.getState().saveState.status).toBe('error'))
    expect(useAppearanceStore.getState().appearance.measure).toBe(80)
    expect(JSON.parse(localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? '{}').measure).toBe(80)
  })

  it('envois en série : un seul en vol, le dernier réglage part en dernier', async () => {
    let release: () => void = () => {}
    putUserSettingsNamespace.mockImplementationOnce(() => new Promise<void>((resolve) => (release = resolve)))
    putUserSettingsNamespace.mockResolvedValue({})
    const { useAppearanceStore, auth } = await loadStore()
    auth.useAuthStore.setState({ user: writer, isAuthenticated: true })

    useAppearanceStore.getState().update({ fontSize: 20 })
    useAppearanceStore.getState().update({ fontSize: 21 })
    useAppearanceStore.getState().update({ fontSize: 22 })
    expect(putUserSettingsNamespace).toHaveBeenCalledTimes(1)
    release()

    await vi.waitFor(() => expect(useAppearanceStore.getState().saveState.status).toBe('saved'))
    expect(putUserSettingsNamespace).toHaveBeenCalledTimes(2)
    expect(putUserSettingsNamespace.mock.calls[1][1].appearance.fontSize).toBe(22)
  })

  it('invité : local seulement, rien envoyé', async () => {
    const { useAppearanceStore, auth } = await loadStore()
    auth.useAuthStore.setState({ user: { ...(writer as object), role: 'guest' } as never, isAuthenticated: true })
    useAppearanceStore.getState().update({ theme: 'papier' })
    useAppearanceStore.getState().update({ contrast: 'eleve' })
    expect(root.getAttribute('data-theme')).toBe('papier')
    expect(root.getAttribute('data-contrast')).toBe('eleve')
    expect(JSON.parse(localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? '{}').contrast).toBe('eleve')
    expect(putUserSettingsNamespace).not.toHaveBeenCalled()
  })

  it('A+ à 24 / A− à 16 : sans effet ni envoi', async () => {
    const { useAppearanceStore, auth } = await loadStore()
    auth.useAuthStore.setState({ user: writer, isAuthenticated: true })
    useAppearanceStore.getState().setLocal({ ...DEFAULT_APPEARANCE, fontSize: 24 })
    useAppearanceStore.getState().stepFontSize(1)
    expect(useAppearanceStore.getState().appearance.fontSize).toBe(24)
    useAppearanceStore.getState().setLocal({ ...DEFAULT_APPEARANCE, fontSize: 16 })
    useAppearanceStore.getState().stepFontSize(-1)
    expect(useAppearanceStore.getState().appearance.fontSize).toBe(16)
    expect(putUserSettingsNamespace).not.toHaveBeenCalled()
  })

  it('préférence du compte ≠ locale : le compte remplace ; compte sans préférence : la locale reste', async () => {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ ...DEFAULT_APPEARANCE, theme: 'papier' }))
    putUserSettingsNamespace.mockResolvedValue({})
    const { useAppearanceStore, sync } = await loadStore()
    const hydrate = async (settings: Record<string, Record<string, unknown>>) => {
      getAllUserSettings.mockResolvedValueOnce(settings)
      await sync.synchronizeUserSettings(writer)
    }

    // Compte sans préférence : la locale reste, et la synchronisation la lui envoie.
    await hydrate({ generation: {} })
    expect(useAppearanceStore.getState().appearance.theme).toBe('papier')
    expect(putUserSettingsNamespace).toHaveBeenCalledWith(
      'interface',
      expect.objectContaining({ appearance: expect.objectContaining({ theme: 'papier' }) }),
    )

    putUserSettingsNamespace.mockClear()
    await hydrate({ interface: { appearance: { ...DEFAULT_APPEARANCE, measure: 64 } } })
    expect(useAppearanceStore.getState().appearance).toEqual({ ...DEFAULT_APPEARANCE, measure: 64 })
    expect(root.getAttribute('data-theme')).toBe('nuit')
    expect(JSON.parse(localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? '{}').measure).toBe(64)
    expect(putUserSettingsNamespace).not.toHaveBeenCalled()
  })

  it('A+ pendant la lecture du compte : la nouvelle taille reste, à l’écran, en local et au compte', async () => {
    let answer: (settings: unknown) => void = () => {}
    getAllUserSettings.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
    putUserSettingsNamespace.mockResolvedValue({})
    const { useAppearanceStore, auth, sync } = await loadStore()
    auth.useAuthStore.setState({ user: writer, isAuthenticated: true })
    const reading = sync.synchronizeUserSettings(writer)
    await vi.waitFor(() => expect(getAllUserSettings).toHaveBeenCalled())

    useAppearanceStore.getState().update({ fontSize: 22 })
    await vi.waitFor(() => expect(useAppearanceStore.getState().saveState.status).toBe('saved'))
    answer({ interface: { appearance: { ...DEFAULT_APPEARANCE, fontSize: 18 } } })
    await reading

    expect(useAppearanceStore.getState().appearance.fontSize).toBe(22)
    expect(JSON.parse(localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? '{}').fontSize).toBe(22)
    expect(putUserSettingsNamespace.mock.lastCall?.[1].appearance.fontSize).toBe(22)
  })

  it('« Suivre le système » : bascule en direct quand le système passe au clair', async () => {
    installMatchMedia({ '(prefers-color-scheme: light)': false })
    const { useAppearanceStore } = await loadStore()
    useAppearanceStore.getState().update({ theme: 'systeme' })
    expect(root.getAttribute('data-theme')).toBe('nuit')

    setSystem('(prefers-color-scheme: light)', true)
    expect(root.getAttribute('data-theme')).toBe('papier')
    expect(useAppearanceStore.getState().systemDark).toBe(false)
  })

  it('contraste du système : « Suivre le système » bascule en direct, un choix explicite ne bouge pas', async () => {
    installMatchMedia({ '(prefers-contrast: more)': true })
    const { applyInitialAppearance, useAppearanceStore } = await loadStore()
    applyInitialAppearance()
    expect(root.getAttribute('data-contrast')).toBe('eleve')

    setSystem('(prefers-contrast: more)', false)
    expect(root.getAttribute('data-contrast')).toBe('normal')

    useAppearanceStore.getState().update({ contrast: 'normal' })
    setSystem('(prefers-contrast: more)', true)
    expect(root.getAttribute('data-contrast')).toBe('normal')
    useAppearanceStore.getState().update({ contrast: 'eleve' })
    setSystem('(prefers-contrast: more)', false)
    expect(root.getAttribute('data-contrast')).toBe('eleve')
  })

  it('changer le thème du système ne touche pas au contraste, et inversement', async () => {
    installMatchMedia({ '(prefers-contrast: more)': true, '(prefers-color-scheme: light)': false })
    const { useAppearanceStore } = await loadStore()
    useAppearanceStore.getState().update({ theme: 'systeme' })
    setSystem('(prefers-color-scheme: light)', true)
    expect(root.getAttribute('data-theme')).toBe('papier')
    expect(root.getAttribute('data-contrast')).toBe('eleve')
  })

  it('préférence de contraste inconnue du navigateur, ou stockage illisible : système, normal par défaut', async () => {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, '{pas du json')
    const { applyInitialAppearance } = await loadStore()
    applyInitialAppearance()
    expect(root.getAttribute('data-contrast')).toBe('normal')
  })

  it('contraste du compte ≠ local : celui du compte s’applique', async () => {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ ...DEFAULT_APPEARANCE, contrast: 'normal' }))
    const { useAppearanceStore, sync } = await loadStore()
    getAllUserSettings.mockResolvedValueOnce({ interface: { appearance: { ...DEFAULT_APPEARANCE, contrast: 'eleve' } } })
    await sync.synchronizeUserSettings(writer)
    expect(useAppearanceStore.getState().appearance.contrast).toBe('eleve')
    expect(root.getAttribute('data-contrast')).toBe('eleve')
  })

  it('mouvement réduit du système suivi pour l’affichage', async () => {
    installMatchMedia({ '(prefers-reduced-motion: reduce)': false })
    const { useAppearanceStore } = await loadStore()
    setSystem('(prefers-reduced-motion: reduce)', true)
    expect(useAppearanceStore.getState().systemReducedMotion).toBe(true)
  })
})
