/** Export du GDD local en ZIP Markdown pour NotebookLM. */
import { useGddNotebooklmExport } from '../../hooks/useGddNotebooklmExport'
import { theme } from '../../theme'
import { InactiveAction } from '../shared/InactiveAction'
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
          margin: '0 0 0.75rem 0',
          color: theme.text.secondary,
          fontSize: '0.88rem',
          lineHeight: 1.45,
        }}
      >
        Télécharge un ZIP Markdown : tout le GDD local disponible sur disque (bases et fiches
        page synchronisées), regroupé par thèmes. Les petits volets sont fusionnés ; chaque
        fichier reste sous la limite NotebookLM (~500k mots / source) — les très gros thèmes
        seulement sont découpés en <code style={{ fontSize: '0.85em' }}>-part02.md</code>, etc.
        Un second bouton exporte uniquement le périmètre sauvegardé (cases cochées +
        « Sauver sans sync »).
      </p>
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
            title="Utilise included_categories sauvegardé (Sauver sans sync), pas les cases non enregistrées"
          >
            Export périmètre sync sauvegardé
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
