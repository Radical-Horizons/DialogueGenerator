/**
 * Panneau sync des catégories GDD depuis Notion (FR18).
 *
 * La logique vit dans les hooks `useGddNotionSync*`, l'affichage dans les blocs `GddNotionSync*` ;
 * ce composant les relie. L'administrateur règle et lance ; un auteur lit l'état et exporte le GDD.
 */
import { useCallback } from 'react'
import {
  postGddFullSyncCancel,
  postGddFullSyncPause,
  postGddFullSyncUnpause,
} from '../../api/gddNotionSync'
import { useGddNotionSyncUi } from '../../hooks/useGddNotionSyncUi'
import { useGddNotionSyncConfig } from '../../hooks/useGddNotionSyncConfig'
import { useGddNotionSyncPerimeter } from '../../hooks/useGddNotionSyncPerimeter'
import { useGddNotionSyncCheckpoint } from '../../hooks/useGddNotionSyncCheckpoint'
import { useGddNotionSyncArchives } from '../../hooks/useGddNotionSyncArchives'
import { useGddNotionSyncPreview } from '../../hooks/useGddNotionSyncPreview'
import { useGddNotionSyncRun } from '../../hooks/useGddNotionSyncRun'
import { useAuthStore } from '../../store/authStore'
import { selectIsActiveAdmin } from '../../store/authSelectors'
import { theme } from '../../theme'
import { NOTION_TOKEN_MISSING_REASON, SYNC_RUNNING_REASON } from '../../utils/inactiveReasons'
import { AdminOnlyNote } from '../shared/AdminOnlyNote'
import { GddNotebooklmExportBlock } from './GddNotebooklmExportBlock'
import { GddNotionSyncArchivesTable } from './GddNotionSyncArchivesTable'
import { GddNotionSyncCheckpointPanel } from './GddNotionSyncCheckpointPanel'
import { GddNotionSyncConfigSummary } from './GddNotionSyncConfigSummary'
import { GddNotionSyncOutcomeBanner } from './GddNotionSyncOutcomeBanner'
import { GddNotionSyncPreviewModal } from './GddNotionSyncPreviewModal'
import { GddNotionSyncProgressModal } from './GddNotionSyncProgressModal'
import { GddNotionSyncRestoreModal } from './GddNotionSyncRestoreModal'
import { GddNotionSyncRunActions } from './GddNotionSyncRunActions'
import { GddNotionSyncServerStatus } from './GddNotionSyncServerStatus'
import { GddNotionSyncSettingsForm } from './GddNotionSyncSettingsForm'

export interface GddNotionSyncSectionProps {
  /** Après mise à jour locale du checkpoint (sync / abandon), rafraîchir l’UI parent (ex. Réglages › Notion et GDD). */
  onCheckpointDiskChanged?: () => void
}

export function GddNotionSyncSection({ onCheckpointDiskChanged }: GddNotionSyncSectionProps) {
  const canSync = useAuthStore(selectIsActiveAdmin)
  const { phase, userMessage, outcomeTone, run, resetMessage } = useGddNotionSyncUi()
  const settings = useGddNotionSyncConfig(phase)
  const { config, configLoadError, serverStatus, perimeterSaving, refreshStatus } = settings
  const perimeter = useGddNotionSyncPerimeter({
    config,
    includedDbFiles: settings.includedDbFiles,
    setIncludedDbFiles: settings.setIncludedDbFiles,
    persistIncludedPerimeter: settings.persistIncludedPerimeter,
  })
  const checkpointState = useGddNotionSyncCheckpoint()
  const archivesState = useGddNotionSyncArchives(settings.archiveRetentionSetting)
  const { refreshArchives, restoreTargetId } = archivesState
  const preview = useGddNotionSyncPreview()
  const { progressOpen, progressSnapshot, syncModeFull, elapsedSec, runGddSync } =
    useGddNotionSyncRun({
      run,
      refreshStatus,
      refreshArchives,
      refreshCheckpoint: checkpointState.refreshCheckpoint,
      runIncludedCategories: perimeter.runIncludedCategories,
      onCheckpointDiskChanged,
    })

  /** Un enregistrement de réglages peut changer la rétention : relire l'historique. */
  const { handleSaveSettings: saveSettings } = settings
  const handleSaveSettings = useCallback(async () => {
    await saveSettings()
    void refreshArchives()
  }, [saveSettings, refreshArchives])

  const busy = phase === 'loading' || perimeterSaving
  const tokenMissing = config?.token_configured === false
  const syncDisabled = busy || !config || tokenMissing
  const runningReason = phase === 'loading' ? SYNC_RUNNING_REASON : null
  const syncReason = runningReason ?? (tokenMissing ? NOTION_TOKEN_MISSING_REASON : null)

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '1.25rem',
      }}
    >
      <div
        style={{
          padding: '1rem',
          border: `1px solid ${theme.border.primary}`,
          borderRadius: '8px',
          backgroundColor: theme.background.secondary,
        }}
      >
        <h3 style={{ margin: '0 0 0.75rem 0', color: theme.text.primary }}>
          Synchronisation GDD (Notion)
        </h3>
        {userMessage && phase !== 'loading' && outcomeTone ? (
          <GddNotionSyncOutcomeBanner tone={outcomeTone} message={userMessage} onClose={resetMessage} />
        ) : null}
        <p
          style={{
            margin: '0 0 1rem 0',
            color: theme.text.secondary,
            fontSize: '0.9rem',
          }}
        >
          Met à jour les fichiers JSON sous <code style={{ fontSize: '0.85em' }}>data/GDD_categories/</code>{' '}
          selon <code style={{ fontSize: '0.85em' }}>settings.json</code>. Le token n&apos;est jamais
          renvoyé par l&apos;API.
        </p>
        {canSync ? (
          <p
            style={{
              margin: '0 0 1rem 0',
              color: theme.text.secondary,
              fontSize: '0.88rem',
              lineHeight: 1.45,
            }}
          >
            <strong style={{ color: theme.text.primary }}>Sync complète</strong> interrompue (onglet fermé,
            navigateur quitté, erreur réseau) : rouvrez <strong style={{ color: theme.text.primary }}>Réglages</strong>{' '}
            → <strong style={{ color: theme.text.primary }}>Notion et GDD</strong>, puis{' '}
            <strong style={{ color: theme.text.primary }}>Reprendre la sync</strong> — le serveur conserve le
            checkpoint et le staging tant que vous n&apos;annulez pas.
          </p>
        ) : (
          <div style={{ marginBottom: '1rem' }}>
            <AdminOnlyNote>
              Seul l&apos;administrateur règle et lance cette synchronisation. Une fiche s&apos;actualise depuis son écran.
            </AdminOnlyNote>
          </div>
        )}

        <GddNotebooklmExportBlock
          disabled={busy || !config || perimeter.sources.length === 0}
          reason={runningReason}
        />

        {configLoadError && (
          <p style={{ color: theme.state.error.color, fontSize: '0.9rem', margin: '0 0 1rem 0' }}>
            {configLoadError}
          </p>
        )}

        {config && <GddNotionSyncConfigSummary config={config} perimeter={perimeter} />}

        {canSync && (
          <>
            <GddNotionSyncSettingsForm
              settings={settings}
              perimeter={perimeter}
              preview={preview}
              runGddSync={runGddSync}
              busy={busy}
              syncDisabled={syncDisabled}
              syncReason={syncReason}
              onSave={handleSaveSettings}
            />

            <GddNotionSyncRunActions
              config={config}
              checkpoint={checkpointState.checkpoint}
              perimeter={perimeter}
              run={run}
              runGddSync={runGddSync}
              busy={busy}
              tokenMissing={tokenMissing}
              syncDisabled={syncDisabled}
            />

            <GddNotionSyncCheckpointPanel
              state={checkpointState}
              partialErrors={serverStatus?.partial_errors ?? []}
              runGddSync={runGddSync}
              busy={busy}
              syncDisabled={syncDisabled}
              syncReason={syncReason}
              onCheckpointDiskChanged={onCheckpointDiskChanged}
            />

            <GddNotionSyncArchivesTable state={archivesState} busy={busy} />
          </>
        )}

        <GddNotionSyncServerStatus settings={settings} />
      </div>

      <GddNotionSyncProgressModal
        open={progressOpen}
        modeFull={syncModeFull}
        progress={progressSnapshot}
        elapsedSeconds={elapsedSec}
        syncActive={phase === 'loading'}
        onPause={() => void postGddFullSyncPause()}
        onUnpause={() => void postGddFullSyncUnpause()}
        onCancel={() => void postGddFullSyncCancel()}
      />

      {preview.previewOpen ? (
        <GddNotionSyncPreviewModal
          previewForFile={preview.previewForFile}
          previewLoading={preview.previewLoading}
          previewError={preview.previewError}
          previewData={preview.previewData}
          onClose={preview.closePreview}
        />
      ) : null}

      {restoreTargetId ? (
        <GddNotionSyncRestoreModal
          restoreTargetId={restoreTargetId}
          restoreBackupCurrent={archivesState.restoreBackupCurrent}
          setRestoreBackupCurrent={archivesState.setRestoreBackupCurrent}
          setRestoreTargetId={archivesState.setRestoreTargetId}
          busy={busy}
          run={run}
          refreshArchives={refreshArchives}
          refreshStatus={refreshStatus}
        />
      ) : null}
    </div>
  )
}
