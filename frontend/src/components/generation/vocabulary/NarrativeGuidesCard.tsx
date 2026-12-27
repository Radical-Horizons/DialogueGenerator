import { useNarrativeGuidesStore } from '../../../store/narrativeGuidesStore'
import { theme } from '../../../theme'
import {
  vocabularyCard,
  vocabularyCardTitle,
  vocabularyInfoBox,
  vocabularyInfoList,
  vocabularyToggle,
  vocabularyToggleLabel,
} from './vocabularyStyles'

export function NarrativeGuidesCard() {
  const { includeNarrativeGuides, toggleGuides } = useNarrativeGuidesStore()
  return (
    <div style={vocabularyCard}>
      <h3 style={vocabularyCardTitle}>Guides narratifs</h3>
      <div style={{ marginBottom: '1rem' }}>
        <label style={vocabularyToggleLabel}>
          <input
            type="checkbox"
            checked={includeNarrativeGuides}
            onChange={toggleGuides}
            style={vocabularyToggle}
          />
          <span style={{ color: theme.text.primary }}>Inclure les guides narratifs dans le prompt système</span>
        </label>
        <p style={{ margin: '0.5rem 0 0 1.7rem', color: theme.text.secondary, fontSize: '0.9rem' }}>
          Les guides des dialogues et de narration seront injectés dans le prompt pour guider la génération.
        </p>
      </div>
      {includeNarrativeGuides && (
        <div style={vocabularyInfoBox}>
          <strong style={{ color: theme.text.primary }}>Guides disponibles :</strong>
          <ul style={vocabularyInfoList}>
            <li>Guide des dialogues</li>
            <li>Guide de narration</li>
          </ul>
        </div>
      )}
    </div>
  )
}
