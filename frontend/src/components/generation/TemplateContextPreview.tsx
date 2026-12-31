import type { TemplateConfiguration } from '../../types/template'
import { templateMono, useTemplateWindowStyles } from './templateWindowStyles'

function uniqueCount(values: string[] | undefined): number {
  return new Set(values ?? []).size
}

/** Contexte et modèle portés par le template, en lecture seule. */
export function TemplateContextPreview({ configuration }: { configuration: TemplateConfiguration }) {
  const { labelStyle, blockStyle } = useTemplateWindowStyles()
  return (
    <div data-testid="template-edit-preview" style={blockStyle}>
      <span style={labelStyle}>Contexte et modèle (lecture seule)</span>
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
          <span style={templateMono}>
            {uniqueCount([
              ...(configuration.contextSelections.items_full || []),
              ...(configuration.contextSelections.items_excerpt || []),
            ])}
          </span>
        </div>
      )}
    </div>
  )
}
