import { useEffect, useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useParams } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MainLayout } from './components/layout/MainLayout'
import { LoginForm } from './components/auth/LoginForm'
import { Dashboard } from './components/layout/Dashboard'
import { DashboardRoute } from './components/layout/DashboardRoute'
import { UsageDashboard } from './components/usage/UsageDashboard'
import { SceneShell } from './components/scene/shell/SceneShell'
import { SCENE_HOME_HREF } from './components/scene/shell/legacyRoutes'
import { buildSceneHref } from './components/scene/shell/sceneRoute'
import { GddFichesPage } from './components/fiches/GddFichesPage'
import { SettingsPage } from './components/settings/SettingsPage'
import { SETTINGS_PATH } from './components/settings/settingsModel'
import { ProfilesPage } from './components/profiles/ProfilesPage'
import { HelpPage } from './components/help/HelpPage'
import { HELP_PATH } from './components/help/helpModel'
import { PROFILES_PATH } from './components/profiles/profilesModel'
import { AdminPanel } from './components/admin/AdminPanel'
import { useAuthStore } from './store/authStore'
import { ToastContainer } from './components/shared'
import { AppErrorBoundary } from './components/shared/AppErrorBoundary'
import { NewVersionBanner } from './components/shared/NewVersionBanner'
import { NewSceneShortcut } from './components/scene/shell/NewSceneShortcut'
import { initLogging } from './utils/logging'
import { theme } from './theme'
import './App.css'

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading, initialize } = useAuthStore()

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
    <Navigate to="/login" replace />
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
  if (user?.role === 'admin' && user.is_active) {
    return (
      <>
        <NewSceneShortcut />
        {children}
      </>
    )
  }
  return <Navigate to={SCENE_HOME_HREF} replace />
}

function AppRoutes() {
  return (
    <>
      <Routes>
        <Route
          path="/login"
          element={
            <MainLayout fullWidth>
              <LoginForm />
            </MainLayout>
          }
        />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <DashboardRoute>
                <MainLayout>
                  <Dashboard />
                </MainLayout>
              </DashboardRoute>
            </ProtectedRoute>
          }
        />
        {/* Story 20.26, lot C : la liste des dialogues et ses fonctions vivent dans l'Accueil. */}
        <Route path="/unity-dialogues" element={<Navigate to={SCENE_HOME_HREF} replace />} />
        <Route
          path="/usage"
          element={
            <ProtectedRoute>
              <MainLayout>
                <UsageDashboard />
              </MainLayout>
            </ProtectedRoute>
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
            <ProtectedRoute>
              <GddFichesPage />
            </ProtectedRoute>
          }
        />
        {/* Story 20.27, lot A : les réglages de l'ancienne modale Options. */}
        <Route
          path={SETTINGS_PATH}
          element={
            <ProtectedRoute>
              <SettingsPage />
            </ProtectedRoute>
          }
        />
        {/* Story 20.27, lot B : voix d'écriture et templates, hors de la page Générer. */}
        <Route
          path={PROFILES_PATH}
          element={
            <ProtectedRoute>
              <ProfilesPage />
            </ProtectedRoute>
          }
        />
        {/* Story 20.22 : guides d'auteur, cités par les réponses « Demander comment faire ». */}
        <Route
          path={HELP_PATH}
          element={
            <ProtectedRoute>
              <HelpPage />
            </ProtectedRoute>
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

const queryClient = new QueryClient()

function App() {
  useEffect(() => {
    // Boot auth même sur /login (hors ProtectedRoute) — sinon isLoading reste true.
    void useAuthStore.getState().initialize().catch((error) => {
      console.error('[App] Erreur lors de l\'initialisation auth:', error)
    })
    initLogging()
  }, [])

  return (
    <QueryClientProvider client={queryClient}>
      <ToastContainer />
      <NewVersionBanner />
      <BrowserRouter
        future={{
          v7_startTransition: true,
          v7_relativeSplatPath: true,
        }}
      >
        <AppErrorBoundary>
          <AppRoutes />
        </AppErrorBoundary>
      </BrowserRouter>
    </QueryClientProvider>
  )
}

export default App

