/**
 * Vocabulaire Alteir et guides narratifs envoyés au modèle (Réglages › Notion).
 */
import { useEffect, useState } from 'react'
import { useSyncStore } from '../../store/syncStore'
import { useVocabularyStore, type PopularityLevel } from '../../store/vocabularyStore'
import { theme } from '../../theme'
import { NarrativeGuidesCard } from './vocabulary/NarrativeGuidesCard'
import { NotionSyncCard } from './vocabulary/NotionSyncCard'
import { PopularityLevelMode } from './vocabulary/PopularityLevelMode'
import {
  vocabularyCard,
  vocabularyCardTitle,
  vocabularyInfoBox,
  vocabularyInfoList,
} from './vocabulary/vocabularyStyles'

const POPULARITY_LEVELS: PopularityLevel[] = [
  'Mondialement',
  'Régionalement',
  'Localement',
  'Communautaire',
  'Occulte',
]

export function VocabularyGuidesTab() {
  const { totalTerms, termsByPopularity, loadStats, error: statsError, clearError: clearStatsError } = useVocabularyStore()
  const { error: syncError, clearError: clearSyncError } = useSyncStore()
  const error = statsError || syncError

  const [isLoading, setIsLoading] = useState(false)
  useEffect(() => {
    setIsLoading(true)
    void loadStats().finally(() => setIsLoading(false))
  }, [loadStats])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <NotionSyncCard statsLoading={isLoading} />

      <div style={vocabularyCard}>
        <h3 style={vocabularyCardTitle}>Vocabulaire Alteir</h3>
        <div style={{ marginBottom: '1rem' }}>
          <label style={{ display: 'block', marginBottom: '1rem', color: theme.text.primary, fontWeight: 'bold' }}>
            Configuration du vocabulaire par niveau de popularité
          </label>
          {POPULARITY_LEVELS.map((level) => (
            <PopularityLevelMode key={level} level={level} />
          ))}
        </div>
        {termsByPopularity && (
          <div style={vocabularyInfoBox}>
            <strong style={{ color: theme.text.primary }}>Statistiques :</strong>
            <ul style={vocabularyInfoList}>
              <li>Total : {totalTerms} termes</li>
              {Object.entries(termsByPopularity).map(([popularity, count]) => (
                <li key={popularity}>
                  {popularity} : {count} terme(s)
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <NarrativeGuidesCard />

      {error && (
        <div
          style={{
            padding: '0.75rem',
            backgroundColor: theme.state.error.background,
            color: theme.state.error.color,
            borderRadius: '4px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>{error}</span>
          <button
            aria-label="Fermer"
            onClick={() => {
              clearStatsError()
              clearSyncError()
            }}
            style={{
              background: 'none',
              border: 'none',
              color: theme.state.error.color,
              cursor: 'pointer',
              fontSize: '1.2rem',
              padding: '0 0.5rem',
            }}
          >
            ×
          </button>
        </div>
      )}

      {isLoading && (
        <div style={{ padding: '1rem', textAlign: 'center', color: theme.text.secondary }}>Chargement...</div>
      )}
    </div>
  )
}
