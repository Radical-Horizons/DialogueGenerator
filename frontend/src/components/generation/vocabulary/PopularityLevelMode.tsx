import {
  useVocabularyStore,
  type PopularityLevel,
  type VocabularyMode,
} from '../../../store/vocabularyStore'
import { theme } from '../../../theme'
import { vocabularyToggle, vocabularyToggleLabel } from './vocabularyStyles'

const VOCABULARY_MODES: { value: VocabularyMode; label: string }[] = [
  { value: 'all', label: 'Tout' },
  { value: 'auto', label: 'Automatique' },
  { value: 'none', label: 'Non' },
]

/** Un niveau de popularité : lesquels de ses termes partent au modèle. */
export function PopularityLevelMode({ level }: { level: PopularityLevel }) {
  const mode = useVocabularyStore((s) => s.vocabularyConfig[level])
  const setLevelMode = useVocabularyStore((s) => s.setLevelMode)
  const count = useVocabularyStore((s) => s.termsByPopularity?.[level] ?? 0)
  const termCount = `${count} terme${count > 1 ? 's' : ''}`

  return (
    <div
      style={{
        marginBottom: '1.5rem',
        padding: '1rem',
        border: `1px solid ${theme.border.primary}`,
        borderRadius: '4px',
        backgroundColor: theme.background.panel,
      }}
    >
      <div style={{ marginBottom: '0.75rem', fontWeight: 'bold', color: theme.text.primary }}>{level}</div>
      <div style={{ display: 'flex', gap: '1.5rem', alignItems: 'center' }}>
        {VOCABULARY_MODES.map((option) => (
          <label key={option.value} style={vocabularyToggleLabel}>
            <input
              type="radio"
              name={`vocab-mode-${level}`}
              value={option.value}
              checked={mode === option.value}
              onChange={() => setLevelMode(level, option.value)}
              style={vocabularyToggle}
            />
            <span style={{ color: theme.text.primary }}>{option.label}</span>
          </label>
        ))}
      </div>
      {mode !== 'none' && (
        <div style={{ marginTop: '0.5rem', color: theme.text.secondary, fontSize: '0.85rem' }}>
          <span>
            {mode === 'all'
              ? `${termCount} du niveau ${level}, tous envoyés`
              : `Termes du niveau ${level} envoyés s'ils sont cités dans le contexte (${termCount} au total)`}
          </span>
        </div>
      )}
    </div>
  )
}
