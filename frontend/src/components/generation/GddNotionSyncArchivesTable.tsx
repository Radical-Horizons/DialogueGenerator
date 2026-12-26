/** Sauvegardes locales du GDD prises avant une synchro complète, et leur restauration. */
import type { UseGddNotionSyncArchivesState } from '../../hooks/useGddNotionSyncArchives'
import { theme } from '../../theme'
import { blockStyle, buttonStyle, formatArchiveLabel, formatArchiveSizeBytes } from './gddNotionSyncStyles'

export function GddNotionSyncArchivesTable({
  state: { archives, archivesLoadError, refreshArchives, setRestoreBackupCurrent, setRestoreTargetId },
  busy,
}: {
  state: UseGddNotionSyncArchivesState
  busy: boolean
}) {
  return (
    <div style={blockStyle}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          marginBottom: '0.5rem',
        }}
      >
        <p style={{ margin: 0, color: theme.text.primary, fontWeight: 'bold' }}>
          Historique des sauvegardes
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => void refreshArchives()}
          style={buttonStyle(busy)}
        >
          Actualiser la liste
        </button>
      </div>
      <p style={{ margin: '0 0 0.5rem 0', color: theme.text.secondary, fontSize: '0.85rem' }}>
        Snapshots locaux sous <code style={{ fontSize: '0.82em' }}>.archive/</code>. La sync
        complète en crée un avant mise à jour seulement si l’état sur disque diffère du dernier
        snapshot. « Taille » = somme des fichiers du dossier ; « Fiches » = estimation (un JSON
        par fiche dans les sous-dossiers + entrées des listes dans les monolithes à la racine).
        Les sauvegardes sans aucune fiche détectée ne sont pas affichées.
      </p>
      {archivesLoadError && (
        <p style={{ color: theme.state.error.color, fontSize: '0.85rem', margin: '0 0 0.5rem 0' }}>
          {archivesLoadError}
        </p>
      )}
      {archives.length === 0 && !archivesLoadError ? (
        <p style={{ margin: 0, color: theme.text.secondary, fontSize: '0.88rem' }}>
          Aucune sauvegarde pour l’instant (lancez une sync complète pour en créer une).
        </p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
            <thead>
              <tr style={{ textAlign: 'left', color: theme.text.secondary }}>
                <th style={{ padding: '0.35rem 0.5rem' }}>Date (UTC)</th>
                <th style={{ padding: '0.35rem 0.5rem' }}>Id</th>
                <th style={{ padding: '0.35rem 0.5rem', textAlign: 'right' }}>Taille</th>
                <th style={{ padding: '0.35rem 0.5rem', textAlign: 'right' }}>Fiches</th>
                <th style={{ padding: '0.35rem 0.5rem' }} />
              </tr>
            </thead>
            <tbody>
              {archives.map((a) => (
                <tr
                  key={a.id}
                  style={{ borderTop: `1px solid ${theme.border.primary}`, color: theme.text.primary }}
                >
                  <td style={{ padding: '0.35rem 0.5rem', whiteSpace: 'nowrap' }}>
                    {formatArchiveLabel(a.created_at)}
                  </td>
                  <td
                    style={{
                      padding: '0.35rem 0.5rem',
                      fontFamily: 'monospace',
                      fontSize: '0.8rem',
                      wordBreak: 'break-all',
                    }}
                  >
                    {a.id}
                  </td>
                  <td
                    style={{
                      padding: '0.35rem 0.5rem',
                      textAlign: 'right',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formatArchiveSizeBytes(a.size_bytes)}
                  </td>
                  <td style={{ padding: '0.35rem 0.5rem', textAlign: 'right' }}>
                    {typeof a.fiche_count === 'number' ? a.fiche_count : '—'}
                  </td>
                  <td style={{ padding: '0.35rem 0.5rem', textAlign: 'right' }}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setRestoreBackupCurrent(true)
                        setRestoreTargetId(a.id)
                      }}
                      style={buttonStyle(busy)}
                    >
                      Restaurer
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
