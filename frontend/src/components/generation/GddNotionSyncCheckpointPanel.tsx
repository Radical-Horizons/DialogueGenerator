/** Synchro complète interrompue : son état côté serveur, et reprendre, recommencer ou abandonner. */
import { deleteGddFullSyncCheckpoint } from '../../api/gddNotionSync'
import type { UseGddNotionSyncCheckpointState } from '../../hooks/useGddNotionSyncCheckpoint'
import type { UseGddNotionSyncRunState } from '../../hooks/useGddNotionSyncRun'
import { theme } from '../../theme'
import { getErrorMessage } from '../../types/errors'
import { InactiveAction } from '../shared/InactiveAction'
import { buttonStyle } from './gddNotionSyncStyles'

export function GddNotionSyncCheckpointPanel({
  state: { checkpoint, checkpointBannerError, setCheckpointBannerError, refreshCheckpoint },
  partialErrors,
  runGddSync,
  busy,
  syncDisabled,
  syncReason,
  onCheckpointDiskChanged,
}: {
  state: UseGddNotionSyncCheckpointState
  partialErrors: readonly string[]
  runGddSync: UseGddNotionSyncRunState['runGddSync']
  busy: boolean
  syncDisabled: boolean
  /** Pourquoi la synchronisation est fermée ; `null` : attente qui se lit déjà. */
  syncReason: string | null
  onCheckpointDiskChanged?: () => void
}) {
  const dropCheckpoint = async (failure: string) => {
    try {
      await deleteGddFullSyncCheckpoint()
      await refreshCheckpoint()
      onCheckpointDiskChanged?.()
    } catch (e) {
      setCheckpointBannerError(getErrorMessage(e, failure))
    }
  }

  return (
    <div
      style={{
        marginBottom: '1rem',
        padding: '0.65rem 0.75rem',
        borderRadius: '6px',
        backgroundColor: theme.background.panel,
        border: `1px solid ${
          checkpoint?.resumable ? theme.border.focus : theme.border.primary
        }`,
      }}
    >
      <p
        style={{
          margin: '0 0 0.35rem 0',
          color: theme.text.secondary,
          fontSize: '0.72rem',
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
        }}
      >
        État reprise (sync complète)
      </p>
      {checkpointBannerError ? (
        <p style={{ margin: '0 0 0.5rem 0', color: theme.state.error.color, fontSize: '0.88rem' }}>
          {checkpointBannerError}
        </p>
      ) : (
        <p style={{ margin: '0 0 0.5rem 0', color: theme.text.primary, fontSize: '0.88rem', lineHeight: 1.45 }}>
          {checkpoint?.message ?? 'Chargement de l’état…'}
        </p>
      )}
      {checkpoint && checkpoint.orphan_staging_runs > 0 ? (
        <p style={{ margin: '0 0 0.5rem 0', color: theme.text.secondary, fontSize: '0.8rem' }}>
          Dossiers sous <code style={{ fontSize: '0.85em' }}>.staging/</code> :{' '}
          {checkpoint.orphan_staging_runs} — au plus un run incomplet est conservé ; le serveur supprime
          les orphelins à l’abandon ou au démarrage d’une nouvelle sync complète.
        </p>
      ) : null}
      {!checkpointBannerError && checkpoint?.resumable && !busy ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          {checkpoint.mirror_promotion_pending ? (
            <div
              style={{
                padding: '0.55rem 0.65rem',
                borderRadius: '6px',
                border: `1px solid ${theme.state.warning.color}`,
                backgroundColor: theme.background.secondary,
              }}
            >
              <p
                style={{
                  margin: '0 0 0.45rem 0',
                  color: theme.state.warning.color,
                  fontSize: '0.88rem',
                  fontWeight: 600,
                }}
              >
                Miroir prêt mais non appliqué (erreurs Notion sur certaines bases)
              </p>
              <p style={{ margin: '0 0 0.45rem 0', color: theme.text.secondary, fontSize: '0.82rem' }}>
                Vous pouvez appliquer le contenu déjà récupéré : les bases absentes du staging restent
                inchangées sur disque. Ou reprendre pour retenter les appels Notion.
              </p>
              {partialErrors.length ? (
                <ul
                  style={{
                    margin: '0 0 0.5rem 1rem',
                    padding: 0,
                    color: theme.text.primary,
                    fontSize: '0.78rem',
                    maxHeight: '8rem',
                    overflowY: 'auto',
                  }}
                >
                  {partialErrors.map((line) => (
                    <li key={line} style={{ marginBottom: '0.25rem' }}>
                      {line}
                    </li>
                  ))}
                </ul>
              ) : null}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                <InactiveAction reason={syncReason}>
                  <button
                    type="button"
                    disabled={syncDisabled && !syncReason}
                    onClick={() => runGddSync(true, { applyStagingDespiteErrors: true })}
                    style={buttonStyle(syncDisabled)}
                  >
                    Appliquer le miroir malgré tout
                  </button>
                </InactiveAction>
              </div>
            </div>
          ) : null}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
            <InactiveAction reason={syncReason}>
              <button
                type="button"
                disabled={syncDisabled && !syncReason}
                onClick={() => runGddSync(true, { resume: true })}
                style={buttonStyle(syncDisabled)}
              >
                Reprendre la sync
              </button>
            </InactiveAction>
            <InactiveAction reason={syncReason}>
              <button
                type="button"
                disabled={syncDisabled && !syncReason}
                onClick={() => runGddSync(true, { fresh: true })}
                style={buttonStyle(syncDisabled)}
              >
                Tout recommencer
              </button>
            </InactiveAction>
            <button
              type="button"
              disabled={busy}
              onClick={() => void dropCheckpoint('Abandon du checkpoint impossible')}
              style={buttonStyle(busy)}
            >
              Abandonner (checkpoint + staging)
            </button>
          </div>
        </div>
      ) : null}
      {!checkpointBannerError &&
      checkpoint &&
      !checkpoint.resumable &&
      !busy &&
      (checkpoint.checkpoint_status === 'stale' || checkpoint.checkpoint_status === 'invalid_file') ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
          <InactiveAction reason={syncReason}>
            <button
              type="button"
              disabled={syncDisabled && !syncReason}
              onClick={() => runGddSync(true, { fresh: true })}
              style={buttonStyle(syncDisabled)}
            >
              Tout recommencer
            </button>
          </InactiveAction>
          <button
            type="button"
            disabled={busy}
            onClick={() => void dropCheckpoint('Nettoyage impossible')}
            style={buttonStyle(busy)}
          >
            Nettoyer checkpoint / staging
          </button>
        </div>
      ) : null}
      {!checkpointBannerError &&
      checkpoint &&
      !checkpoint.resumable &&
      checkpoint.checkpoint_status === 'none' &&
      checkpoint.orphan_staging_runs > 0 &&
      !busy ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
          <button
            type="button"
            disabled={busy}
            onClick={() => void dropCheckpoint('Nettoyage impossible')}
            style={buttonStyle(busy)}
          >
            Supprimer les dossiers .staging orphelins
          </button>
        </div>
      ) : null}
    </div>
  )
}
