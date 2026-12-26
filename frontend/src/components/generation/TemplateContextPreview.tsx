import { theme } from '../../theme'
import type { TemplateConfiguration } from '../../types/template'
import { useTemplateEditorChrome } from './templateEditorChrome'

function uniqueCount(values: string[] | undefined): number {
  return new Set(values ?? []).size
}

/** Contexte et modèle portés par le template, en lecture seule. */
export function TemplateContextPreview({ configuration }: { configuration: TemplateConfiguration }) {
  const { type, cardStyle } = useTemplateEditorChrome()
  return (
    <div data-testid="template-edit-preview" style={cardStyle}>
      <div
        style={{
          fontSize: `${type.smallFontRem}rem`,
          color: theme.text.secondary,
          marginBottom: '0.5rem',
        }}
      >
        Contexte et modèle (lecture seule)
      </div>
      <div
        style={{
          fontSize: `${type.bodyFontRem}rem`,
          color: theme.text.primary,
        }}
      >
        <div>
          Personnages :{' '}
          {configuration.characters.length > 0 ? configuration.characters.join(', ') : '—'}
        </div>
        <div>
          Lieux : {configuration.locations.length > 0 ? configuration.locations.join(', ') : '—'}
        </div>
        <div>Région : {configuration.region || '—'}</div>
        <div>Modèle : {configuration.llmModel || '—'}</div>
        {configuration.llmProvider && <div>Fournisseur : {configuration.llmProvider}</div>}
        {configuration.contextSelections && (
          <div>
            Objets :{' '}
            {uniqueCount([
              ...(configuration.contextSelections.items_full || []),
              ...(configuration.contextSelections.items_excerpt || []),
            ])}
          </div>
        )}
      </div>
    </div>
  )
}
