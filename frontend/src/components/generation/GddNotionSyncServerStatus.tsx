/** Dernière synchro vue par le serveur : date, entités mises à jour, erreurs partielles. */
import type { UseGddNotionSyncConfigState } from '../../hooks/useGddNotionSyncConfig'
import { theme } from '../../theme'
import { countLabel } from '../../utils/countLabel'

export function GddNotionSyncServerStatus({
  settings: { serverStatus, statusLoadError },
}: {
  settings: UseGddNotionSyncConfigState
}) {
  return (
    <>
      {statusLoadError && (
        <p
          style={{
            margin: '0 0 0.5rem 0',
            color: theme.state.error.color,
            fontSize: '0.85rem',
          }}
        >
          État de la synchronisation illisible : {statusLoadError}
        </p>
      )}
      {serverStatus?.last_finished_at && (
        <p style={{ margin: '0 0 0.5rem 0', color: theme.text.secondary, fontSize: '0.85rem' }}>
          Dernière synchronisation du GDD : {new Date(serverStatus.last_finished_at).toLocaleString('fr-FR')}
          {serverStatus.last_success === false && ' (échec)'}
          {typeof serverStatus.updated_entities === 'number' &&
            serverStatus.updated_entities > 0 &&
            ` · ${countLabel(serverStatus.updated_entities, 'fiche')}`}
        </p>
      )}
      {serverStatus && serverStatus.partial_errors.length > 0 && (
        <details style={{ marginTop: '0.25rem' }}>
          <summary style={{ cursor: 'pointer', color: theme.state.error.color, fontSize: '0.85rem' }}>
            Erreurs de lecture de Notion ({serverStatus.partial_errors.length})
          </summary>
          <ul style={{ fontSize: '0.8rem', color: theme.text.secondary, maxHeight: '160px', overflow: 'auto' }}>
            {serverStatus.partial_errors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </details>
      )}
    </>
  )
}
