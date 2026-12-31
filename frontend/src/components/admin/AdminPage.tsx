/**
 * Écran « Administration » : `/admin?tab=<section>`, dans la coque commune. Une section inconnue rend
 * Utilisateurs. Réservé à l'administrateur actif (`AdminRoute`).
 */
import { useSearchParams } from 'react-router-dom'
import { useAppPageSize } from '../../hooks/useAppPageSize'
import { redesignText } from '../../theme/redesignTokens'
import { AppPageShell, AppPageTitle } from '../layout/AppPageShell'
import { AppSectionLinks, AppSideColumn } from '../layout/AppSideColumn'
import { ADMIN_PATH } from '../layout/pagePaths'
import { ADMIN_SECTIONS, adminHref, resolveAdminTabId, type AdminTabId } from './adminTabs'
import { AuditLogsPanel } from './AuditLogsPanel'
import { LlmModelsPanel } from './LlmModelsPanel'
import { SearchIndexPanel } from './SearchIndexPanel'
import { UserManagementPanel } from './UserManagementPanel'

const PANELS: Record<AdminTabId, () => JSX.Element> = {
  users: UserManagementPanel,
  'llm-models': LlmModelsPanel,
  'audit-logs': AuditLogsPanel,
  'search-index': SearchIndexPanel,
}

export function AdminPage() {
  const [searchParams] = useSearchParams()
  const currentId = resolveAdminTabId(searchParams.get('tab'))
  const { stacked, compact } = useAppPageSize()
  const section = ADMIN_SECTIONS.find(({ id }) => id === currentId)!
  const Panel = PANELS[currentId]

  return (
    <AppPageShell
      testId="admin-page"
      stacked={stacked}
      compact={compact}
      home={{ label: 'ADMINISTRATION', to: ADMIN_PATH }}
      sectionLabel={section.label}
      sectionTestId="admin-breadcrumb-section"
      column={
        <AppSideColumn label="Sections de l'administration" title="ADMINISTRATION" stacked={stacked}>
          <AppSectionLinks
            label="Administration"
            testIdPrefix="admin-nav"
            currentId={currentId}
            stacked={stacked}
            sections={ADMIN_SECTIONS.map(({ id, label }) => ({ id, label, to: adminHref(id) }))}
          />
        </AppSideColumn>
      }
      status={<span>RÉSERVÉ AUX ADMINISTRATEURS</span>}
      askScreen="administration"
    >
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '9px 20px', flexWrap: 'wrap', marginBottom: 14 }}>
        <AppPageTitle compact={compact}>{section.label}</AppPageTitle>
        <span style={{ fontSize: '13px', color: redesignText.secondary }}>{section.hint}</span>
      </div>
      {/* Sur un très grand écran, les champs et les colonnes restent à portée de regard. */}
      <div style={{ maxWidth: 1240, paddingBottom: 34 }}>
        <Panel />
      </div>
    </AppPageShell>
  )
}
