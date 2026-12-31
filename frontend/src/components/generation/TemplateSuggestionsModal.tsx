/**
 * Suggestions de templates pour la scène ouverte (Story 6.9) : on consulte, rien ne s'applique.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { redesignFont, redesignSpacing, redesignText } from '../../theme/redesignTokens'
import { suggestTemplatesApi } from '../../api/templates'
import type { TemplateSuggestion, TemplateSuggestionRequest } from '../../types/template'
import { failureMessage } from '../../types/errors'
import { ModalFocusTrap } from '../shared/ModalFocusTrap'
import { RetryNotice } from '../shared/RetryNotice'
import { settingsHairline, settingsMonoLabel } from '../settings/settingsStyles'
import { TemplateWindow } from './TemplateWindow'
import { templateNote, useTemplateWindowStyles } from './templateWindowStyles'

export interface TemplateSuggestionsModalProps {
  onClose: () => void
  request: TemplateSuggestionRequest
}

function sourceLabel(item: TemplateSuggestion): string {
  if (item.source === 'prebuilt') {
    return 'Fourni'
  }
  if (item.relation === 'team') {
    return 'Partagé'
  }
  if (item.relation === 'legacy') {
    return 'Ancien'
  }
  return 'Mes templates'
}

export function TemplateSuggestionsModal({ onClose, request }: TemplateSuggestionsModalProps) {
  const { buttonStyle } = useTemplateWindowStyles()
  const [items, setItems] = useState<TemplateSuggestion[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const loadSeq = useRef(0)

  const loadSuggestions = useCallback(async () => {
    const seq = ++loadSeq.current
    setIsLoading(true)
    setError(null)
    try {
      const next = await suggestTemplatesApi(request)
      if (seq !== loadSeq.current) {
        return
      }
      setItems(next)
    } catch (caught) {
      if (seq !== loadSeq.current) {
        return
      }
      setError(failureMessage('Suggestions illisibles', caught))
      setItems([])
    } finally {
      if (seq === loadSeq.current) {
        setIsLoading(false)
      }
    }
  }, [request])

  useEffect(() => {
    void loadSuggestions()
  }, [loadSuggestions])

  return (
    <ModalFocusTrap onClose={onClose}>
      <TemplateWindow
        testId="template-suggestions-modal"
        title="Suggestions de templates"
        maxWidth={720}
        onClose={onClose}
        action={
          <button type="button" data-testid="suggestions-close-btn" onClick={onClose} style={buttonStyle}>
            Fermer
          </button>
        }
      >
        {isLoading ? (
          <p data-testid="suggestions-loading" style={templateNote}>
            Chargement…
          </p>
        ) : error ? (
          <RetryNotice testId="suggestions-error" message={error} onRetry={() => void loadSuggestions()} />
        ) : items.length === 0 ? (
          <p data-testid="suggestions-empty" style={templateNote}>
            Aucune suggestion. Ajouter un brief, un personnage ou un lieu à la scène ouverte.
          </p>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {items.map((item, index) => (
              <li
                key={`${item.source}-${item.id}`}
                data-testid="suggestion-item"
                data-suggestion-source={item.source}
                data-suggestion-id={item.id}
                style={{
                  padding: `${index === 0 ? 0 : redesignSpacing.md}px 0 ${redesignSpacing.md}px`,
                  borderTop: index === 0 ? 'none' : settingsHairline,
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px 14px', alignItems: 'baseline' }}>
                  <strong
                    data-testid="suggestion-name"
                    style={{ flex: '1 1 auto', fontSize: '14px', fontWeight: 500, color: redesignText.strong }}
                  >
                    {item.name}
                  </strong>
                  <span data-testid="suggestion-source" style={{ ...settingsMonoLabel, textTransform: 'uppercase' }}>
                    {sourceLabel(item)}
                  </span>
                  <span
                    data-testid="suggestion-score"
                    style={{ fontFamily: redesignFont.mono, fontSize: '12px', color: redesignText.strong }}
                  >
                    {item.score}%
                  </span>
                </div>
                <span data-testid="suggestion-badge" style={{ fontSize: '12px', color: redesignText.muted }}>
                  Suggéré pour votre contexte
                </span>
                <ul
                  data-testid="suggestion-reasons"
                  style={{ margin: '5px 0 0', paddingLeft: 20, lineHeight: 1.5, color: redesignText.secondary }}
                >
                  {item.reasons.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </TemplateWindow>
    </ModalFocusTrap>
  )
}
