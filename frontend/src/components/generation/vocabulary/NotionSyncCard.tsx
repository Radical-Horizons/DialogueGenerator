import { useAuthStore } from '../../../store/authStore'
import { selectIsActiveAdmin } from '../../../store/authSelectors'
import { useNarrativeGuidesStore } from '../../../store/narrativeGuidesStore'
import { useSyncStore } from '../../../store/syncStore'
import { useVocabularyStore } from '../../../store/vocabularyStore'
import { theme } from '../../../theme'
import { NOTION_TOKEN_MISSING_REASON, SYNC_RUNNING_REASON } from '../../../utils/inactiveReasons'
import { AdminOnlyNote } from '../../shared/AdminOnlyNote'
import { InactiveAction } from '../../shared/InactiveAction'
import { vocabularyCard } from './vocabularyStyles'

/** « le 25/12/2026 10:00:00 », ou « jamais ». */
function syncDate(date: string | null): string {
  return date ? `le ${new Date(date).toLocaleString('fr-FR')}` : 'jamais'
}

/** Relit vocabulaire et guides depuis Notion, puis les comptes de termes et l'état des guides. */
export function NotionSyncCard({ statsLoading }: { statsLoading: boolean }) {
  const { isSyncing, syncFromNotion } = useSyncStore()
  const canSync = useAuthStore(selectIsActiveAdmin)
  const loadStats = useVocabularyStore((s) => s.loadStats)
  const loadGuides = useNarrativeGuidesStore((s) => s.loadGuides)

  const sync = async () => {
    await syncFromNotion()
    await Promise.all([loadStats(), loadGuides()])
  }

  const lastSync = useVocabularyStore((s) => s.lastSync)
  const guidesLastSync = useVocabularyStore((s) => s.guidesLastSync)
  const tokenConfigured = useVocabularyStore((s) => s.tokenConfigured)
  const inactiveReason =
    tokenConfigured === false
      ? NOTION_TOKEN_MISSING_REASON
      : isSyncing
        ? SYNC_RUNNING_REASON
        : statsLoading
          ? 'Lecture du vocabulaire en cours.'
          : null

  return (
    <div style={vocabularyCard}>
      <h3 style={{ margin: '0 0 0.75rem 0', color: theme.text.primary }}>Synchronisation Notion</h3>
      <p style={{ margin: '0 0 1rem 0', color: theme.text.secondary, fontSize: '0.9rem' }}>
        Synchronise le vocabulaire Alteir et les guides narratifs depuis Notion.
      </p>
      {canSync ? (
        <InactiveAction reason={inactiveReason}>
          <button onClick={() => void sync()} style={{ padding: '0.5rem 1rem', fontWeight: 500 }}>
            {isSyncing ? 'Synchronisation...' : 'Synchroniser depuis Notion'}
          </button>
        </InactiveAction>
      ) : (
        <AdminOnlyNote>Seul l&apos;administrateur lance cette synchronisation.</AdminOnlyNote>
      )}
      {tokenConfigured !== null && (
        <p style={{ margin: '0.5rem 0 0 0', color: theme.text.secondary, fontSize: '0.85rem' }}>
          Dernière synchronisation du vocabulaire : {syncDate(lastSync)}
          <br />
          Dernière synchronisation des guides : {syncDate(guidesLastSync)}
        </p>
      )}
    </div>
  )
}
