/** Bases Notion du périmètre : cases à cocher, essai d'une ligne, synchro d'une base seule. */
import { isGddNotionSyncSecondaryDatabase } from '../../constants/gddNotionSyncSecondaryDatabases'
import type { UseGddNotionSyncConfigState } from '../../hooks/useGddNotionSyncConfig'
import type { UseGddNotionSyncPerimeterState } from '../../hooks/useGddNotionSyncPerimeter'
import type { UseGddNotionSyncPreviewState } from '../../hooks/useGddNotionSyncPreview'
import type { UseGddNotionSyncRunState } from '../../hooks/useGddNotionSyncRun'
import { theme } from '../../theme'
import { InactiveAction } from '../shared/InactiveAction'
import { DatabasePerimeterHelp } from './GddNotionSyncPerimeterHelp'
import { buttonStyle, labelStyle } from './gddNotionSyncStyles'

export interface GddNotionSyncDatabaseListProps {
  settings: UseGddNotionSyncConfigState
  perimeter: UseGddNotionSyncPerimeterState
  preview: UseGddNotionSyncPreviewState
  runGddSync: UseGddNotionSyncRunState['runGddSync']
  busy: boolean
  syncDisabled: boolean
  /** Pourquoi la synchronisation est fermée ; `null` : attente qui se lit déjà. */
  syncReason: string | null
}

export function GddNotionSyncDatabaseList({
  settings: { config, saving, perimeterSaving, includedDbFiles, persistIncludedPerimeter },
  perimeter: {
    databaseSources,
    toggleDbInclusion,
    checkAllDatabaseSources,
    uncheckAllDatabaseSources,
    checkEssentialDatabaseSources,
  },
  preview: { previewLoading, runPreviewOneRow },
  runGddSync,
  busy,
  syncDisabled,
  syncReason,
}: GddNotionSyncDatabaseListProps) {
  return (
    <div style={labelStyle}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '0.4rem',
        }}
      >
        <span>Bases de données à synchroniser</span>
        <DatabasePerimeterHelp />
      </div>
      {databaseSources.length === 0 ? (
        <p style={{ margin: 0, fontSize: '0.85rem', color: theme.text.secondary }}>
          Aucune source <code style={{ fontSize: '0.85em' }}>database</code> dans la configuration.
        </p>
      ) : (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.35rem' }}>
            <button
              type="button"
              disabled={!config || saving || busy}
              onClick={checkAllDatabaseSources}
              style={buttonStyle(saving || busy)}
            >
              Tout cocher
            </button>
            <button
              type="button"
              disabled={!config || saving || busy}
              onClick={uncheckAllDatabaseSources}
              style={buttonStyle(saving || busy)}
            >
              Tout décocher
            </button>
            <button
              type="button"
              disabled={!config || saving || busy}
              onClick={checkEssentialDatabaseSources}
              style={buttonStyle(saving || busy)}
              title="Coche toutes les bases sauf la liste « secondaires » du dépôt (voir constante gddNotionSyncSecondaryDatabases)"
            >
              Cocher essentiels
            </button>
            <button
              type="button"
              disabled={!config || saving || busy}
              onClick={() => void persistIncludedPerimeter(includedDbFiles)}
              style={buttonStyle(saving || busy)}
              title="Enregistre les cases cochées sans lancer de sync"
            >
              {perimeterSaving ? 'Enregistrement…' : 'Appliquer le périmètre'}
            </button>
          </div>
          <div
            role="group"
            aria-label="Bases de données Notion à inclure dans la synchronisation"
            style={{
              maxHeight: '220px',
              overflowY: 'auto',
              padding: '0.5rem',
              borderRadius: '6px',
              border: `1px solid ${theme.border.primary}`,
              backgroundColor: theme.background.secondary,
              display: 'flex',
              flexDirection: 'column',
              gap: '0.35rem',
            }}
          >
            {databaseSources.map((s) => {
              const checked = includedDbFiles.includes(s.category_file)
              const id = `gdd-sync-db-${s.notion_id}-${s.category_file}`
              return (
                <div
                  key={`${s.notion_id}:${s.category_file}`}
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'flex-start',
                    gap: '0.35rem 0.5rem',
                    justifyContent: 'space-between',
                  }}
                >
                  <label
                    htmlFor={id}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '0.5rem',
                      cursor: !config || saving || busy ? 'not-allowed' : 'pointer',
                      fontSize: '0.86rem',
                      color: theme.text.primary,
                      flex: '1 1 200px',
                      minWidth: 0,
                    }}
                  >
                    <input
                      id={id}
                      type="checkbox"
                      disabled={!config || saving || busy}
                      checked={checked}
                      onChange={(e) => toggleDbInclusion(s.category_file, e.target.checked)}
                    />
                    <span style={{ wordBreak: 'break-word' }}>
                      <span style={{ fontWeight: 600 }}>{s.category_file}</span>
                      {isGddNotionSyncSecondaryDatabase(s.category_file) ? (
                        <span style={{ color: theme.text.secondary, fontSize: '0.78rem' }}>
                          {' '}
                          (secondaire)
                        </span>
                      ) : null}
                      <span style={{ color: theme.text.secondary, fontSize: '0.8rem' }}>
                        {' '}
                        · {s.notion_id}
                      </span>
                    </span>
                  </label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                    <InactiveAction reason={syncReason}>
                      <button
                        type="button"
                        disabled={!syncReason && (syncDisabled || saving || previewLoading)}
                        onClick={() => void runPreviewOneRow(s.category_file)}
                        style={buttonStyle(syncDisabled || saving || previewLoading)}
                        title="Récupère la première ligne Notion et le JSON mappé (comme la sync)"
                      >
                        Tester 1 ligne
                      </button>
                    </InactiveAction>
                    <InactiveAction reason={syncReason}>
                      <button
                        type="button"
                        disabled={!syncReason && (syncDisabled || saving)}
                        onClick={() => runGddSync(true, { categoryFiles: [s.category_file] })}
                        style={buttonStyle(syncDisabled || saving)}
                        title="Sync complète miroir pour cette base seule ; n’efface pas les autres bases du disque"
                      >
                        Sync cette base
                      </button>
                    </InactiveAction>
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
