import { useAuthStore } from '../../../store/authStore'
import { selectIsActiveAdmin } from '../../../store/authSelectors'
import { useNarrativeGuidesStore } from '../../../store/narrativeGuidesStore'
import { useSyncStore } from '../../../store/syncStore'
import { useVocabularyStore } from '../../../store/vocabularyStore'
import { theme } from '../../../theme'
import { AdminOnlyNote } from '../../shared/AdminOnlyNote'
import { vocabularyCard } from './vocabularyStyles'

/** Relit vocabulaire et guides depuis Notion, puis les comptes de termes et l'état des guides. */
export function NotionSyncCard({ statsLoading }: { statsLoading: boolean }) {
  const { lastSyncTime, isSyncing, syncFromNotion } = useSyncStore()
  const canSync = useAuthStore(selectIsActiveAdmin)
  const loadStats = useVocabularyStore((s) => s.loadStats)
  const loadGuides = useNarrativeGuidesStore((s) => s.loadGuides)

  const sync = async () => {
    await syncFromNotion()
    await Promise.all([loadStats(), loadGuides()])
  }

  return (
    <div style={vocabularyCard}>
      <h3 style={{ margin: '0 0 0.75rem 0', color: theme.text.primary }}>Synchronisation Notion</h3>
      <p style={{ margin: '0 0 1rem 0', color: theme.text.secondary, fontSize: '0.9rem' }}>
        Synchronise le vocabulaire Alteir et les guides narratifs depuis Notion.
      </p>
      {canSync ? (
        <button
          onClick={() => void sync()}
          disabled={isSyncing || statsLoading}
          style={{
            padding: '0.5rem 1rem',
            border: `1px solid ${theme.button.default.border}`,
            borderRadius: '6px',
            backgroundColor: 'transparent',
            color: theme.button.default.color,
            cursor: isSyncing ? 'not-allowed' : 'pointer',
            opacity: isSyncing ? 0.6 : 1,
            fontWeight: 500,
          }}
        >
          {isSyncing ? 'Synchronisation...' : 'Synchroniser depuis Notion'}
        </button>
      ) : (
        <AdminOnlyNote>Seul l&apos;administrateur lance cette synchronisation.</AdminOnlyNote>
      )}
      {lastSyncTime && (
        <p style={{ margin: '0.5rem 0 0 0', color: theme.text.secondary, fontSize: '0.85rem' }}>
          Dernière synchronisation : {new Date(lastSyncTime).toLocaleString('fr-FR')}
        </p>
      )}
    </div>
  )
}
