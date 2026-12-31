import { redesignText } from '../../theme/redesignTokens'
import { templateMono, useTemplateWindowStyles } from './templateWindowStyles'
import type { TemplateEditor } from './useTemplateEditor'

function formatHistoryDate(isoString: string): string {
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) {
    return isoString
  }
  return date.toLocaleDateString('fr-FR', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** Historique du template et ses versions restaurables. */
export function TemplateHistoryBlock({
  editor: { history, versions, restoring, restore },
}: {
  editor: TemplateEditor
}) {
  const { buttonStyle, labelStyle, blockStyle } = useTemplateWindowStyles()
  return (
    <div
      data-testid="template-editor-history"
      style={{ ...blockStyle, paddingBottom: 0, color: redesignText.secondary }}
    >
      <span style={labelStyle}>Historique</span>
      {(history ?? []).length === 0 ? (
        <div>Aucune entrée</div>
      ) : (
        (history ?? []).map((entry, index) => (
          <div key={`${entry.action}-${entry.at}-${index}`} data-testid="template-history-entry">
            {entry.action === 'created'
              ? 'Créé'
              : entry.action === 'restored'
                ? 'Restauré'
                : 'Modifié'}{' '}
            le <span style={templateMono}>{formatHistoryDate(entry.at)}</span>
          </div>
        ))
      )}
      {versions.length > 0 ? (
        <div data-testid="template-versions" style={{ marginTop: 14 }}>
          <span style={labelStyle}>Versions</span>
          {versions.map((version) => (
            <div
              key={version.id}
              data-testid={`template-version-${version.id}`}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 14,
                marginBottom: 5,
              }}
            >
              <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                {version.name} — <span style={templateMono}>{formatHistoryDate(version.at)}</span>
              </span>
              <button
                type="button"
                data-testid={`template-version-restore-${version.id}`}
                disabled={restoring}
                onClick={() => {
                  void restore(version.id)
                }}
                style={{
                  ...buttonStyle,
                  flex: 'none',
                  cursor: restoring ? 'progress' : 'pointer',
                }}
              >
                Restaurer
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
