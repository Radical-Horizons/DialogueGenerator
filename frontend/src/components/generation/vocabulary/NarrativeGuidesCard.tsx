import { useEffect } from 'react'
import type { NarrativeGuideStatus } from '../../../api/vocabulary'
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

const warning = { color: theme.state.warning.color }

function GuideStatus({ guide }: { guide: NarrativeGuideStatus }) {
  if (!guide.synchronized) {
    return <li style={warning}>{guide.label} : jamais synchronisé, rien n&apos;est envoyé</li>
  }
  return (
    <li>
      {guide.label}
      {guide.sent.length > 0 && ` : ${guide.sent.join(', ')}`}
      {guide.missing.length > 0 && (
        <div style={warning}>
          Titre introuvable dans Notion, non envoyé : {guide.missing.join(', ')}
        </div>
      )}
    </li>
  )
}

export function NarrativeGuidesCard() {
  const { includeNarrativeGuides, toggleGuides, guides, guidesError, loadGuides } = useNarrativeGuidesStore()
  useEffect(() => {
    void loadGuides()
  }, [loadGuides])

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
          Du guide des dialogues et du guide de narration, seules les parties utiles à l&apos;écriture des
          répliques sont ajoutées au prompt.
        </p>
      </div>
      {includeNarrativeGuides && (guides || guidesError) && (
        <div style={vocabularyInfoBox}>
          <strong style={{ color: theme.text.primary }}>Parties envoyées :</strong>
          {guidesError ? (
            <p role="alert" style={{ ...warning, margin: '0.5rem 0' }}>{guidesError}</p>
          ) : (
            <ul style={vocabularyInfoList}>
              {guides?.map((guide) => <GuideStatus key={guide.label} guide={guide} />)}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
