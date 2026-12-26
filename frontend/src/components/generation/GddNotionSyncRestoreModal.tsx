/**
 * Modale de confirmation de restauration d'un snapshot GDD.
 */
import { theme } from '../../theme'
import { postGddNotionArchiveRestore } from '../../api/gddNotionSync'
import { useGddRevisionStore } from '../../store/gddRevisionStore'
import type { GddNotionSyncUiRunResult } from '../../hooks/useGddNotionSyncUi'
import { getErrorMessage } from '../../types/errors'
import { ModalFocusTrap } from '../shared/ModalFocusTrap'
import { buttonBox, buttonStyle } from './gddNotionSyncStyles'
import { redesignBackdrop, redesignShadow } from '../../theme/redesignTokens'
import { layer } from '../../theme/layers'

export interface GddNotionSyncRestoreModalProps {
  restoreTargetId: string
  restoreBackupCurrent: boolean
  setRestoreBackupCurrent: (v: boolean) => void
  setRestoreTargetId: (id: string | null) => void
  busy: boolean
  run: (fn: () => Promise<GddNotionSyncUiRunResult>) => Promise<void>
  refreshArchives: () => Promise<void>
  refreshStatus: () => Promise<void>
}

export function GddNotionSyncRestoreModal({
  restoreTargetId,
  restoreBackupCurrent,
  setRestoreBackupCurrent,
  setRestoreTargetId,
  busy,
  run,
  refreshArchives,
  refreshStatus,
}: GddNotionSyncRestoreModalProps) {
  return (
    <ModalFocusTrap onClose={busy ? undefined : () => setRestoreTargetId(null)}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="gdd-restore-title"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: layer.nestedModal,
          backgroundColor: redesignBackdrop.a65,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: '420px',
            borderRadius: '10px',
            padding: '1.25rem 1.5rem',
            backgroundColor: theme.background.elevated,
            border: `1px solid ${theme.border.primary}`,
            boxShadow: `0 8px 32px ${redesignShadow.a35}`,
          }}
        >
          <h3 id="gdd-restore-title" style={{ margin: '0 0 0.75rem 0', color: theme.text.primary }}>
            Restaurer cette sauvegarde ?
          </h3>
          <p style={{ margin: '0 0 0.75rem 0', color: theme.text.secondary, fontSize: '0.9rem' }}>
            Le contenu actuel de <code style={{ fontSize: '0.85em' }}>GDD_categories</code> sera
            remplacé par le snapshot{' '}
            <code style={{ fontSize: '0.8em', wordBreak: 'break-all' }}>{restoreTargetId}</code>.
            Le manifeste Notion sera réinitialisé (prochaine sync incrémentale rechargera depuis
            Notion).
          </p>
          <label
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'flex-start',
              gap: '0.5rem',
              marginBottom: '1rem',
              color: theme.text.secondary,
              fontSize: '0.88rem',
            }}
          >
            <input
              type="checkbox"
              checked={restoreBackupCurrent}
              onChange={(e) => setRestoreBackupCurrent(e.target.checked)}
            />
            <span>Sauvegarder l’état actuel dans .archive/ avant restauration</span>
          </label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', justifyContent: 'flex-end' }}>
            <button
              type="button"
              disabled={busy}
              onClick={() => setRestoreTargetId(null)}
              style={buttonStyle(busy)}
            >
              Annuler
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                const id = restoreTargetId
                if (!id) return
                void run(async () => {
                  try {
                    const r = await postGddNotionArchiveRestore(id, {
                      backup_current: restoreBackupCurrent,
                    })
                    setRestoreTargetId(null)
                    await refreshArchives()
                    await refreshStatus()
                    if (r.ok) {
                      useGddRevisionStore.getState().bump()
                    }
                    return { ok: r.ok, message: r.message }
                  } catch (e) {
                    return { ok: false, message: getErrorMessage(e) }
                  }
                })
              }}
              className="dg-btn-primary"
              style={buttonBox}
            >
              Confirmer la restauration
            </button>
          </div>
        </div>
      </div>
    </ModalFocusTrap>
  )
}
