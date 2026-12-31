/** Export du GDD local en ZIP Markdown pour NotebookLM. */
import { useGddNotebooklmExport } from '../../hooks/useGddNotebooklmExport'
import { theme } from '../../theme'
import { InactiveAction } from '../shared/InactiveAction'
import { GddNotionSyncDetails } from './GddNotionSyncDetails'
import { blockStyle } from './gddNotionSyncStyles'

export function GddNotebooklmExportBlock({
  disabled,
  reason,
}: {
  disabled: boolean
  /** Pourquoi l'export attend ; `null` quand rien n'est à dire. */
  reason: string | null
}) {
  const { notebooklmExporting, notebooklmExportError, handleNotebooklmExport } =
    useGddNotebooklmExport()
  const blocked = notebooklmExporting || disabled
  const shownReason = notebooklmExporting ? null : reason
  return (
    <div style={blockStyle}>
      <p style={{ margin: '0 0 0.5rem 0', color: theme.text.primary, fontWeight: 'bold' }}>
        Export NotebookLM (présentations)
      </p>
      <p
        style={{
          margin: '0 0 0.5rem 0',
          color: theme.text.secondary,
          fontSize: '0.88rem',
          lineHeight: 1.45,
        }}
      >
        Archive ZIP du GDD local en Markdown, regroupé par thèmes.
      </p>
      <GddNotionSyncDetails>
        Un fichier par thème, les plus petits réunis. Au-delà de la limite de NotebookLM (500 000 mots par source), thème
        coupé en <code>-part02.md</code>, etc.
      </GddNotionSyncDetails>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
        <InactiveAction reason={shownReason}>
          <button
            type="button"
            onClick={() => void handleNotebooklmExport('disk')}
            disabled={blocked && !shownReason}
            style={{
              padding: '0.5rem 1rem',
              borderRadius: '6px',
              border: `1px solid ${theme.border.primary}`,
              backgroundColor: theme.background.secondary,
              color: theme.text.primary,
              cursor:
                blocked ? 'not-allowed' : 'pointer',
              opacity: blocked ? 0.6 : 1,
            }}
          >
            {notebooklmExporting ? 'Préparation du ZIP…' : 'Télécharger tout le GDD local (.zip)'}
          </button>
        </InactiveAction>
        <InactiveAction reason={shownReason}>
          <button
            type="button"
            onClick={() => void handleNotebooklmExport('sync')}
            disabled={blocked && !shownReason}
            style={{
              padding: '0.5rem 1rem',
              borderRadius: '6px',
              border: `1px solid ${theme.border.primary}`,
              backgroundColor: theme.background.panel,
              color: theme.text.secondary,
              cursor:
                blocked ? 'not-allowed' : 'pointer',
              opacity: blocked ? 0.6 : 1,
            }}
            title="Choix de bases enregistré par l'administrateur. Aucune base choisie : toutes."
          >
            Télécharger les bases synchronisées (.zip)
          </button>
        </InactiveAction>
      </div>
      {notebooklmExportError && (
        <p style={{ margin: '0.5rem 0 0 0', color: theme.state.error.color, fontSize: '0.88rem' }}>
          {notebooklmExportError}
        </p>
      )}
    </div>
  )
}
