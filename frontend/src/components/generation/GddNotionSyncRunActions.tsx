/** Lancer une synchro : essai de connexion, incrémentale, complète, et ce qu'elle va lire. */
import { postGddNotionTestConnection } from '../../api/gddNotionSync'
import type { UseGddNotionSyncCheckpointState } from '../../hooks/useGddNotionSyncCheckpoint'
import type { UseGddNotionSyncConfigState } from '../../hooks/useGddNotionSyncConfig'
import type { UseGddNotionSyncPerimeterState } from '../../hooks/useGddNotionSyncPerimeter'
import type { UseGddNotionSyncRunState } from '../../hooks/useGddNotionSyncRun'
import type { UseGddNotionSyncUiState } from '../../hooks/useGddNotionSyncUi'
import { theme } from '../../theme'
import { countLabel } from '../../utils/countLabel'
import { redesignAccent, redesignMonoLabelStyle, redesignRadius } from '../../theme/redesignTokens'
import { GddNotionSyncDetails } from './GddNotionSyncDetails'
import { buttonStyle } from './gddNotionSyncStyles'

const BASES_LOADING = 'Choix des bases en cours de chargement.'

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
          Synchronisation impossible : aucun token Notion sur ce serveur. Le coller dans « Nouveau token Notion »
          ci-dessus, puis cliquer sur « Enregistrer sans synchroniser ».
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
            config ? undefined : BASES_LOADING
          }
        >
          {busy ? 'Synchronisation…' : 'Synchroniser les changements'}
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
                  ? BASES_LOADING
                  : checkpoint?.resumable
                    ? 'Repart de zéro : la synchronisation interrompue est abandonnée.'
                    : 'Sauvegarde le GDD local, puis relit tout Notion.'
              }
            >
              {busy ? '…' : 'Synchronisation complète'}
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
                title="Synchronisation complète interrompue : cliquer sur « Reprendre la synchronisation »."
              >
                Interrompue : {checkpoint.sources_completed}/{checkpoint.sources_total}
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
                Reprise impossible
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
        À synchroniser :{' '}
        <strong style={{ color: theme.text.primary }}>
          {!config
            ? 'chargement des bases…'
            : runScopeDbCount === null
              ? `toutes les bases (${dbCount}) et toutes les pages isolées (${pageCount})`
              : `${countLabel(runScopeDbCount, 'base cochée', 'bases cochées')} (pages isolées ignorées)`}
        </strong>
      </p>
      <GddNotionSyncDetails>
        « Synchroniser les changements » : seulement les fiches modifiées depuis la dernière fois. « Synchronisation
        complète » : sauvegarde le GDD local, relit tout, puis remplace les fiches ; une synchronisation interrompue est
        abandonnée. Annuler pendant la synchronisation empêche de la reprendre.
      </GddNotionSyncDetails>
    </>
  )
}
