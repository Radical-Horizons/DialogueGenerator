import { theme } from '../../theme'
import type { ContextSelection } from '../../types/api'
import type { TemplateConfiguration } from '../../types/template'
import { useTemplateEditorChrome } from './templateEditorChrome'

/** Fiches distinctes d'un type, complètes ou en extrait. */
function ficheCount(selections: ContextSelection, type: 'items' | 'species' | 'communities'): number {
  return new Set([...(selections[`${type}_full`] ?? []), ...(selections[`${type}_excerpt`] ?? [])]).size
}

/** Ce que le template emporte de la scène, figé à l'ouverture de la fenêtre. */
export function TemplateSnapshotPreview({ snapshot }: { snapshot: TemplateConfiguration }) {
  const { type, cardStyle } = useTemplateEditorChrome()
  const { characters, locations, contextSelections } = snapshot
  return (
    <div data-testid="template-form-preview" style={cardStyle}>
      <div style={{ fontSize: `${type.smallFontRem}rem`, color: theme.text.secondary, marginBottom: '0.5rem' }}>
        Aperçu de la configuration (lecture seule)
      </div>
      <div style={{ fontSize: `${type.bodyFontRem}rem`, color: theme.text.primary }}>
        <div>Instructions : {snapshot.instructions || '—'}</div>
        <div>Personnages : {characters.join(', ') || '—'}</div>
        <div>Lieux : {locations.join(', ') || '—'}</div>
        <div>Région : {snapshot.region || '—'}</div>
        {snapshot.subLocation && <div>Sous-lieu : {snapshot.subLocation}</div>}
        <div>Scène : {snapshot.sceneType}</div>
        <div>Modèle : {snapshot.llmModel || '—'}</div>
        {snapshot.llmProvider && <div>Fournisseur : {snapshot.llmProvider}</div>}
        {contextSelections && (
          <>
            <div>Objets : {ficheCount(contextSelections, 'items')}</div>
            <div>Espèces : {ficheCount(contextSelections, 'species')}</div>
            <div>Communautés : {ficheCount(contextSelections, 'communities')}</div>
          </>
        )}
      </div>
    </div>
  )
}
