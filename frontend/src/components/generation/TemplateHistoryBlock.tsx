import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { theme } from '../../theme'
import { redesignAccent } from '../../theme/redesignTokens'
import { useTemplateEditorChrome } from './templateEditorChrome'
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
  editor: { readOnly, history, versions, restoring, restore },
}: {
  editor: TemplateEditor
}) {
  const { isNarrow, chrome } = useTemplateEditorChrome()
  return (
    <div
      data-testid="template-editor-history"
      style={{
        marginBottom: `${chrome.controlGapRem}rem`,
        fontSize: `${chrome.labelFontRem}rem`,
        color: theme.text.secondary,
      }}
    >
      <div style={{ fontWeight: 600, marginBottom: '0.35rem', color: theme.text.primary }}>
        Historique
      </div>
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
            le {formatHistoryDate(entry.at)}
          </div>
        ))
      )}
      {versions.length > 0 ? (
        <div data-testid="template-versions" style={{ marginTop: '0.75rem' }}>
          <div style={{ fontWeight: 600, marginBottom: '0.35rem', color: theme.text.primary }}>
            Versions
          </div>
          {versions.map((version) => (
            <div
              key={version.id}
              data-testid={`template-version-${version.id}`}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: '0.5rem',
                marginBottom: '0.35rem',
              }}
            >
              <span>
                {version.name} — {formatHistoryDate(version.at)}
              </span>
              {!readOnly && (
                <button
                  type="button"
                  data-testid={`template-version-restore-${version.id}`}
                  disabled={restoring}
                  onClick={() => {
                    void restore(version.id)
                  }}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: redesignAccent.text,
                    cursor: restoring ? 'progress' : 'pointer',
                    minHeight: isNarrow ? TOUCH_TARGET_MIN_PX : undefined,
                  }}
                >
                  Restaurer
                </button>
              )}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
