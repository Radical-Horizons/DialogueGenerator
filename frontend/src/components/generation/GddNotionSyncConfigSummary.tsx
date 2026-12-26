/** Ce que la configuration du serveur synchronise : token, sources, filtre des bases. */
import type { GddNotionSyncConfigPublic } from '../../api/gddNotionSync'
import type { UseGddNotionSyncPerimeterState } from '../../hooks/useGddNotionSyncPerimeter'
import { theme } from '../../theme'
import { blockStyle } from './gddNotionSyncStyles'

export function GddNotionSyncConfigSummary({
  config,
  perimeter: { sources, dbCount, pageCount },
}: {
  config: GddNotionSyncConfigPublic
  perimeter: UseGddNotionSyncPerimeterState
}) {
  return (
    <div style={blockStyle}>
      <p style={{ margin: '0 0 0.5rem 0', color: theme.text.primary, fontWeight: 'bold' }}>
        Résumé configuration
      </p>
      <ul
        style={{
          margin: 0,
          paddingLeft: '1.25rem',
          color: theme.text.secondary,
          fontSize: '0.88rem',
          lineHeight: 1.5,
        }}
      >
        <li>Schéma : {config.schema_version}</li>
        <li>
          Token Notion :{' '}
          <strong style={{ color: theme.text.primary }}>
            {config.token_configured ? 'configuré' : 'non configuré'}
          </strong>{' '}
          (.env ou fichier côté serveur)
        </li>
        <li>
          Sources : <strong style={{ color: theme.text.primary }}>{sources.length}</strong> au total
          ({dbCount} base{dbCount !== 1 ? 's' : ''}, {pageCount} page{pageCount !== 1 ? 's' : ''})
        </li>
        <li>
          Filtre bases (Notion) :{' '}
          {config.included_categories?.length
            ? `${config.included_categories.length} base(s) — sur chaque sync, seules ces bases (pas les fiches page)`
            : 'aucun — toutes les bases et toutes les fiches (pages) sont synchronisées'}
        </li>
      </ul>
      {sources.length > 0 && (
        <details style={{ marginTop: '0.75rem' }}>
          <summary
            style={{
              cursor: 'pointer',
              color: theme.text.primary,
              fontSize: '0.88rem',
            }}
          >
            Liste des sources ({sources.length})
          </summary>
          <div
            style={{
              marginTop: '0.5rem',
              maxHeight: '220px',
              overflow: 'auto',
              fontSize: '0.8rem',
              fontFamily: 'monospace',
              color: theme.text.secondary,
            }}
          >
            {sources.map((s, idx) => (
              <div key={`${idx}-${s.kind}-${s.notion_id}`} style={{ marginBottom: '0.25rem' }}>
                [{s.kind}] {s.category_file} · {s.notion_id}
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  )
}
