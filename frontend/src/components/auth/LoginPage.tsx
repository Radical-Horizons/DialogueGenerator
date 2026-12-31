/** Écran `/login`, dans la coque commune, sans colonne : les autres écrans demandent un compte. */
import { useAppPageSize } from '../../hooks/useAppPageSize'
import { SCENE_PATH } from '../../utils/sceneRoute'
import { AppPageShell, AppPageTitle } from '../layout/AppPageShell'
import { LoginForm } from './LoginForm'

export function LoginPage() {
  const { stacked, compact } = useAppPageSize()
  return (
    <AppPageShell
      testId="login-page"
      stacked={stacked}
      compact={compact}
      home={{ label: 'TOUTES LES SCÈNES', to: SCENE_PATH }}
      sectionLabel="Connexion"
      sectionTestId="login-breadcrumb"
      status={<span>NON CONNECTÉ</span>}
    >
      <div style={{ paddingTop: compact ? 14 : '8vh', paddingBottom: 34 }}>
        <LoginForm>
          <AppPageTitle compact={compact}>Connexion</AppPageTitle>
        </LoginForm>
      </div>
    </AppPageShell>
  )
}
