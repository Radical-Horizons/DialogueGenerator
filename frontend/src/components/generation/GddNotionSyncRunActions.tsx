/** Lancer une synchro : essai de connexion, incrémentale, complète, et le périmètre du prochain run. */
import { postGddNotionTestConnection } from '../../api/gddNotionSync'
import type { UseGddNotionSyncCheckpointState } from '../../hooks/useGddNotionSyncCheckpoint'
import type { UseGddNotionSyncConfigState } from '../../hooks/useGddNotionSyncConfig'
import type { UseGddNotionSyncPerimeterState } from '../../hooks/useGddNotionSyncPerimeter'
import type { UseGddNotionSyncRunState } from '../../hooks/useGddNotionSyncRun'
import type { UseGddNotionSyncUiState } from '../../hooks/useGddNotionSyncUi'
import { theme } from '../../theme'
import { redesignAccent, redesignMonoLabelStyle, redesignRadius } from '../../theme/redesignTokens'
import { buttonStyle } from './gddNotionSyncStyles'

export function GddNotionSyncRunActions({
  config,
  checkpoint,
  perimeter: { dbCount, pageCount, runScopeDbCount },
  run,
  runGddSync,
  busy,
  tokenMissing,
  syncDisabled,
}: {
  config: UseGddNotionSyncConfigState['config']
  checkpoint: UseGddNotionSyncCheckpointState['checkpoint']
  perimeter: UseGddNotionSyncPerimeterState
  run: UseGddNotionSyncUiState['run']
  runGddSync: UseGddNotionSyncRunState['runGddSync']
  busy: boolean
  tokenMissing: boolean
  syncDisabled: boolean
}) {
  return (
    <>
      {tokenMissing ? (
        <p
          role="note"
          style={{
            margin: '0 0 0.65rem 0',
            padding: '0.55rem 0.65rem',
            borderRadius: '6px',
            border: `1px solid ${theme.state.warning.color}`,
            color: theme.text.primary,
            fontSize: '0.88rem',
            lineHeight: 1.45,
          }}
        >
          Synchronisation impossible : aucun token Notion sur ce serveur. Collez-le dans « Nouveau token
          Notion » ci-dessus, puis cliquez sur « Sauver sans sync ».
        </p>
      ) : null}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.35rem', alignItems: 'flex-start' }}>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            run(async () => {
              const r = await postGddNotionTestConnection()
              return { ok: r.ok, message: r.message }
            })
          }
          style={buttonStyle(busy)}
        >
          {busy ? '…' : 'Tester la connexion'}
        </button>
        <button
          type="button"
          disabled={syncDisabled}
          onClick={() => runGddSync(false)}
          style={buttonStyle(syncDisabled)}
          title={
            config
              ? undefined
              : 'Périmètre en cours de chargement — patientez pour ne pas lancer une sync sur toutes les sources.'
          }
        >
          {busy ? 'Synchronisation…' : 'Synchroniser (incrémental)'}
        </button>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.4rem' }}>
            <button
              type="button"
              disabled={syncDisabled}
              onClick={() => runGddSync(true)}
              style={buttonStyle(syncDisabled)}
              title={
                !config
                  ? 'Périmètre en cours de chargement — patientez pour ne pas lancer une sync sur toutes les sources.'
                  : checkpoint?.resumable
                    ? 'Démarre une nouvelle sync complète (archive + staging neufs). L’ancien checkpoint est abandonné.'
                    : 'Lance une sync complète avec archive puis miroir Notion → disque.'
              }
            >
              {busy ? '…' : 'Sync complète'}
            </button>
            {checkpoint?.resumable ? (
              <span
                style={{
                  ...redesignMonoLabelStyle,
                  fontSize: '0.7rem',
                  padding: '0.2rem 0.5rem',
                  borderRadius: `${redesignRadius.chip}px`,
                  border: `1px solid ${redesignAccent.ring}`,
                  backgroundColor: redesignAccent.selectedBg,
                  color: redesignAccent.text,
                  whiteSpace: 'nowrap',
                }}
                title="Une sync complète est en cours côté serveur (staging). Utilisez Reprendre ci-dessous."
              >
                Incomplet {checkpoint.sources_completed}/{checkpoint.sources_total}
              </span>
            ) : null}
            {checkpoint &&
            !checkpoint.resumable &&
            (checkpoint.checkpoint_status === 'stale' || checkpoint.checkpoint_status === 'invalid_file') ? (
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  color: theme.state.error.color,
                  whiteSpace: 'nowrap',
                }}
              >
                Checkpoint expiré
              </span>
            ) : null}
          </div>
        </div>
      </div>
      <p
        style={{
          margin: '0 0 0.5rem 0',
          fontSize: '0.8rem',
          color: theme.text.secondary,
          lineHeight: 1.4,
        }}
      >
        Périmètre de ce run :{' '}
        <strong style={{ color: theme.text.primary }}>
          {!config
            ? 'chargement du périmètre…'
            : runScopeDbCount === null
              ? `toutes les bases (${dbCount}) + toutes les fiches page (${pageCount})`
              : `${runScopeDbCount} base(s) cochée(s) — fiches page ignorées`}
        </strong>
      </p>
      <p
        style={{
          margin: '0 0 0.65rem 0',
          fontSize: '0.78rem',
          color: theme.text.secondary,
          lineHeight: 1.4,
        }}
      >
        <strong style={{ color: theme.text.primary }}>Reprendre la sync</strong> reprend une sync complète
        en cours sur le serveur (même après fermeture du site ou de l’application).{' '}
        <strong style={{ color: theme.text.primary }}>Sync complète</strong> sans reprise démarre un nouveau
        run et abandonne l’ancien checkpoint. L’annulation <em>pendant</em> la sync supprime le checkpoint.
      </p>
    </>
  )
}
