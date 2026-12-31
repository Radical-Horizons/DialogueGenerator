/** Ce que la configuration du serveur synchronise : token, sources, filtre des bases. */
import type { GddNotionSyncConfigPublic } from '../../api/gddNotionSync'
import type { UseGddNotionSyncPerimeterState } from '../../hooks/useGddNotionSyncPerimeter'
import { theme } from '../../theme'
import { countLabel } from '../../utils/countLabel'
import { GddNotionSyncDetails } from './GddNotionSyncDetails'
import { blockStyle } from './gddNotionSyncStyles'

export function GddNotionSyncConfigSummary({
  config,
  perimeter: { sources, dbCount, pageCount },
}: {
  config: GddNotionSyncConfigPublic
  perimeter: UseGddNotionSyncPerimeterState
}) {
  const chosen = config.included_categories?.length ?? 0
  return (
    <div style={blockStyle}>
      <p style={{ margin: '0 0 0.5rem 0', color: theme.text.primary, fontWeight: 'bold' }}>
        Configuration actuelle
      </p>
      <ul
        style={{
          margin: '0 0 0.5rem 0',
          paddingLeft: '1.25rem',
          color: theme.text.secondary,
          fontSize: '0.88rem',
          lineHeight: 1.5,
        }}
      >
        <li>
          Token Notion :{' '}
          <strong style={{ color: theme.text.primary }}>
            {config.token_configured ? 'configuré' : 'non configuré'}
          </strong>
        </li>
        <li>
          Contenu Notion :{' '}
          <strong style={{ color: theme.text.primary }}>
            {countLabel(dbCount, 'base')}, {countLabel(pageCount, 'page isolée', 'pages isolées')}
          </strong>
        </li>
        <li>
          À synchroniser :{' '}
          {chosen ? `${countLabel(chosen, 'base')} seulement (pages isolées ignorées)` : 'toutes les bases et les pages isolées'}
        </li>
      </ul>
      <GddNotionSyncDetails>
        Version du schéma : {config.schema_version}. Token lu dans <code>.env</code> ou dans un fichier du serveur.
        {sources.length > 0 && (
          <div style={{ marginTop: '0.5rem', maxHeight: '220px', overflow: 'auto', fontFamily: 'monospace' }}>
            {sources.map((s, idx) => (
              <div key={`${idx}-${s.kind}-${s.notion_id}`} style={{ marginBottom: '0.25rem' }}>
                [{s.kind}] {s.category_file} · {s.notion_id}
              </div>
            ))}
          </div>
        )}
      </GddNotionSyncDetails>
    </div>
  )
}
