import { redesignAccent, redesignControl, redesignFont, redesignRadius, redesignText } from '../../theme/redesignTokens'
import type { GddFicheSummary } from '../../types/gddFiches'
import { fichesHairline, notionToneColor } from './fichesStyles'
import { formatNotionDate, formatSyncedAt } from './gddFichesModel'

export interface FicheSyncLineProps {
  fiche: GddFicheSummary
  /** Absent pour l'invité : pas de « Synchroniser ». */
  onSync?: () => void
  syncing: boolean
  syncError: string | null
  /** Sous 1024 px : la ligne de synchro passe à la ligne au lieu d'être coupée. */
  compact: boolean
}

/** Dernière synchronisation avec Notion, et le bouton qui la relance. */
export function FicheSyncLine({ fiche, onSync, syncing, syncError, compact }: FicheSyncLineProps) {
  const syncedAt = formatSyncedAt(fiche.synced_at)
  const modifiedAt = formatNotionDate(fiche.notion_modified_at)
  return (
    <>
      <div
        style={{
          marginTop: 20,
          minHeight: 36,
          padding: compact ? '5px 0' : 0,
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          borderTop: fichesHairline,
          borderBottom: fichesHairline,
          fontFamily: redesignFont.mono,
          fontSize: '10px',
          letterSpacing: '0.05em',
          color: redesignText.muted,
        }}
      >
        <span
          data-testid="fiche-sync-line"
          style={{ display: compact ? 'block' : 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 7, minWidth: 0, flex: 1, lineHeight: 1.6 }}
        >
          <span
            aria-hidden="true"
            style={{
              display: 'inline-block',
              width: 6,
              height: 6,
              flex: 'none',
              marginRight: compact ? 7 : 0,
              verticalAlign: 'middle',
              borderRadius: 99,
              background: syncing ? redesignAccent.base : notionToneColor(fiche.synced_at ? 'ok' : 'neutral'),
            }}
          />
          {syncing ? (
            <span role="status">SYNCHRONISATION…</span>
          ) : (
            <>
              <span style={{ whiteSpace: compact ? 'normal' : 'nowrap' }}>
                NOTION · {syncedAt ? `SYNCHRONISÉE LE ${syncedAt}` : 'JAMAIS SYNCHRONISÉE'}
              </span>
              {compact && modifiedAt ? ' ' : null}
              {modifiedAt && (
                <span
                  title={`Modifiée dans Notion le ${modifiedAt}`}
                  style={{ whiteSpace: compact ? 'normal' : 'nowrap' }}
                >
                  · MODIFIÉE DANS NOTION LE {modifiedAt}
                </span>
              )}
            </>
          )}
        </span>
        {onSync && (
          <button
            type="button"
            onClick={onSync}
            disabled={syncing}
            aria-busy={syncing || undefined}
            style={{
              height: 24,
              flex: 'none',
              padding: '0 9px',
              borderRadius: redesignRadius.control,
              border: `1px solid ${redesignControl.border}`,
              background: 'transparent',
              color: redesignText.body,
              fontFamily: redesignFont.sans,
              fontSize: '12px',
              letterSpacing: 0,
              cursor: syncing ? 'progress' : 'pointer',
            }}
          >
            Synchroniser
          </button>
        )}
      </div>
      {syncError && (
        <p role="alert" style={{ margin: '9px 0 0', fontSize: '12.5px', lineHeight: 1.5, color: redesignText.secondary }}>
          {syncError}
        </p>
      )}
    </>
  )
}
