/**
 * Store Zustand pour l'authentification avec persistance de session.
 *
 * Entrée guest-first : sans session JWT valide, `initialize` appelle `loginAsGuest`.
 * Pas de mock admin Vite ni de bypass DEV.
 */
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { UserResponse } from '../types/api'
import { AuthorError } from '../types/errors'
import * as authAPI from '../api/auth'
import { isSessionRefused } from '../api/client'
import { useSessionExpiredStore } from './sessionExpiredStore'
import { ACCESS_TOKEN_KEY } from '../utils/accessToken'
import { readJwtPayload } from '../utils/jwt'
import { safeStorage } from '../utils/safeStorage'
import { resetUserSettingsSync, synchronizeUserSettings } from '../utils/userSettingsSync'

export interface AuthState {
  user: UserResponse | null
  isAuthenticated: boolean
  isLoading: boolean
  /** Raison d’échec boot guest (affichée sur /login). */
  bootError: string | null
  login: (username: string, password: string) => Promise<void>
  loginAsGuest: () => Promise<void>
  logout: () => Promise<void>
  fetchCurrentUser: () => Promise<void>
  initialize: () => Promise<void>
  clearBootError: () => void
}

const STORAGE_KEY = 'auth-storage'

const GUEST_SESSION_UNAVAILABLE = 'Session invité indisponible. Se connecter avec un compte.'

/** Promise partagée pour StrictMode / appels concurrents à initialize(). */
let initializePromise: Promise<void> | null = null

/** Incrémente à chaque logout / login pour ignorer les résultats initialize obsolètes. */
let authEpoch = 0

/** Serveur injoignable à l'ouverture : délai avant de revalider la session gardée. */
export const SESSION_RETRY_MS = 5_000
let sessionRetryTimer: number | undefined

const isTokenExpired = (token: string): boolean => {
  const payload = readJwtPayload(token)
  if (!payload || typeof payload.exp !== 'number') {
    return true
  }
  const nowSeconds = Math.floor(Date.now() / 1000)
  return payload.exp <= nowSeconds
}

const clearStoredTokens = () => {
  safeStorage.removeItem(ACCESS_TOKEN_KEY)
  safeStorage.removeItem('refresh_token')
}

const SETTINGS_SYNC_TIMEOUT_MS = 10_000

async function syncUserSettingsNonBlocking(user: UserResponse): Promise<void> {
  try {
    await Promise.race([
      synchronizeUserSettings(user),
      new Promise<void>((resolve) => {
        window.setTimeout(resolve, SETTINGS_SYNC_TIMEOUT_MS)
      }),
    ])
  } catch (error) {
    console.warn('Synchronisation des préférences utilisateur impossible:', error)
  }
}

/**
 * Établit une session invité (JWT guest) et met à jour le store.
 *
 * @returns Utilisateur guest, ou null si l'API guest échoue.
 */
async function establishGuestSession(
  set: (partial: Partial<AuthState>) => void,
  epoch: number,
): Promise<UserResponse | null> {
  try {
    await authAPI.loginAsGuest()
    if (epoch !== authEpoch) {
      return null
    }
    const user = await authAPI.getCurrentUser()
    if (epoch !== authEpoch) {
      return null
    }
    useSessionExpiredStore.getState().setExpired(false)
    set({ user, isAuthenticated: true, isLoading: false, bootError: null })
    await syncUserSettingsNonBlocking(user)
    return user
  } catch (error) {
    console.error('Impossible d’établir une session invité:', error)
    if (epoch !== authEpoch) {
      return null
    }
    resetUserSettingsSync()
    set({
      user: null,
      isAuthenticated: false,
      isLoading: false,
      bootError: GUEST_SESSION_UNAVAILABLE,
    })
    return null
  }
}

/**
 * Réinitialise le verrou d'initialize pour les tests Vitest.
 */
export function resetAuthInitializeLock(): void {
  initializePromise = null
  authEpoch = 0
  window.clearTimeout(sessionRetryTimer)
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      isAuthenticated: false,
      // true jusqu’au premier initialize — évite Navigate /login avant guest
      isLoading: true,
      bootError: null,

      clearBootError: () => set({ bootError: null }),

      login: async (username: string, password: string) => {
        authEpoch += 1
        const epoch = authEpoch
        set({ isLoading: true, bootError: null })
        try {
          await authAPI.login({ username, password })
          if (epoch !== authEpoch) return
          const user = await authAPI.getCurrentUser()
          if (epoch !== authEpoch) return
          useSessionExpiredStore.getState().setExpired(false)
          set({ user, isAuthenticated: true })
          await syncUserSettingsNonBlocking(user)
        } finally {
          // Toujours libérer le bouton même si un login concurrent a incrémenté authEpoch
          if (epoch === authEpoch) {
            set({ isLoading: false })
          }
        }
      },

      loginAsGuest: async () => {
        authEpoch += 1
        const epoch = authEpoch
        set({ isLoading: true, bootError: null })
        const user = await establishGuestSession(set, epoch)
        if (!user && epoch === authEpoch) {
          throw new AuthorError(GUEST_SESSION_UNAVAILABLE)
        }
      },

      logout: async () => {
        authEpoch += 1
        const epoch = authEpoch
        try {
          await authAPI.logout()
        } catch {
          // Ignorer les erreurs de déconnexion API
        }
        clearStoredTokens()
        resetUserSettingsSync()
        // Évite menu writer sans JWT pendant le re-guest
        set({ user: null, isAuthenticated: false, isLoading: true, bootError: null })
        await establishGuestSession(set, epoch)
      },

      fetchCurrentUser: async () => {
        const epoch = authEpoch
        set({ isLoading: true })
        try {
          const user = await authAPI.getCurrentUser()
          if (epoch !== authEpoch) return
          set({ user, isAuthenticated: true })
          await syncUserSettingsNonBlocking(user)
          if (epoch === authEpoch) {
            set({ isLoading: false })
          }
        } catch (error: unknown) {
          if (!isSessionRefused(error)) {
            console.error('Erreur lors de la récupération de l\'utilisateur:', error)
            if (epoch === authEpoch) set({ isLoading: false })
            throw error
          }
          clearStoredTokens()
          resetUserSettingsSync()
          const guest = await establishGuestSession(set, epoch)
          // Guest OK = récupération réussie ; ne pas faire échouer l’appelant
          if (guest) {
            return
          }
          throw error
        }
      },

      initialize: async () => {
        if (initializePromise) {
          return initializePromise
        }

        const epochAtStart = authEpoch
        initializePromise = (async () => {
          set({ isLoading: true })
          try {
            const restoreSession = async (user: UserResponse): Promise<void> => {
              if (epochAtStart !== authEpoch) return
              set({ user, isAuthenticated: true, isLoading: false, bootError: null })
              await syncUserSettingsNonBlocking(user)
            }

            /** Access expiré / absent : cookie refresh (7j) avant bascule guest. */
            const restoreViaRefreshCookie = async (): Promise<
              'restored' | 'refused' | 'unreachable'
            > => {
              try {
                await authAPI.refreshToken()
                if (epochAtStart !== authEpoch) return 'restored'
                const user = await authAPI.getCurrentUser()
                await restoreSession(user)
                return 'restored'
              } catch (error: unknown) {
                if (!isSessionRefused(error)) return 'unreachable'
                clearStoredTokens()
                resetUserSettingsSync()
                return 'refused'
              }
            }

            /** Compte connu, serveur injoignable : la session gardée se revalide sans masquer l'écran. */
            const keepSessionAndRetry = (): void => {
              if (epochAtStart !== authEpoch) return
              set({ isLoading: false })
              window.clearTimeout(sessionRetryTimer)
              sessionRetryTimer = window.setTimeout(async () => {
                if (epochAtStart !== authEpoch) return
                const outcome = await restoreViaRefreshCookie()
                if (epochAtStart !== authEpoch) return
                if (outcome === 'unreachable') keepSessionAndRetry()
                else if (outcome === 'refused') await establishGuestSession(set, epochAtStart)
              }, SESSION_RETRY_MS)
            }
            const isKnownAccount = (): boolean =>
              get().isAuthenticated &&
              get().user?.role !== 'guest' &&
              safeStorage.getItem(ACCESS_TOKEN_KEY) !== null

            const token = safeStorage.getItem(ACCESS_TOKEN_KEY)
            if (token && !isTokenExpired(token)) {
              try {
                const user = await authAPI.getCurrentUser()
                await restoreSession(user)
                return
              } catch (error: unknown) {
                if (!isSessionRefused(error)) {
                  console.error('Erreur lors de la récupération de l\'utilisateur:', error)
                  if (isKnownAccount()) keepSessionAndRetry()
                  else if (epochAtStart === authEpoch) set({ isLoading: false })
                  return
                }
                clearStoredTokens()
                resetUserSettingsSync()
              }
            }
            // Token expiré, absent ou refusé : tenter le refresh cookie avant guest
            const outcome = await restoreViaRefreshCookie()
            if (outcome === 'restored') return
            if (outcome === 'unreachable' && isKnownAccount()) {
              keepSessionAndRetry()
              return
            }

            if (get().isAuthenticated && !safeStorage.getItem(ACCESS_TOKEN_KEY)) {
              set({ user: null, isAuthenticated: false })
            }

            if (epochAtStart !== authEpoch) return
            await establishGuestSession(set, epochAtStart)
          } catch (error) {
            console.error('Erreur lors de l\'initialisation:', error)
            resetUserSettingsSync()
            if (epochAtStart === authEpoch) {
              set({
                isLoading: false,
                isAuthenticated: false,
                user: null,
                bootError: 'Initialisation de session impossible. Se connecter.',
              })
            }
          } finally {
            if (epochAtStart === authEpoch && get().isLoading) {
              set({ isLoading: false })
            }
            // Échec guest → permettre un nouvel initialize (remount / retry)
            if (epochAtStart === authEpoch && !get().isAuthenticated) {
              initializePromise = null
            }
          }
        })()

        return initializePromise
      },
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => safeStorage),
      version: 3,
      migrate: (persistedState, version) => {
        if (version < 3) {
          return {
            ...(persistedState as Partial<AuthState>),
            user: null,
            isAuthenticated: false,
            bootError: null,
          }
        }
        return persistedState as AuthState
      },
      partialize: (state) => ({
        user: state.user,
        isAuthenticated: state.isAuthenticated,
      }),
      onRehydrateStorage: () => (state) => {
        // Persist sans token = identité fantôme (ex. ancien mock admin Vite)
        if (state && !safeStorage.getItem(ACCESS_TOKEN_KEY)) {
          state.user = null
          state.isAuthenticated = false
        }
      },
    }
  )
)
