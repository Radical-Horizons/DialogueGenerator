import { Suspense, useEffect, useState, type ReactNode } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { MainLayout } from './components/layout/MainLayout'
import { AccountRequiredPage } from './components/auth/AccountRequiredPage'
import { LoginForm } from './components/auth/LoginForm'
import { LOGIN_PATH, useLoginReturn } from './components/auth/loginReturn'
import { RootRedirect } from './components/scene/shell/RootRedirect'
import { SceneShell } from './components/scene/shell/SceneShell'
import { SceneLoading } from './components/scene/shell/SceneLoading'
import { SCENE_HOME_HREF } from './components/scene/shell/legacyRoutes'
import { buildSceneHref } from './utils/sceneRoute'
import { SETTINGS_PATH } from './utils/settingsModel'
import { HELP_PATH } from './utils/helpRoute'
import { PROFILES_PATH } from './components/profiles/profilesModel'
import { selectIsActiveAdmin, selectIsGuest } from './store/authSelectors'
import { useAuthStore } from './store/authStore'
import { useGddImageStore } from './store/gddImageStore'
import { useSceneHomeStore } from './store/sceneHomeStore'
import { ToastContainer } from './components/shared'
import { Announcer } from './components/shared/Announcer'
import { SkipLink } from './components/shared/SkipLink'
import { AppErrorBoundary } from './components/shared/AppErrorBoundary'
import { NewVersionBanner } from './components/shared/NewVersionBanner'
import { NewSceneShortcut } from './components/scene/shell/NewSceneShortcut'
import { lazyPage } from './utils/lazyWithReload'
import { initLogging } from './utils/logging'
import { createQueryClient } from './utils/queryClient'
import { theme } from './theme'
import './App.css'

const UsageDashboard = lazyPage('usage', () => import('./components/usage/UsageDashboard').then((m) => m.UsageDashboard))
const GddFichesPage = lazyPage('fiches', () => import('./components/fiches/GddFichesPage').then((m) => m.GddFichesPage))
const SettingsPage = lazyPage('reglages', () => import('./components/settings/SettingsPage').then((m) => m.SettingsPage))
const ProfilesPage = lazyPage('profils', () => import('./components/profiles/ProfilesPage').then((m) => m.ProfilesPage))
const HelpPage = lazyPage('aide', () => import('./components/help/HelpPage').then((m) => m.HelpPage))
const AdminPanel = lazyPage('administration', () => import('./components/admin/AdminPanel').then((m) => m.AdminPanel))

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading, initialize } = useAuthStore()
  const loginReturn = useLoginReturn()

  useEffect(() => {
    void initialize().catch((error) => {
      console.error('[ProtectedRoute] Erreur lors de l\'initialisation:', error)
    })
  }, [initialize])

  if (isLoading) {
    return (
      <div style={{ 
        display: 'flex', 
        justifyContent: 'center', 
        alignItems: 'center', 
        height: '100vh',
        backgroundColor: theme.background.primary,
        color: theme.text.default,
      }}>
        <div>Chargement...</div>
      </div>
    )
  }

  // Guest-first : initialize pose une session guest ; /login seulement si échec total
  return isAuthenticated ? (
    <>
      <NewSceneShortcut />
      {children}
    </>
  ) : (
    <Navigate to={LOGIN_PATH} state={loginReturn} replace />
  )
}

function GuestStop({ children }: { children: React.ReactNode }) {
  return useAuthStore(selectIsGuest) ? <AccountRequiredPage /> : <>{children}</>
}

/** Écran réservé aux comptes : rien n'en est monté pour un invité, donc rien n'est demandé au serveur. */
function AccountRoute({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute>
      <GuestStop>{children}</GuestStop>
    </ProtectedRoute>
  )
}

/** `/graph-editor/:id` → `/scene?scene=<id>&vue=graphe`, sans entrée d'historique. */
function LegacyGraphEditorRedirect() {
  const { dialogueId } = useParams<{ dialogueId?: string }>()
  return <Navigate to={buildSceneHref(dialogueId ?? null, 'graphe')} replace />
}

export function AdminRoute({ children }: { children: React.ReactNode }) {
  const { user, initialize, fetchCurrentUser } = useAuthStore()
  const [hasResolvedAuth, setHasResolvedAuth] = useState(false)

  useEffect(() => {
    // Revalide le rôle côté API : un admin stale en localStorage ne doit pas
    // afficher la page admin si /me ne confirme plus le rôle.
    void (async () => {
      try {
        await initialize()
        await fetchCurrentUser()
      } catch (error) {
        console.error('[AdminRoute] Erreur lors de la revalidation admin:', error)
      } finally {
        setHasResolvedAuth(true)
      }
    })()
  }, [initialize, fetchCurrentUser])

  if (!hasResolvedAuth) {
    return <div role="status">Chargement de la session…</div>
  }
  if (selectIsActiveAdmin({ user })) {
    return (
      <>
        <NewSceneShortcut />
        {children}
      </>
    )
  }
  return (
    <GuestStop>
      <Navigate to={SCENE_HOME_HREF} replace />
    </GuestStop>
  )
}

function AppRoutes() {
  return (
    <>
      <Routes>
        <Route
          path={LOGIN_PATH}
          element={
            <MainLayout>
              <div style={{ padding: '2rem' }}>
                <LoginForm />
              </div>
            </MainLayout>
          }
        />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <RootRedirect />
            </ProtectedRoute>
          }
        />
        {/* Story 20.26, lot C : la liste des dialogues et ses fonctions vivent dans l'Accueil. */}
        <Route path="/unity-dialogues" element={<Navigate to={SCENE_HOME_HREF} replace />} />
        <Route
          path="/usage"
          element={
            <AccountRoute>
              <MainLayout>
                <UsageDashboard />
              </MainLayout>
            </AccountRoute>
          }
        />
        {/* Story 20.7, lot B : le graphe d'un dialogue n'a plus qu'une porte, sa scène. */}
        <Route path="/graph-editor" element={<Navigate to={SCENE_HOME_HREF} replace />} />
        <Route path="/graph-editor/:dialogueId" element={<LegacyGraphEditorRedirect />} />
        <Route
          path="/scene"
          element={
            <ProtectedRoute>
              <SceneShell />
            </ProtectedRoute>
          }
        />
        <Route
          path="/fiches"
          element={
            <AccountRoute>
              <GddFichesPage />
            </AccountRoute>
          }
        />
        {/* Story 20.27, lot A : les réglages de l'ancienne modale Options. */}
        <Route
          path={SETTINGS_PATH}
          element={
            <AccountRoute>
              <SettingsPage />
            </AccountRoute>
          }
        />
        {/* Story 20.27, lot B : voix d'écriture et templates. */}
        <Route
          path={PROFILES_PATH}
          element={
            <AccountRoute>
              <ProfilesPage />
            </AccountRoute>
          }
        />
        {/* Story 20.22 : guides d'auteur, cités par les réponses « Demander comment faire ». */}
        <Route
          path={HELP_PATH}
          element={
            <AccountRoute>
              <HelpPage />
            </AccountRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <AdminRoute>
              <MainLayout>
                <AdminPanel />
              </MainLayout>
            </AdminRoute>
          }
        />
        <Route path="/admin/users" element={<Navigate to="/admin?tab=users" replace />} />
        <Route path="/admin/llm-models" element={<Navigate to="/admin?tab=llm-models" replace />} />
        <Route path="/admin/audit-logs" element={<Navigate to="/admin?tab=audit-logs" replace />} />
        <Route path="*" element={<Navigate to={SCENE_HOME_HREF} replace />} />
      </Routes>
    </>
  )
}

/** Écran chargé par son adresse. D'un écran à l'autre, celui qu'on quitte reste affiché en attendant. */
function PageLoading() {
  return (
    <div style={{ display: 'flex', height: '100vh', background: theme.background.primary, color: theme.text.default }}>
      <SceneLoading testId="page-loading" />
    </div>
  )
}

const queryClient = createQueryClient()

/**
 * Ce qu'un lecteur a lu ne vaut pas pour le suivant, invité compris : les listes en cache, l'index des images,
 * que le serveur réduit pour l'invité, et les filtres de l'Accueil, dont l'invité n'a pas tous les contrôles.
 */
function forgetReaderOnAccountChange(): () => void {
  let reader = useAuthStore.getState().user?.id
  return useAuthStore.subscribe(({ user }) => {
    if (!user || user.id === reader) return
    if (reader !== undefined) {
      void queryClient.resetQueries()
      useGddImageStore.getState().reset()
      useSceneHomeStore.getState().clearFilters()
    }
    reader = user.id
  })
}

/** « Précédent » sort d'un écran qui n'a pas pu être téléchargé. */
function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  return <AppErrorBoundary resetKey={useLocation().key}>{children}</AppErrorBoundary>
}

function App() {
  useEffect(() => {
    // Boot auth même sur /login (hors ProtectedRoute) — sinon isLoading reste true.
    void useAuthStore.getState().initialize().catch((error) => {
      console.error('[App] Erreur lors de l\'initialisation auth:', error)
    })
    initLogging()
    return forgetReaderOnAccountChange()
  }, [])

  return (
    <QueryClientProvider client={queryClient}>
      <Announcer />
      <ToastContainer />
      <NewVersionBanner />
      <BrowserRouter>
        <SkipLink />
        <RoutedErrorBoundary>
          <Suspense fallback={<PageLoading />}>
            <AppRoutes />
          </Suspense>
        </RoutedErrorBoundary>
      </BrowserRouter>
    </QueryClientProvider>
  )
}

export default App

